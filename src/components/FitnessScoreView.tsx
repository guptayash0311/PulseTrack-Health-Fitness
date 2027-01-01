import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Cpu,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import {
  buildNormalizedScoreContext,
  extractScoreSource,
  withScoreSourceLine,
} from '../lib/aiContext.ts';
import { authFetch } from '../lib/firebase.ts';
import {
  isLocalAICachedOnDevice,
  refineScoreCoachingLocally,
  type LocalAIState,
} from '../lib/localAiClient.ts';
import { evaluateDailyScoreLocally } from '../lib/localScoreEngine.ts';
import type {
  FitnessScoreDTO,
  NutritionItemDTO,
  UserProfile,
  WorkoutDayDTO,
} from '../shared/types.ts';
import { ProgressRing } from './ProgressRing.tsx';

interface FitnessScoreViewProps {
  date: string;
  dayOfWeek: number;
  user: UserProfile | null;
  workoutDay: WorkoutDayDTO | null;
  nutritionItems: NutritionItemDTO[];
  currentScore: FitnessScoreDTO | null;
  aiState?: LocalAIState;
  onOpenAILoader?: () => void;
  onBack: () => void;
  onScoreUpdated: (score: FitnessScoreDTO) => void;
}

export const FitnessScoreView: React.FC<FitnessScoreViewProps> = ({
  date,
  dayOfWeek,
  user,
  workoutDay,
  nutritionItems,
  currentScore,
  aiState,
  onOpenAILoader,
  onBack,
  onScoreUpdated,
}) => {
  const [evaluating, setEvaluating] = useState(false);
  const [polishingAi, setPolishingAi] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showContext, setShowContext] = useState(false);
  const [history, setHistory] = useState<FitnessScoreDTO[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const loadHistory = async () => {
    try {
      const res = await authFetch('/api/scores');
      if (!res.ok) return;
      const data = await res.json();
      setHistory(data.scores ?? []);
    } catch (err) {
      console.error('Could not load score history:', err);
    }
  };

  useEffect(() => {
    void loadHistory();
  }, [currentScore?.evaluatedAt]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const persistScore = async (payload: {
    date: string;
    score: number;
    workoutScore: number;
    nutritionScore: number;
    hydrationScore: number;
    verdict: string;
    tips: string[];
    compactContext: string;
  }): Promise<FitnessScoreDTO> => {
    const res = await authFetch('/api/scores', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Could not save fitness score.');
    }
    return data.score as FitnessScoreDTO;
  };

  const handleSkipAiPolish = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setPolishingAi(false);
    setAiNote('Keeping instant formula coaching tips.');
  };

  const handleEvaluate = async () => {
    if (!user) return;
    abortRef.current?.abort();
    setEvaluating(true);
    setPolishingAi(false);
    setAiNote(null);
    setError(null);
    try {
      // 1. Always compute and save the deterministic weighted score immediately
      const localResult = evaluateDailyScoreLocally({
        date,
        dayOfWeek,
        user,
        workoutDay,
        nutritionItems,
      });

      const baseSaved = await persistScore({
        date: localResult.date,
        score: localResult.score,
        workoutScore: localResult.workoutScore,
        nutritionScore: localResult.nutritionScore,
        hydrationScore: localResult.hydrationScore,
        verdict: localResult.verdict,
        tips: localResult.tips,
        compactContext: withScoreSourceLine(localResult.compactContext, 'formula'),
      });
      onScoreUpdated(baseSaved);
      setEvaluating(false);
      void loadHistory();

      // 2. Opt-in on-device SmolVLM coaching refinement when models are already cached
      const aiAvailable =
        Boolean(aiState?.visionReady || aiState?.cachedOnDevice) ||
        (await isLocalAICachedOnDevice());

      if (!aiAvailable) return;

      const controller = new AbortController();
      abortRef.current = controller;
      setPolishingAi(true);

      const normalizedCtx = buildNormalizedScoreContext({
        user,
        workoutDay,
        nutritionItems,
        baseScore: localResult,
      });

      const refined = await refineScoreCoachingLocally(
        normalizedCtx,
        25_000,
        controller.signal,
      );

      if (controller.signal.aborted) return;

      if (refined) {
        const aiSaved = await persistScore({
          date: localResult.date,
          score: localResult.score,
          workoutScore: localResult.workoutScore,
          nutritionScore: localResult.nutritionScore,
          hydrationScore: localResult.hydrationScore,
          verdict: refined.verdict,
          tips: refined.tips,
          compactContext: withScoreSourceLine(localResult.compactContext, 'local_ai'),
        });
        onScoreUpdated(aiSaved);
        setAiNote('Coaching tips refined privately on your device.');
        void loadHistory();
      } else {
        setAiNote('Using instant formula coaching tips.');
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Fitness score calculation failed. Please try again.',
      );
    } finally {
      abortRef.current = null;
      setEvaluating(false);
      setPolishingAi(false);
    }
  };

  const scoreSource = extractScoreSource(currentScore?.compactContext);
  const aiCached = Boolean(aiState?.visionReady || aiState?.cachedOnDevice);

  const renderMetricBar = (label: string, val: number) => (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-[#525B56]">{label}</span>
        <span className="font-mono font-semibold text-[#141816] tabular-nums">
          {val.toFixed(1)} / 10
        </span>
      </div>
      <div className="h-2 rounded-full bg-[#EEF1EE] overflow-hidden">
        <div
          className="h-full rounded-full bg-[#059669] transition-all duration-500"
          style={{ width: `${Math.min(100, Math.max(0, val * 10))}%` }}
        />
      </div>
    </div>
  );

  return (
    <div className="space-y-6 animate-fade-in pb-10">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-2 -ml-2 rounded-xl text-sm font-medium text-[#525B56] hover:bg-[#EEF1EE] hover:text-[#141816] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Hub</span>
        </button>

        <span className="font-mono text-xs text-[#525B56] tabular-nums">
          {date}
        </span>
      </div>

      {/* Main Score Card */}
      <div className="rounded-3xl bg-[#141816] text-white p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#10B981]">
              {currentScore
                ? scoreSource === 'local_ai'
                  ? 'Daily Fitness Score · Local AI Coaching'
                  : 'Daily Fitness Score · Formula Coaching'
                : 'Daily Fitness Score · Weighted Formula'}
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">
              {currentScore ? 'Your Day Evaluated' : 'Ready to Score Today'}
            </h1>
            <p className="mt-1.5 text-sm text-[#B8C2BC] leading-relaxed">
              {currentScore
                ? currentScore.verdict
                : 'Formula locks Training (45%), Nutrition (35%), and Hydration (20%). When local AI is cached, it also polishes personalized tips on device.'}
            </p>
          </div>

          <ProgressRing
            value={currentScore ? currentScore.score * 10 : 0}
            size={84}
            strokeWidth={7}
            label={currentScore ? currentScore.score.toFixed(1) : '—'}
            trackColor="rgba(255,255,255,0.14)"
            progressColor="#10B981"
            textClassName="font-mono text-xl font-bold text-white"
          />
        </div>

        {polishingAi && (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/10 px-4 py-2.5 text-xs text-[#E5ECE7]">
            <span className="inline-flex items-center gap-2 min-w-0">
              <Cpu className="w-3.5 h-3.5 text-[#10B981] shrink-0 animate-pulse" />
              <span className="truncate">Polishing coaching tips on device...</span>
            </span>
            <button
              type="button"
              onClick={handleSkipAiPolish}
              className="min-h-[32px] px-2.5 rounded-lg bg-white/15 font-semibold text-white hover:bg-white/25 shrink-0 transition-colors"
            >
              Use instant tips
            </button>
          </div>
        )}

        {!polishingAi && aiNote && (
          <p className="text-xs text-[#A7B5AC]">{aiNote}</p>
        )}

        <button
          type="button"
          onClick={handleEvaluate}
          disabled={evaluating || polishingAi}
          className="w-full min-h-[50px] rounded-2xl bg-[#10B981] text-[#141816] text-sm font-bold flex items-center justify-center gap-2 hover:bg-[#34D399] disabled:opacity-60 transition-all active:scale-[0.98]"
        >
          <RefreshCw className={`w-4 h-4 ${evaluating ? 'animate-spin' : ''}`} />
          <span>
            {evaluating
              ? 'Saving today’s score...'
              : polishingAi
                ? 'Refining tips locally...'
                : currentScore
                  ? 'Re-Evaluate Today’s Score'
                  : 'Calculate My Fitness Score'}
          </span>
        </button>

        {!aiCached && onOpenAILoader && (
          <button
            type="button"
            onClick={onOpenAILoader}
            className="w-full text-center text-xs text-[#A7B5AC] hover:text-white underline underline-offset-4 transition-colors"
          >
            Enable local AI for on-device coaching tips
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {/* Breakdown & Next-Day Tips */}
      {currentScore && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-3xl bg-white border border-[#E2E6E3] p-5 space-y-4">
            <h2 className="font-display text-base font-bold text-[#141816]">
              Score Breakdown
            </h2>
            {renderMetricBar('Training (45%)', currentScore.workoutScore)}
            {renderMetricBar('Nutrition (35%)', currentScore.nutritionScore)}
            {renderMetricBar('Hydration (20%)', currentScore.hydrationScore)}
          </div>

          <div className="rounded-3xl bg-white border border-[#E2E6E3] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#141816]">
                Focus for Tomorrow
              </h2>
              <span className="font-mono text-[11px] font-semibold text-[#059669]">
                {scoreSource === 'local_ai' ? 'Local AI' : 'Formula'}
              </span>
            </div>
            <ul className="space-y-2.5 text-sm text-[#262C29] leading-relaxed">
              {currentScore.tips.map((tip, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-semibold text-[#059669] mt-0.5 tabular-nums">
                    0{idx + 1}.
                  </span>
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Collapsible Compact Context Preview */}
      {currentScore && (
        <div className="rounded-2xl bg-white border border-[#E2E6E3] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowContext((s) => !s)}
            className="w-full min-h-[48px] px-4 flex items-center justify-between text-xs font-semibold text-[#525B56] hover:bg-[#F6F7F6] transition-colors"
          >
            <span>View compact daily summary used for scoring</span>
            {showContext ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
          {showContext && (
            <pre className="px-4 pb-4 pt-1 font-mono text-xs text-[#262C29] whitespace-pre-wrap break-words leading-relaxed border-t border-[#EEF1EE]">
              {currentScore.compactContext}
            </pre>
          )}
        </div>
      )}

      {/* Recent Score History */}
      {history.length > 0 && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 px-1 font-display text-base font-bold text-[#141816]">
            <TrendingUp className="w-4 h-4 text-[#059669]" />
            <span>Recent Daily Scores</span>
          </h2>
          <div className="rounded-3xl bg-white border border-[#E2E6E3] divide-y divide-[#EEF1EE]">
            {history.map((s) => (
              <div
                key={s.date}
                className="flex items-center justify-between gap-4 px-5 py-3.5"
              >
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-[#141816] tabular-nums">
                    {s.date}
                  </p>
                  <p className="mt-0.5 text-xs text-[#525B56] truncate">
                    {s.verdict}
                  </p>
                </div>
                <span className="font-mono text-lg font-bold text-[#059669] tabular-nums shrink-0">
                  {s.score.toFixed(1)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

