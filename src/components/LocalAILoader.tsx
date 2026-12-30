import React, { useEffect, useRef } from 'react';
import { Camera, Check, Cpu, Download, Loader2, Mic, X } from 'lucide-react';
import type { LocalAIState, ModelPhase } from '../lib/localAiClient.ts';

interface LocalAILoaderProps {
  open: boolean;
  aiState: LocalAIState;
  onStartDownload: () => void;
  onContinue: () => void;
}

function formatStatusLabel(phase: ModelPhase, ready: boolean, pct: number): string {
  if (ready || phase === 'ready') return 'Ready';
  if (phase === 'initializing') return 'Initializing...';
  if (phase === 'error') return 'Error';
  if (phase === 'downloading') return `${pct}%`;
  return 'Waiting';
}

export const LocalAILoader: React.FC<LocalAILoaderProps> = ({
  open,
  aiState,
  onStartDownload,
  onContinue,
}) => {
  const autoClosedRef = useRef(false);
  const onContinueRef = useRef(onContinue);
  onContinueRef.current = onContinue;
  const bothReady = aiState.voiceReady && aiState.visionReady;

  // Auto-close the setup modal once both models finish initializing
  useEffect(() => {
    if (!open) {
      autoClosedRef.current = false;
      return;
    }
    if (bothReady && !autoClosedRef.current) {
      autoClosedRef.current = true;
      const timer = window.setTimeout(() => {
        onContinueRef.current();
      }, 1100);
      return () => window.clearTimeout(timer);
    }
  }, [open, bothReady]);

  if (!open) return null;

  const overallPct = Math.round(
    aiState.voiceProgress * 0.22 + aiState.visionProgress * 0.78,
  );
  const isInitializing =
    !bothReady &&
    (aiState.voicePhase === 'initializing' || aiState.visionPhase === 'initializing');

  const voiceSizeLabel = aiState.device === 'webgpu' ? '~76 MB' : '~41 MB';
  const visionSizeLabel = aiState.device === 'webgpu' ? '~189 MB' : '~260 MB';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#141816]/70 backdrop-blur-xs p-0 sm:p-4 animate-fade-in">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-6 shadow-2xl animate-sheet-up space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#141816] text-[#10B981] shrink-0">
              {bothReady ? (
                <Check className="w-5 h-5 stroke-[2.5]" />
              ) : (
                <Cpu className="w-5 h-5" />
              )}
            </span>
            <div>
              <p className="text-xs font-medium text-[#059669]">
                {bothReady ? 'All Set · Cached Offline' : 'One-Time Device Setup'}
              </p>
              <h2 className="font-display text-lg font-bold text-[#141816]">
                {bothReady
                  ? 'Local AI Ready Offline'
                  : 'Enabling Your Local AI'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onContinue}
            className="min-h-[40px] min-w-[40px] -mr-2 -mt-1 flex items-center justify-center rounded-xl text-[#525B56] hover:bg-[#EEF1EE]"
            aria-label="Continue to app"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-[#525B56] leading-relaxed">
          {bothReady
            ? 'Both models are saved in your browser cache. Future visits reuse them instantly without downloading again.'
            : 'Downloaded once and saved permanently in your browser cache so meal photos and voice notes work offline with zero cloud API keys.'}
        </p>

        {/* Device Engine Note */}
        <div className="flex items-center justify-between text-xs text-[#525B56] border-t border-b border-[#EEF1EE] py-2.5">
          <span>Acceleration engine</span>
          <span className="font-mono font-semibold text-[#141816]">
            {aiState.device === 'webgpu'
              ? 'WebGPU (Fast)'
              : aiState.device === 'wasm'
                ? 'WASM (Universal)'
                : 'Auto-detecting...'}
          </span>
        </div>

        {/* Per-model progress */}
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="flex items-center gap-1.5 font-medium text-[#141816] min-w-0">
                {aiState.voiceReady ? (
                  <Check className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                ) : aiState.voicePhase === 'initializing' ? (
                  <Loader2 className="w-3.5 h-3.5 text-[#059669] animate-spin shrink-0" />
                ) : (
                  <Mic className="w-3.5 h-3.5 text-[#525B56] shrink-0" />
                )}
                <span className="truncate">
                  Voice Notes · Whisper Tiny ({voiceSizeLabel})
                </span>
              </span>
              <span className="font-mono font-semibold text-[#141816] tabular-nums shrink-0">
                {formatStatusLabel(aiState.voicePhase, aiState.voiceReady, aiState.voiceProgress)}
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#EEF1EE] overflow-hidden">
              <div
                className={`h-full rounded-full bg-[#059669] transition-all duration-300 ${
                  aiState.voicePhase === 'initializing' ? 'animate-pulse' : ''
                }`}
                style={{ width: `${aiState.voiceReady ? 100 : aiState.voiceProgress}%` }}
              />
            </div>
            {aiState.voiceDetail && !aiState.voiceReady && (
              <p className="text-[11px] text-[#525B56] truncate">
                {aiState.voiceDetail}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="flex items-center gap-1.5 font-medium text-[#141816] min-w-0">
                {aiState.visionReady ? (
                  <Check className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                ) : aiState.visionPhase === 'initializing' ? (
                  <Loader2 className="w-3.5 h-3.5 text-[#059669] animate-spin shrink-0" />
                ) : (
                  <Camera className="w-3.5 h-3.5 text-[#525B56] shrink-0" />
                )}
                <span className="truncate">
                  Meal Vision · SmolVLM 256M ({visionSizeLabel})
                </span>
              </span>
              <span className="font-mono font-semibold text-[#141816] tabular-nums shrink-0">
                {formatStatusLabel(aiState.visionPhase, aiState.visionReady, aiState.visionProgress)}
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#EEF1EE] overflow-hidden">
              <div
                className={`h-full rounded-full bg-[#059669] transition-all duration-300 ${
                  aiState.visionPhase === 'initializing' ? 'animate-pulse' : ''
                }`}
                style={{ width: `${aiState.visionReady ? 100 : aiState.visionProgress}%` }}
              />
            </div>
            {aiState.visionDetail && !aiState.visionReady && (
              <p className="text-[11px] text-[#525B56] truncate">
                {aiState.visionDetail}
              </p>
            )}
          </div>
        </div>

        {aiState.error && (
          <div
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 leading-relaxed"
          >
            {aiState.error}
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
          {bothReady ? (
            <button
              type="button"
              onClick={onContinue}
              className="w-full min-h-[48px] rounded-2xl bg-[#059669] text-sm font-semibold text-white hover:bg-[#047857] transition-colors"
            >
              Continue to PulseTrack
            </button>
          ) : aiState.stage === 'error' || aiState.stage === 'idle' ? (
            <>
              <button
                type="button"
                onClick={onStartDownload}
                className="flex-1 min-h-[48px] rounded-2xl bg-[#141816] text-sm font-semibold text-white flex items-center justify-center gap-2 hover:bg-[#262C29] transition-colors"
              >
                <Download className="w-4 h-4 text-[#10B981]" />
                <span>
                  {aiState.stage === 'error' ? 'Retry Download' : 'Download Local AI'}
                </span>
              </button>
              <button
                type="button"
                onClick={onContinue}
                className="min-h-[48px] px-4 rounded-2xl border border-[#E2E6E3] text-sm font-medium text-[#525B56] hover:bg-[#EEF1EE] transition-colors whitespace-nowrap"
              >
                Skip for now
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onContinue}
              className="w-full min-h-[48px] rounded-2xl bg-[#141816] text-sm font-semibold text-white hover:bg-[#262C29] transition-colors"
            >
              {isInitializing
                ? 'Preparing on device — continue'
                : `Continue while downloading (${overallPct}%)`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
