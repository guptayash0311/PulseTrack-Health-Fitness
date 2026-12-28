import React from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronRight,
  Droplets,
  Mic,
  Minus,
  Plus,
  Type,
} from 'lucide-react';
import type { NutritionItemDTO } from '../shared/types.ts';
import { ProgressRing } from './ProgressRing.tsx';

interface NutritionViewProps {
  date: string;
  items: NutritionItemDTO[];
  waterTargetMl: number;
  onBack: () => void;
  onToggleRoutine: (item: NutritionItemDTO) => void;
  onOpenMealSheet: (item: NutritionItemDTO) => void;
  onUpdateWater: (item: NutritionItemDTO, nextWaterMl: number, completed?: boolean) => void;
  onEditCards: () => void;
}

export const NutritionView: React.FC<NutritionViewProps> = ({
  date,
  items,
  waterTargetMl,
  onBack,
  onToggleRoutine,
  onOpenMealSheet,
  onUpdateWater,
  onEditCards,
}) => {
  const routines = items.filter((i) => i.kind === 'routine');
  const meals = items.filter((i) => i.kind === 'meal');
  const waterCards = items.filter((i) => i.kind === 'water');

  const doneCount = items.filter((i) => i.completed).length;
  const pct = items.length > 0 ? Math.round((doneCount / items.length) * 100) : 0;

  const sourceIcon = (source: NutritionItemDTO['inputSource']) => {
    if (source === 'photo') return <Camera className="w-3.5 h-3.5" />;
    if (source === 'voice') return <Mic className="w-3.5 h-3.5" />;
    if (source === 'text') return <Type className="w-3.5 h-3.5" />;
    return null;
  };

  return (
    <div className="space-y-6 animate-fade-in pb-10">
      {/* Sub-header */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-2 -ml-2 rounded-xl text-sm font-medium text-[#525B56] hover:bg-[#EEF1EE] hover:text-[#141816] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Hub</span>
        </button>

        <button
          type="button"
          onClick={onEditCards}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-[#E2E6E3] bg-white text-xs font-semibold text-[#141816] hover:bg-[#EEF1EE] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5 text-[#059669]" />
          <span>Edit Cards</span>
        </button>
      </div>

      {/* Summary Header Card */}
      <div className="rounded-3xl bg-white border border-[#E2E6E3] p-5 flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#059669]">Nutrition · {date}</p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#141816]">
            Daily Fuel &amp; Hydration
          </h1>
          <p className="mt-1 text-sm text-[#525B56] tabular-nums">
            {doneCount} of {items.length} check-ins completed today
          </p>
        </div>
        <ProgressRing value={pct} size={64} strokeWidth={6} />
      </div>

      {/* Routine Check-Off Cards (e.g. High Protein Oats) */}
      {routines.length > 0 && (
        <section className="space-y-3">
          <h2 className="px-1 font-display text-base font-bold text-[#141816]">
            Daily Routines
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {routines.map((item) => {
              const done = item.completed;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onToggleRoutine(item)}
                  className={`w-full min-h-[68px] rounded-2xl border px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-all active:scale-[0.985] ${
                    done
                      ? 'bg-[#ECFDF5] border-[#059669]/35'
                      : 'bg-white border-[#E2E6E3] hover:border-[#141816]/25'
                  }`}
                >
                  <div className="min-w-0">
                    <p
                      className={`text-[15px] font-semibold ${
                        done ? 'text-[#059669]' : 'text-[#141816]'
                      }`}
                    >
                      {item.title}
                    </p>
                    {item.subtitle && (
                      <p className="mt-0.5 text-xs text-[#525B56] truncate">
                        {item.subtitle}
                      </p>
                    )}
                  </div>
                  <span
                    className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                      done
                        ? 'bg-[#059669] text-white animate-check-pop'
                        : 'border-2 border-[#CBD2CD] bg-white text-transparent'
                    }`}
                    aria-hidden="true"
                  >
                    <Check className="w-4 h-4 stroke-[3]" />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Meal Logging Cards (Breakfast, Lunch, Snacks, Dinner) */}
      {meals.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-display text-base font-bold text-[#141816]">
              Meals
            </h2>
            <span className="text-xs text-[#525B56]">
              Tap to log photo, voice, or text
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {meals.map((item) => {
              const logged = item.completed;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenMealSheet(item)}
                  className={`w-full rounded-2xl border p-4 text-left transition-all active:scale-[0.985] ${
                    logged
                      ? 'bg-[#ECFDF5] border-[#059669]/35'
                      : 'bg-white border-[#E2E6E3] hover:border-[#141816]/25'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-[15px] font-semibold text-[#141816]">
                          {item.title}
                        </p>
                        {logged && (
                          <span className="text-xs font-medium text-[#059669] inline-flex items-center gap-1">
                            {sourceIcon(item.inputSource)}
                            <span>Logged</span>
                          </span>
                        )}
                      </div>
                      {logged && item.logText ? (
                        <p className="mt-1.5 text-sm text-[#262C29] line-clamp-2 leading-relaxed">
                          {item.logText}
                        </p>
                      ) : (
                        <p className="mt-1 text-xs text-[#525B56]">
                          {item.subtitle || 'Tap to log photo, voice note, or text'}
                        </p>
                      )}
                      {item.aiNote && (
                        <p className="mt-1.5 font-mono text-xs text-[#059669] tabular-nums">
                          {item.aiNote}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                      {logged ? (
                        <span className="h-7 w-7 rounded-full bg-[#059669] text-white flex items-center justify-center animate-check-pop">
                          <Check className="w-4 h-4 stroke-[3]" />
                        </span>
                      ) : (
                        <ChevronRight className="w-5 h-5 text-[#88928C]" />
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Hydration Cards */}
      {waterCards.map((item) => {
        const waterPct = Math.min(100, Math.round((item.waterMl / waterTargetMl) * 100));
        return (
          <section
            key={item.id}
            className="rounded-3xl bg-white border border-[#E2E6E3] p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#141816]">
                  <Droplets className="w-4 h-4 text-[#059669]" />
                  <span>{item.title}</span>
                </h2>
                <p className="mt-1 font-mono text-sm text-[#525B56] tabular-nums">
                  <strong className="text-[#141816] text-lg">
                    {(item.waterMl / 1000).toFixed(2)} L
                  </strong>{' '}
                  / {(waterTargetMl / 1000).toFixed(1)} L goal ({waterPct}%)
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateWater(item, item.waterMl, !item.completed)
                }
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  item.completed
                    ? 'bg-[#059669] text-white'
                    : 'border border-[#E2E6E3] text-[#141816] hover:bg-[#EEF1EE]'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                <span>{item.completed ? 'Goal Checked' : 'Mark Done'}</span>
              </button>
            </div>

            <div className="h-3 w-full rounded-full bg-[#EEF1EE] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#059669] transition-all duration-300"
                style={{ width: `${waterPct}%` }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() =>
                  onUpdateWater(item, Math.max(0, item.waterMl - 250))
                }
                disabled={item.waterMl <= 0}
                className="min-h-[44px] rounded-xl border border-[#E2E6E3] bg-[#F6F7F6] text-sm font-semibold text-[#141816] flex items-center justify-center gap-1 hover:bg-[#EEF1EE] disabled:opacity-40 transition-colors"
              >
                <Minus className="w-4 h-4" />
                <span className="font-mono text-xs tabular-nums">250ml</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateWater(item, item.waterMl + 250)}
                className="min-h-[44px] rounded-xl bg-[#141816] text-sm font-semibold text-white flex items-center justify-center gap-1 hover:bg-[#262C29] transition-colors active:scale-[0.98]"
              >
                <Plus className="w-4 h-4 text-[#10B981]" />
                <span className="font-mono text-xs tabular-nums">250ml</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateWater(item, item.waterMl + 500)}
                className="min-h-[44px] rounded-xl bg-[#059669] text-sm font-semibold text-white flex items-center justify-center gap-1 hover:bg-[#047857] transition-colors active:scale-[0.98]"
              >
                <Plus className="w-4 h-4" />
                <span className="font-mono text-xs tabular-nums">500ml</span>
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
};
