import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Cpu,
  Download,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import {
  buildNormalizedPlanContext,
  type RefinedPlanOutput,
} from '../lib/aiContext.ts';
import { authFetch } from '../lib/firebase.ts';
import {
  isLocalAICachedOnDevice,
  refinePlanLocally,
  type LocalAIState,
} from '../lib/localAiClient.ts';
import { generatePersonalizedPlan } from '../lib/planGenerator.ts';
import { getBmiCategory } from '../lib/nutritionEstimator.ts';
import type {
  DietPreference,
  EquipmentOption,
  ExperienceLevel,
  FitnessGoal,
  GenderOption,
  UserProfile,
} from '../shared/types.ts';

interface QuestionnaireModalProps {
  open: boolean;
  user: UserProfile | null;
  aiState: LocalAIState;
  onClose: () => void;
  onOpenAILoader: () => void;
  onApplied: (updatedUser: UserProfile) => void;
}

const GOAL_OPTIONS: Array<{ id: FitnessGoal; label: string; hint: string }> = [
  { id: 'muscle_gain', label: 'Muscle Gain', hint: 'Hypertrophy reps & extra protein routine' },
  { id: 'fat_loss', label: 'Fat Loss', hint: 'Higher volume + extra cardio & hydration' },
  { id: 'strength', label: 'Build Strength', hint: 'Heavy compound focus with 6-rep sets' },
  { id: 'endurance', label: 'Endurance & Stamina', hint: 'Zone 2 cardio & high-rep conditioning' },
  { id: 'general_fitness', label: 'General Fitness', hint: 'Balanced weekly strength & mobility' },
];

const EXP_OPTIONS: Array<{ id: ExperienceLevel; label: string; hint: string }> = [
  { id: 'beginner', label: 'Beginner', hint: 'New or returning (3 sets per move)' },
  { id: 'intermediate', label: 'Intermediate', hint: 'Consistent 6+ months (4 sets)' },
  { id: 'advanced', label: 'Advanced', hint: 'Experienced athlete (full split)' },
];

const EQUIP_OPTIONS: Array<{ id: EquipmentOption; label: string; hint: string }> = [
  { id: 'full_gym', label: 'Full Gym', hint: 'Barbells, cables, leg press & cardio machines' },
  { id: 'home_dumbbells', label: 'Home Dumbbells', hint: 'Dumbbells, bench & bodyweight' },
  { id: 'bodyweight', label: 'Bodyweight Only', hint: 'No equipment needed anywhere' },
];

const DIET_OPTIONS: Array<{ id: DietPreference; label: string }> = [
  { id: 'non_veg', label: 'Non-Vegetarian' },
  { id: 'eggetarian', label: 'Eggetarian' },
  { id: 'veg', label: 'Vegetarian' },
  { id: 'vegan', label: 'Vegan' },
];

