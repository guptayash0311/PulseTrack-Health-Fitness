import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Mic,
  Square,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  describeMealImageLocally,
  getLocalAIState,
  isLowMemoryDevice,
  releaseLocalAIMemory,
  resizeImageFileToDataUrl,
  transcribeAudioLocally,
} from '../lib/localAiClient.ts';
import { classifyMealIntent } from '../lib/aiGuardrails.ts';
import { estimateMacrosFromText } from '../lib/nutritionEstimator.ts';
import type { NutritionItemDTO } from '../shared/types.ts';

type LogMode = 'photo' | 'voice' | 'text';

interface MealLogSheetProps {
  item: NutritionItemDTO | null;
  date: string;
  onClose: () => void;
  onOpenAILoader: () => void;
  onSaved: (updated: {
    templateId: number;
    completed: boolean;
    inputSource: 'check' | 'text' | 'voice' | 'photo';
    logText: string | null;
    aiNote: string | null;
    updatedAt: string;
  }) => void;
}

export const MealLogSheet: React.FC<MealLogSheetProps> = ({
  item,
  date,
  onClose,
  onOpenAILoader,
  onSaved,
}) => {
  const [mode, setMode] = useState<LogMode>('photo');
  const [logText, setLogText] = useState('');
  const [aiNote, setAiNote] = useState('');
  const [inputSource, setInputSource] = useState<'text' | 'voice' | 'photo'>('text');

  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [processingLabel, setProcessingLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (item) {
      setLogText(item.logText ?? '');
      setAiNote(item.aiNote ?? '');
      if (
        item.inputSource === 'photo' ||
        item.inputSource === 'voice' ||
        item.inputSource === 'text'
      ) {
        setMode(item.inputSource);
        setInputSource(item.inputSource);
      } else {
        setMode('photo');
        setInputSource('text');
      }
      setPhotoPreview(null);
      setError(null);
      setRecording(false);
      setRecordSeconds(0);
    }
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      // Free heavy on-device AI session RAM once the meal sheet closes
      if (item) void releaseLocalAIMemory();
    };
  }, [item]);

  if (!item) return null;

  const aiSnapshot = getLocalAIState();

  const applyMacroEstimate = (text: string) => {
    const clean = text.trim();
    if (!clean) {
      setAiNote('');
      return;
    }
    const est = estimateMacrosFromText(clean);
    setAiNote(est.valid ? est.note : '');
  };

  const handlePhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);

    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file.');
      return;
    }

    setProcessing(true);
    setProcessingLabel('Compressing photo for low-memory scan...');
    try {
      const resizedUrl = await resizeImageFileToDataUrl(file, 384);
      setPhotoPreview(resizedUrl);

      setProcessingLabel(
        getLocalAIState().visionReady || getLocalAIState().cachedOnDevice
          ? 'Analyzing meal locally (single-model mode)...'
          : 'Loading compact meal vision model...',
      );

      // Load ONLY SmolVLM (never call preloadLocalAI here, which previously loaded Whisper + SmolVLM together!)
      const caption = await describeMealImageLocally(resizedUrl);
      if (!caption) {
        setError('No food description detected. Please type a short note below.');
      } else {
        setLogText(caption);
        applyMacroEstimate(caption);
        setInputSource('photo');
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} You can still type your meal below.`
          : 'Local meal recognition ran low on memory on this device. Please type your meal below.',
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
      setProcessing(false);
      setProcessingLabel('');
    }
  };

  const startRecording = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : 'audio/mp4';

      const recorder = new MediaRecorder(stream, { mimeType });
      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size < 400) {
          setError('Recording was too short. Please speak clearly and try again.');
          return;
        }

        setProcessing(true);
        setProcessingLabel(
          getLocalAIState().voiceReady
            ? 'Transcribing offline with Whisper...'
            : 'Preparing local voice model & transcribing...',
        );
        try {
          const transcript = await transcribeAudioLocally(blob);
          if (!transcript) {
            setError('No speech detected. Try again or type your meal.');
          } else {
            const combined = logText.trim()
              ? `${logText.trim()}; ${transcript}`
              : transcript;
            setLogText(combined);
            applyMacroEstimate(combined);
            setInputSource('voice');
          }
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : 'Local voice transcription failed. Please type your meal.',
          );
        } finally {
          setProcessing(false);
          setProcessingLabel('');
        }
      };

      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => {
          const next = s + 1;
          if (next >= 30 && mediaRecorderRef.current?.state === 'recording') {
            mediaRecorderRef.current.stop();
            setRecording(false);
          }
          return next;
        });
      }, 1000);
    } catch (err) {
      console.error('Microphone error:', err);
      setError('Microphone permission is needed to record voice notes.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  };

  const handleSave = async () => {
    const check = classifyMealIntent(logText);
    if (!check.allowed) {
      setError(check.reason || 'Please describe a real meal or food item.');
      return;
    }
    const trimmed = check.sanitizedText;
    const est = estimateMacrosFromText(trimmed);
    const finalNote = aiNote.trim() || (est.valid ? est.note : '');

    setError(null);
    setSaving(true);
    try {
      const res = await authFetch('/api/nutrition/log', {
        method: 'POST',
        body: JSON.stringify({
          date,
          templateId: item.id,
          completed: true,
          inputSource,
          logText: trimmed,
          aiNote: finalNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save meal.');
      onSaved({
        templateId: item.id,
        completed: true,
        inputSource: data.inputSource,
        logText: data.logText,
        aiNote: data.aiNote,
        updatedAt: data.updatedAt,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save meal.');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setError(null);
    setSaving(true);
    try {
      const res = await authFetch('/api/nutrition/log', {
        method: 'POST',
        body: JSON.stringify({
          date,
          templateId: item.id,
          completed: false,
          inputSource: 'check',
          logText: null,
          aiNote: null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to clear meal log.');
      onSaved({
        templateId: item.id,
        completed: false,
        inputSource: 'check',
        logText: null,
        aiNote: null,
        updatedAt: data.updatedAt,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear meal log.');
    } finally {
      setSaving(false);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white p-6 shadow-2xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#E2E6E3] sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#059669]">
              Log Meal · {date} · On-device AI
            </p>
            <h2 className="mt-0.5 font-display text-xl font-bold text-[#141816]">
              {item.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-xl text-[#525B56] hover:bg-[#EEF1EE]"
            aria-label="Close meal log sheet"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Inline hint if local model not cached yet */}
        {((mode === 'photo' && !aiSnapshot.visionReady) ||
          (mode === 'voice' && !aiSnapshot.voiceReady)) && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-[#F6F7F6] border border-[#E2E6E3] px-3.5 py-2.5 text-xs text-[#525B56]">
            <span>
              {mode === 'photo'
                ? 'Local meal vision model is not downloaded yet.'
                : 'Local voice model is not downloaded yet.'}
            </span>
            <button
              type="button"
              onClick={onOpenAILoader}
              className="font-semibold text-[#059669] hover:underline whitespace-nowrap shrink-0"
            >
              Setup AI
            </button>
          </div>
        )}

        {/* Segmented Input Selector */}
        <div className="mt-4 grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#EEF1EE]">
          <button
            type="button"
            onClick={() => setMode('photo')}
            className={`min-h-[44px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
              mode === 'photo'
                ? 'bg-white text-[#141816] shadow-xs'
                : 'text-[#525B56] hover:text-[#141816]'
            }`}
          >
            <Camera className="w-4 h-4" />
            <span>Photo</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('voice')}
            className={`min-h-[44px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
              mode === 'voice'
                ? 'bg-white text-[#141816] shadow-xs'
                : 'text-[#525B56] hover:text-[#141816]'
            }`}
          >
            <Mic className="w-4 h-4" />
            <span>Voice</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('text');
              setInputSource('text');
            }}
            className={`min-h-[44px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
              mode === 'text'
                ? 'bg-white text-[#141816] shadow-xs'
                : 'text-[#525B56] hover:text-[#141816]'
            }`}
          >
            <Type className="w-4 h-4" />
            <span>Text</span>
          </button>
        </div>

        {/* Mode Area */}
        <div className="mt-5">
          {mode === 'photo' && (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoFile}
                className="hidden"
              />
              {photoPreview ? (
                <div className="relative overflow-hidden rounded-2xl border border-[#E2E6E3]">
                  <img
                    src={photoPreview}
                    alt="Meal preview"
                    className="w-full h-44 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={processing}
                    className="absolute bottom-3 right-3 min-h-[40px] px-3.5 rounded-xl bg-[#141816]/90 text-xs font-semibold text-white hover:bg-[#141816]"
                  >
                    Retake Photo
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={processing}
                  className="w-full min-h-[120px] rounded-2xl border border-dashed border-[#BFC8C2] bg-[#F6F7F6] hover:bg-[#EEF1EE] transition-colors flex flex-col items-center justify-center gap-2 px-4 text-center"
                >
                  <Upload className="w-6 h-6 text-[#059669]" />
                  <span className="text-sm font-semibold text-[#141816]">
                    Snap or upload your meal photo
                  </span>
                  <span className="text-xs text-[#525B56]">
                    Auto-resized to 384px for low-RAM offline analysis · editable before saving
                  </span>
                </button>
              )}
              {isLowMemoryDevice() && (
                <p className="text-[11px] text-[#525B56] px-1">
                  Low-memory phone detected: PulseTrack runs one AI model at a time and frees RAM automatically after each scan.
                </p>
              )}
            </div>
          )}

          {mode === 'voice' && (
            <div className="rounded-2xl border border-[#E2E6E3] bg-[#F6F7F6] p-5 flex flex-col items-center text-center">
              <p className="text-sm font-medium text-[#141816]">
                {recording
                  ? 'Listening to your meal note...'
                  : 'Tap to record what you ate'}
              </p>
              <p className="mt-1 font-mono text-xs text-[#525B56] tabular-nums">
                {recording
                  ? formatTimer(recordSeconds)
                  : 'e.g. "Two scrambled eggs, sourdough toast, black coffee"'}
              </p>

              <button
                type="button"
                onClick={recording ? stopRecording : startRecording}
                disabled={processing}
                className={`mt-4 h-16 w-16 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                  recording
                    ? 'bg-red-600 text-white hover:bg-red-700'
                    : 'bg-[#141816] text-[#10B981] hover:bg-[#262C29]'
                } disabled:opacity-50`}
                aria-label={recording ? 'Stop recording' : 'Start voice note recording'}
              >
                {recording ? (
                  <Square className="w-6 h-6 fill-current" />
                ) : (
                  <Mic className="w-6 h-6" />
                )}
              </button>
              <span className="mt-2.5 text-xs text-[#525B56]">
                {recording
                  ? 'Tap square to transcribe offline'
                  : 'Processed locally via Whisper Tiny'}
              </span>
            </div>
          )}
        </div>

        {/* Processing Indicator */}
        {processing && (
          <div className="mt-4 flex items-center gap-2.5 rounded-xl bg-[#ECFDF5] px-4 py-3 text-sm font-medium text-[#059669]">
            <span className="h-4 w-4 rounded-full border-2 border-[#059669]/30 border-t-[#059669] animate-spin shrink-0" />
            <span>{processingLabel || 'Processing on your device...'}</span>
          </div>
        )}

        {/* Editable Summary & Macro Estimate */}
        <div className="mt-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="meal-log-text"
              className="text-xs font-semibold text-[#141816]"
            >
              Meal Summary
            </label>
            <button
              type="button"
              onClick={() => applyMacroEstimate(logText)}
              className="text-xs font-medium text-[#059669] hover:underline whitespace-nowrap"
            >
              Estimate kcal &amp; protein
            </button>
          </div>
          <textarea
            id="meal-log-text"
            rows={3}
            value={logText}
            onChange={(e) => {
              const val = e.target.value;
              setLogText(val);
              if (mode === 'text') {
                setInputSource('text');
                applyMacroEstimate(val);
              }
            }}
            placeholder="Describe what you ate, portions, or protein source..."
            className="w-full rounded-2xl border border-[#E2E6E3] bg-white px-4 py-3 text-[15px] text-[#141816] placeholder:text-[#88928C] focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-[#059669]/20 resize-none"
          />
          <input
            type="text"
            value={aiNote}
            onChange={(e) => setAiNote(e.target.value)}
            placeholder="Estimated nutrition (e.g. ~480 kcal · ~32g P)"
            className="w-full min-h-[42px] rounded-xl border border-[#E2E6E3] bg-[#F6F7F6] px-3.5 font-mono text-xs text-[#059669] tabular-nums placeholder:text-[#88928C] focus:border-[#059669] focus:outline-none"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <div className="mt-6 flex items-center gap-3">
          {item.completed && (
            <button
              type="button"
              onClick={handleClear}
              disabled={saving || processing}
              className="min-h-[48px] px-4 rounded-2xl border border-[#E2E6E3] text-sm font-medium text-[#525B56] hover:bg-[#EEF1EE] transition-colors whitespace-nowrap"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || processing || recording}
            className="flex-1 min-h-[48px] rounded-2xl bg-[#141816] px-5 text-sm font-semibold text-white flex items-center justify-center gap-2 hover:bg-[#262C29] disabled:opacity-60 transition-all active:scale-[0.98]"
          >
            <Check className="w-4 h-4 text-[#10B981]" />
            <span>{saving ? 'Saving...' : 'Save & Mark Done'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
