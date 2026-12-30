import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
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
  onBack,
  onScoreUpdated,
}) => {
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showContext, setShowContext] = useState(false);
  const [history, setHistory] = useState<FitnessScoreDTO[]>([]);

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

  const handleEvaluate = async () => {
    if (!user) return;
    setEvaluating(true);
    setError(null);
    try {
      // Compute score instantly on-device (zero cloud AI API calls)
      const localResult = evaluateDailyScoreLocally({
        date,
        dayOfWeek,
        user,
        workoutDay,
        nutritionItems,
      });

      const res = await authFetch('/api/scores', {
        method: 'POST',
        body: JSON.stringify({
          date: localResult.date,
          score: localResult.score,
          workoutScore: localResult.workoutScore,
          nutritionScore: localResult.nutritionScore,
          hydrationScore: localResult.hydrationScore,
          verdict: localResult.verdict,
          tips: localResult.tips,
          compactContext: localResult.compactContext,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not save fitness score.');
      }
      onScoreUpdated(data.score);
      void loadHistory();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Fitness score calculation failed. Please try again.',
      );
    } finally {
      setEvaluating(false);
    }
  };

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
      <div className="rounded-3xl bg-[#141816] text-white p-6 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#10B981]">
              Daily Fitness Score · On-Device
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">
              {currentScore ? 'Your Day Evaluated' : 'Ready to Score Today'}
            </h1>
            <p className="mt-1.5 text-sm text-[#B8C2BC] leading-relaxed">
              {currentScore
                ? currentScore.verdict
                : 'Scores your workouts, nutrition check-ins, hydration, and BMI profile locally with zero cloud API usage.'}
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

        <button
          type="button"
          onClick={handleEvaluate}
          disabled={evaluating}
          className="w-full min-h-[50px] rounded-2xl bg-[#10B981] text-[#141816] text-sm font-bold flex items-center justify-center gap-2 hover:bg-[#34D399] disabled:opacity-60 transition-all active:scale-[0.98]"
        >
          <RefreshCw className={`w-4 h-4 ${evaluating ? 'animate-spin' : ''}`} />
          <span>
            {evaluating
              ? 'Saving today’s score...'
              : currentScore
                ? 'Re-Evaluate Today’s Score'
                : 'Calculate My Fitness Score'}
          </span>
        </button>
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
            <h2 className="font-display text-base font-bold text-[#141816]">
              Focus for Tomorrow
            </h2>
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