export const QuestionnaireModal: React.FC<QuestionnaireModalProps> = ({
  open,
  user,
  aiState,
  onClose,
  onOpenAILoader,
  onApplied,
}) => {
  const [step, setStep] = useState(0);
  const [preparingPlan, setPreparingPlan] = useState(false);
  const [gender, setGender] = useState<GenderOption>(user?.gender ?? 'male');
  const [goal, setGoal] = useState<FitnessGoal>(user?.fitnessGoal ?? 'muscle_gain');
  const [experience, setExperience] = useState<ExperienceLevel>(
    user?.experienceLevel ?? 'intermediate',
  );
  const [daysPerWeek, setDaysPerWeek] = useState<number>(user?.daysPerWeek ?? 5);
  const [equipment, setEquipment] = useState<EquipmentOption>(
    user?.equipment ?? 'full_gym',
  );
  const [diet, setDiet] = useState<DietPreference>(user?.dietPreference ?? 'non_veg');
  const [bmiMode, setBmiMode] = useState<'calc' | 'manual'>(
    user?.bmiIsManual ? 'manual' : 'calc',
  );
  const [weightKg, setWeightKg] = useState(user?.weightKg ? String(user.weightKg) : '72');
  const [heightCm, setHeightCm] = useState(user?.heightCm ? String(user.heightCm) : '175');
  const [manualBmi, setManualBmi] = useState(user?.bmi ? user.bmi.toFixed(1) : '');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [polishingPlanAi, setPolishingPlanAi] = useState(false);
  const [refinedPlan, setRefinedPlan] = useState<RefinedPlanOutput | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      aiAbortRef.current?.abort();
    };
  }, []);

  const parsedWeight = parseFloat(weightKg);
  const parsedHeight = parseFloat(heightCm);
  const parsedManualBmi = parseFloat(manualBmi);

  const previewPlan = useMemo(
    () =>
      generatePersonalizedPlan({
        gender,
        fitnessGoal: goal,
        experienceLevel: experience,
        daysPerWeek,
        equipment,
        dietPreference: diet,
        weightKg:
          Number.isFinite(parsedWeight) && parsedWeight >= 20 && parsedWeight <= 400
            ? parsedWeight
            : null,
        heightCm:
          Number.isFinite(parsedHeight) && parsedHeight >= 80 && parsedHeight <= 260
            ? parsedHeight
            : null,
        manualBmi:
          Number.isFinite(parsedManualBmi) && parsedManualBmi >= 10 && parsedManualBmi <= 70
            ? Math.round(parsedManualBmi * 10) / 10
            : null,
        bmiIsManual: bmiMode === 'manual',
      }),
    [
      gender,
      goal,
      experience,
      daysPerWeek,
      equipment,
      diet,
      parsedWeight,
      parsedHeight,
      parsedManualBmi,
      bmiMode,
    ],
  );

  if (!open) return null;

  const totalSteps = 5; // 0: Profile & Goal, 1: Experience & Schedule, 2: Body & BMI, 3: Diet, 4: Plan Preview
  const isFirst = step === 0;
  const isLast = step === totalSteps - 1;
  const aiReady = aiState.voiceReady && aiState.visionReady;
  const aiCached = aiReady || aiState.cachedOnDevice;

  const buildQuestionnaireInput = () => ({
    gender,
    fitnessGoal: goal,
    experienceLevel: experience,
    daysPerWeek,
    equipment,
    dietPreference: diet,
    weightKg:
      Number.isFinite(parsedWeight) && parsedWeight >= 20 && parsedWeight <= 400
        ? parsedWeight
        : null,
    heightCm:
      Number.isFinite(parsedHeight) && parsedHeight >= 80 && parsedHeight <= 260
        ? parsedHeight
        : null,
    manualBmi:
      Number.isFinite(parsedManualBmi) && parsedManualBmi >= 10 && parsedManualBmi <= 70
        ? Math.round(parsedManualBmi * 10) / 10
        : null,
    bmiIsManual: bmiMode === 'manual',
  });

  const handleSkipPlanAi = () => {
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    setPolishingPlanAi(false);
    setPreparingPlan(false);
    setStep(4);
  };

  const handleNext = async () => {
    if (step === 3) {
      aiAbortRef.current?.abort();
      setRefinedPlan(null);
      setPreparingPlan(true);

      const available =
        aiCached || (await isLocalAICachedOnDevice());

      if (!available) {
        setPolishingPlanAi(false);
        window.setTimeout(() => {
          setPreparingPlan(false);
          setStep(4);
        }, 450);
        return;
      }

      const controller = new AbortController();
      aiAbortRef.current = controller;
      setPolishingPlanAi(true);

      try {
        const ctx = buildNormalizedPlanContext({
          input: buildQuestionnaireInput(),
          basePlan: previewPlan,
        });
        const refined = await refinePlanLocally(ctx, 25_000, controller.signal);
        if (controller.signal.aborted) return;
        setRefinedPlan(refined);
      } finally {
        if (!controller.signal.aborted) {
          aiAbortRef.current = null;
          setPolishingPlanAi(false);
          setPreparingPlan(false);
          setStep(4);
        }
      }
      return;
    }
    setStep((s) => s + 1);
  };

  const handleApply = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        ...buildQuestionnaireInput(),
        ...(refinedPlan
          ? {
              aiSummary: refinedPlan.summary || undefined,
              focusNote: refinedPlan.focusNote || undefined,
              mealSubtitles: refinedPlan.mealSubtitles,
            }
          : {}),
      };
      const res = await authFetch('/api/onboarding/questionnaire', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not apply personalized plan.');
      onApplied(data.user as UserProfile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-[#141816]/75 backdrop-blur-xs p-0 sm:p-4 animate-fade-in">
      <div className="w-full sm:max-w-lg max-h-[92dvh] rounded-t-3xl sm:rounded-3xl bg-white flex flex-col overflow-hidden shadow-2xl animate-sheet-up">
        {/* Header */}
        <div className="px-6 pt-5 pb-4 border-b border-[#EEF1EE] shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#059669]" />
              <span className="font-mono text-xs font-semibold text-[#059669] tabular-nums">
                PERSONALIZE · {step + 1}/{totalSteps}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] min-w-[36px] -mr-2 flex items-center justify-center rounded-xl text-[#525B56] hover:bg-[#EEF1EE]"
              aria-label="Skip personalization"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="mt-3 h-1.5 rounded-full bg-[#EEF1EE] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#059669] transition-all duration-300"
              style={{ width: `${((step + 1) / totalSteps) * 100}%` }}
            />
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
            >
              {error}
            </div>
          )}

          {step === 0 && (
            <>
              <div>
                <h2 className="font-display text-xl font-bold text-[#141816]">
                  Let’s tailor PulseTrack to you
                </h2>
                <p className="mt-1 text-sm text-[#525B56]">
                  Your answers help us build your weekly workout split, water target, and daily nutrition cards.
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#141816]">Gender</p>
                <div className="grid grid-cols-2 gap-2.5">
                  {([
                    { id: 'male', label: 'Male' },
                    { id: 'female', label: 'Female' },
                  ] as const).map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setGender(g.id)}
                      className={`min-h-[48px] rounded-xl border text-sm font-semibold transition-colors ${
                        gender === g.id
                          ? 'bg-[#141816] border-[#141816] text-white'
                          : 'bg-[#F6F7F6] border-[#E2E6E3] text-[#141816] hover:border-[#141816]/30'
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#141816]">Primary Goal</p>
                <div className="space-y-2">
                  {GOAL_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setGoal(opt.id)}
                      className={`w-full rounded-2xl border px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors ${
                        goal === opt.id
                          ? 'bg-[#ECFDF5] border-[#059669]'
                          : 'bg-white border-[#E2E6E3] hover:border-[#141816]/25'
                      }`}
                    >
                      <div>
                        <p className="text-sm font-bold text-[#141816]">{opt.label}</p>
                        <p className="text-xs text-[#525B56]">{opt.hint}</p>
                      </div>
                      {goal === opt.id && (
                        <Check className="w-4 h-4 text-[#059669] shrink-0 stroke-[3]" />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <div>
                <h2 className="font-display text-xl font-bold text-[#141816]">
                  Training rhythm &amp; setup
                </h2>
                <p className="mt-1 text-sm text-[#525B56]">
                  Pick your experience, weekly days, and available equipment.
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#141816]">Experience Level</p>
                <div className="space-y-2">
                  {EXP_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setExperience(opt.id)}
                      className={`w-full rounded-2xl border px-4 py-3 text-left flex items-center justify-between ${
                        experience === opt.id
                          ? 'bg-[#ECFDF5] border-[#059669]'
                          : 'bg-white border-[#E2E6E3]'
                      }`}
                    >
                      <div>
                        <p className="text-sm font-bold text-[#141816]">{opt.label}</p>
                        <p className="text-xs text-[#525B56]">{opt.hint}</p>
                      </div>
                      {experience === opt.id && <Check className="w-4 h-4 text-[#059669] stroke-[3]" />}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#141816]">Workout Days per Week</p>
                <div className="grid grid-cols-4 gap-2">
                  {[3, 4, 5, 6].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDaysPerWeek(d)}
                      className={`min-h-[48px] rounded-xl border font-mono text-sm font-bold transition-colors ${
                        daysPerWeek === d
                          ? 'bg-[#141816] border-[#141816] text-[#10B981]'
                          : 'bg-[#F6F7F6] border-[#E2E6E3] text-[#141816]'
                      }`}
                    >
                      {d}d
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#141816]">Equipment Available</p>
                <div className="space-y-2">
                  {EQUIP_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEquipment(opt.id)}
                      className={`w-full rounded-2xl border px-4 py-3 text-left flex items-center justify-between ${
                        equipment === opt.id
                          ? 'bg-[#ECFDF5] border-[#059669]'
                          : 'bg-white border-[#E2E6E3]'
                      }`}
                    >
                      <div>
                        <p className="text-sm font-bold text-[#141816]">{opt.label}</p>
                        <p className="text-xs text-[#525B56]">{opt.hint}</p>
                      </div>
                      {equipment === opt.id && <Check className="w-4 h-4 text-[#059669] stroke-[3]" />}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div>
                <h2 className="font-display text-xl font-bold text-[#141816]">
                  Body stats &amp; BMI
                </h2>
                <p className="mt-1 text-sm text-[#525B56]">
                  Used to tailor your daily hydration target and fitness score coaching tips.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#EEF1EE]">
                <button
                  type="button"
                  onClick={() => setBmiMode('calc')}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold ${
                    bmiMode === 'calc' ? 'bg-white text-[#141816] shadow-xs' : 'text-[#525B56]'
                  }`}
                >
                  Height &amp; Weight
                </button>
                <button
                  type="button"
                  onClick={() => setBmiMode('manual')}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold ${
                    bmiMode === 'manual' ? 'bg-white text-[#141816] shadow-xs' : 'text-[#525B56]'
                  }`}
                >
                  Enter BMI Directly
                </button>
              </div>

              {bmiMode === 'calc' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-[#141816]">Weight (kg)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={weightKg}
                      onChange={(e) => setWeightKg(e.target.value)}
                      className="w-full min-h-[48px] rounded-xl border border-[#E2E6E3] px-3.5 font-mono text-sm tabular-nums focus:border-[#059669] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-[#141816]">Height (cm)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={heightCm}
                      onChange={(e) => setHeightCm(e.target.value)}
                      className="w-full min-h-[48px] rounded-xl border border-[#E2E6E3] px-3.5 font-mono text-sm tabular-nums focus:border-[#059669] focus:outline-none"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#141816]">Your BMI</label>
                  <input
                    type="number"
                    step="0.1"
                    value={manualBmi}
                    onChange={(e) => setManualBmi(e.target.value)}
                    placeholder="e.g. 22.8"
                    className="w-full min-h-[48px] rounded-xl border border-[#E2E6E3] px-3.5 font-mono text-sm tabular-nums focus:border-[#059669] focus:outline-none"
                  />
                </div>
              )}

              <div className="rounded-2xl bg-[#F6F7F6] border border-[#E2E6E3] p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-[#525B56]">Estimated BMI</p>
                  <p className="font-mono text-2xl font-bold text-[#141816] tabular-nums">
                    {previewPlan.bmi ? previewPlan.bmi.toFixed(1) : '—'}
                  </p>
                  {previewPlan.bmi && (
                    <p className="text-xs font-medium text-[#059669]">
                      {getBmiCategory(previewPlan.bmi)}
                    </p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-xs text-[#525B56]">Suggested Water</p>
                  <p className="font-mono text-2xl font-bold text-[#059669] tabular-nums">
                    {(previewPlan.waterTargetMl / 1000).toFixed(1)} L
                  </p>
                  <p className="text-xs text-[#525B56]">per day</p>
                </div>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div>
                <h2 className="font-display text-xl font-bold text-[#141816]">
                  Nutrition preference
                </h2>
                <p className="mt-1 text-sm text-[#525B56]">
                  We’ll personalize your daily routine cards and meal logging suggestions.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {DIET_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDiet(opt.id)}
                    className={`min-h-[60px] rounded-2xl border px-4 text-sm font-bold flex items-center justify-between transition-colors ${
                      diet === opt.id
                        ? 'bg-[#ECFDF5] border-[#059669] text-[#141816]'
                        : 'bg-white border-[#E2E6E3] text-[#141816]'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {diet === opt.id && <Check className="w-4 h-4 text-[#059669] stroke-[3]" />}
                  </button>
                ))}
              </div>
            </>
          )}

          {preparingPlan && (
            <div className="py-14 flex flex-col items-center justify-center text-center space-y-3">
              <Loader2 className="w-8 h-8 text-[#059669] animate-spin" />
              <h2 className="font-display text-lg font-bold text-[#141816]">
                {polishingPlanAi
                  ? 'Personalizing your plan on device…'
                  : 'Building your matched preset plan…'}
              </h2>
              <p className="text-xs text-[#525B56] max-w-xs leading-relaxed">
                {polishingPlanAi
                  ? 'Our safe formula locked your 7-day split. Local AI is adding concise, diet-checked coaching notes offline.'
                  : 'Matching your weekly split, set/rep scheme, hydration target, and diet cards to your profile.'}
              </p>
              {polishingPlanAi && (
                <button
                  type="button"
                  onClick={handleSkipPlanAi}
                  className="mt-2 min-h-[38px] px-4 rounded-xl border border-[#E2E6E3] text-xs font-semibold text-[#141816] hover:bg-[#EEF1EE]"
                >
                  Skip AI polish
                </button>
              )}
            </div>
          )}

          {!preparingPlan && step === 4 && (
            <>
              <div>
                <h2 className="font-display text-xl font-bold text-[#141816]">
                  {refinedPlan
                    ? 'Your AI-Personalized Plan'
                    : aiCached
                      ? 'Your Tailored Preset Plan'
                      : 'Matched Preset Plan Applied'}
                </h2>
                <p className="mt-1 text-sm text-[#525B56]">
                  {refinedPlan?.summary || previewPlan.summary}
                </p>
              </div>

              {refinedPlan ? (
                <div className="rounded-2xl bg-[#ECFDF5] border border-[#059669]/25 p-3.5 text-xs text-[#141816] leading-relaxed flex items-start gap-2.5">
                  <Cpu className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div>
                      <strong className="text-[#059669]">Preset + Local AI Personalized: </strong>
                      Your 7-day split and water target come from PulseTrack’s verified
                      formula. Local AI refined your plan rationale and meal tips privately
                      on your device with diet compliance checks.
                    </div>
                    {refinedPlan.focusNote && (
                      <p className="font-medium text-[#141816]">
                        Weekly focus: {refinedPlan.focusNote}
                      </p>
                    )}
                  </div>
                </div>
              ) : aiCached ? (
                <div className="rounded-2xl bg-[#ECFDF5] border border-[#059669]/25 p-3.5 text-xs text-[#141816] leading-relaxed flex items-start gap-2.5">
                  <Cpu className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-[#059669]">Preset + Local AI Ready: </strong>
                    Your weekly split uses PulseTrack’s safe coaching preset for your
                    goal, BMI, and equipment. Local AI stays ready for offline meal scans,
                    voice notes, and fitness score coaching.
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900 leading-relaxed space-y-2.5">
                  <div>
                    <strong className="text-amber-950">
                      Local AI isn’t downloaded yet:
                    </strong>{' '}
                    We matched a structured <strong>preset plan</strong> for your body
                    profile, goal, equipment, and diet preference. You can edit every
                    workout and meal card later—or download the local AI models for
                    on-device coaching tips, meal photos, and voice notes.
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAILoader();
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-xl bg-[#141816] text-xs font-semibold text-white hover:bg-[#262C29]"
                  >
                    <Download className="w-3.5 h-3.5 text-[#10B981]" />
                    <span>Download Local AI Models</span>
                  </button>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#141816]">Weekly Split Preview</p>
                <div className="rounded-2xl border border-[#E2E6E3] divide-y divide-[#EEF1EE]">
                  {previewPlan.workoutDays
                    .sort((a, b) => [1, 2, 3, 4, 5, 6, 0].indexOf(a.dayOfWeek) - [1, 2, 3, 4, 5, 6, 0].indexOf(b.dayOfWeek))
                    .map((d) => (
                      <div key={d.dayOfWeek} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-semibold text-[#525B56] w-9">
                          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.dayOfWeek]}
                        </span>
                        <span className="flex-1 font-semibold text-[#141816] truncate">
                          {d.title}
                        </span>
                        <span className="font-mono text-[#059669] tabular-nums shrink-0">
                          {d.items.length} moves
                        </span>
                      </div>
                    ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#141816]">Nutrition &amp; Water Cards</p>
                <div className="space-y-1.5">
                  {previewPlan.nutritionTemplates.map((n) => {
                    const aiMealTip = refinedPlan?.mealSubtitles?.[n.title];
                    return (
                      <div
                        key={n.title}
                        className="rounded-xl bg-[#F6F7F6] px-3 py-2 text-xs"
                      >
                        <p className="font-semibold text-[#141816]">{n.title}</p>
                        <p className="text-[#525B56]">{aiMealTip || n.subtitle}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#EEF1EE] flex items-center gap-2.5 shrink-0">
          {isFirst ? (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] px-4 rounded-2xl border border-[#E2E6E3] text-sm font-medium text-[#525B56] hover:bg-[#EEF1EE]"
            >
              Skip
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="min-h-[48px] px-4 rounded-2xl border border-[#E2E6E3] text-sm font-semibold text-[#141816] inline-flex items-center gap-1.5 hover:bg-[#EEF1EE]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
          )}

          <button
            type="button"
            disabled={saving || preparingPlan}
            onClick={isLast ? handleApply : handleNext}
            className="flex-1 min-h-[48px] rounded-2xl bg-[#141816] text-sm font-semibold text-white inline-flex items-center justify-center gap-2 hover:bg-[#262C29] disabled:opacity-60 transition-colors"
          >
            <span>
              {saving
                ? 'Applying your plan…'
                : preparingPlan
                  ? 'Preparing preview…'
                  : isLast
                    ? aiCached
                      ? 'Accept & Start Tour'
                      : 'Accept Preset & Start Tour'
                    : step === 3
                      ? 'Build My Plan Preview'
                      : 'Next'}
            </span>
            {!isLast && !preparingPlan && <ArrowRight className="w-4 h-4 text-[#10B981]" />}
          </button>
        </div>
      </div>
    </div>
  );
};
