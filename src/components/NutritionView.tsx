import React from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Droplets,
  Mic,
  Minus,
  Plus,
  Type,
  Utensils,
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
    <div className="space-y-6 pb-10">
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

      {/* Daily Routines — Square Tick Cards */}
      {routines.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-display text-base font-bold text-[#141816]">
              Daily Routines
            </h2>
            <span className="font-mono text-xs text-[#525B56] tabular-nums">
              {routines.filter((i) => i.completed).length}/{routines.length}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {routines.map((item) => {
              const done = item.completed;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onToggleRoutine(item)}
                  aria-pressed={done}
                  className={`aspect-square w-full rounded-2xl border p-4 flex flex-col justify-between text-left transition-colors active:scale-[0.98] ${
                    done
                      ? 'bg-[#ECFDF5] border-[#059669] shadow-xs'
                      : 'bg-white border-[#E2E6E3] hover:border-[#141816]/35'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 w-full">
                    <span
                      className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                        done ? 'bg-[#059669]/15 text-[#059669]' : 'bg-[#EEF1EE] text-[#059669]'
                      }`}
                    >
                      <Utensils className="w-5 h-5" />
                    </span>
                    <span
                      className={`h-7 w-7 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                        done
                          ? 'bg-[#059669] border-[#059669] text-white'
                          : 'bg-white border-[#CBD3CE]'
                      }`}
                      aria-hidden="true"
                    >
                      {done && <Check className="w-4 h-4 stroke-[3]" />}
                    </span>
                  </div>

                  <div className="space-y-1 min-w-0">
                    <p
                      className={`font-display text-[15px] font-bold leading-snug line-clamp-2 ${
                        done
                          ? 'text-[#059669] line-through decoration-[#059669]/50'
                          : 'text-[#141816]'
                      }`}
                    >
                      {item.title}
                    </p>
                    {item.subtitle && (
                      <p className="text-xs text-[#525B56] line-clamp-1">
                        {item.subtitle}
                      </p>
                    )}
                    <p
                      className={`text-[11px] font-semibold pt-0.5 ${
                        done ? 'text-[#059669]' : 'text-[#88928C]'
                      }`}
                    >
                      {done ? 'Done' : 'Tap to tick'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Meal Logging — Square Cards */}
      {meals.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-display text-base font-bold text-[#141816]">
              Meals
            </h2>
            <span className="font-mono text-xs text-[#525B56] tabular-nums">
              {meals.filter((i) => i.completed).length}/{meals.length}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {meals.map((item) => {
              const logged = item.completed;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenMealSheet(item)}
                  className={`aspect-square w-full rounded-2xl border p-4 flex flex-col justify-between text-left transition-colors active:scale-[0.98] ${
                    logged
                      ? 'bg-[#ECFDF5] border-[#059669] shadow-xs'
                      : 'bg-white border-[#E2E6E3] hover:border-[#141816]/35'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 w-full">
                    <span
                      className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                        logged ? 'bg-[#059669]/15 text-[#059669]' : 'bg-[#EEF1EE] text-[#059669]'
                      }`}
                    >
                      {logged && item.inputSource
                        ? sourceIcon(item.inputSource)
                        : <Camera className="w-5 h-5" />}
                    </span>
                    <span
                      className={`h-7 w-7 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        logged
                          ? 'bg-[#059669] border-[#059669] text-white'
                          : 'bg-white border-[#CBD3CE]'
                      }`}
                      aria-hidden="true"
                    >
                      {logged && <Check className="w-4 h-4 stroke-[3]" />}
                    </span>
                  </div>

                  <div className="space-y-1 min-w-0">
                    <p
                      className={`font-display text-[15px] font-bold leading-snug line-clamp-1 ${
                        logged ? 'text-[#059669]' : 'text-[#141816]'
                      }`}
                    >
                      {item.title}
                    </p>
                    {logged && item.logText ? (
                      <p className="text-xs text-[#262C29] line-clamp-2 leading-snug">
                        {item.logText}
                      </p>
                    ) : (
                      <p className="text-xs text-[#525B56] line-clamp-2 leading-snug">
                        Photo, voice, or text
                      </p>
                    )}
                    {item.aiNote ? (
                      <p className="font-mono text-[11px] font-medium text-[#059669] truncate tabular-nums">
                        {item.aiNote}
                      </p>
                    ) : (
                      <p
                        className={`text-[11px] font-semibold pt-0.5 ${
                          logged ? 'text-[#059669]' : 'text-[#88928C]'
                        }`}
                      >
                        {logged ? 'Logged' : 'Tap to log'}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Hydration Cards — Simple Static Counter */}
      {waterCards.map((item) => {
        const waterPct = Math.min(100, Math.round((item.waterMl / waterTargetMl) * 100));
        return (
          <section
            key={item.id}
            className={`rounded-3xl border p-5 space-y-4 ${
              item.completed
                ? 'bg-[#ECFDF5] border-[#059669]'
                : 'bg-white border-[#E2E6E3]'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-1.5 font-display text-base font-bold text-[#141816]">
                  <Droplets className="w-4 h-4 text-[#059669]" />
                  <span>{item.title}</span>
                </h2>
                <p className="mt-1 font-mono text-sm text-[#525B56] tabular-nums">
                  <strong className="text-[#141816] text-2xl">
                    {(item.waterMl / 1000).toFixed(2)} L
                  </strong>{' '}
                  / {(waterTargetMl / 1000).toFixed(1)} L ({waterPct}%)
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateWater(item, item.waterMl, !item.completed)
                }
                aria-pressed={item.completed}
                className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  item.completed
                    ? 'bg-[#059669] border-[#059669] text-white'
                    : 'bg-white border-[#E2E6E3] text-[#141816] hover:bg-[#EEF1EE]'
                }`}
              >
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>{item.completed ? 'Done' : 'Mark Done'}</span>
              </button>
            </div>

            <div className="h-2.5 w-full rounded-full bg-[#EEF1EE] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#059669] transition-all duration-200"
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
                className="min-h-[44px] rounded-xl border border-[#E2E6E3] bg-white text-sm font-semibold text-[#141816] flex items-center justify-center gap-1 hover:bg-[#EEF1EE] disabled:opacity-40 transition-colors"
              >
                <Minus className="w-4 h-4" />
                <span className="font-mono text-xs tabular-nums">250ml</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateWater(item, item.waterMl + 250)}
                className="min-h-[44px] rounded-xl bg-white border border-[#059669]/35 text-sm font-semibold text-[#059669] flex items-center justify-center gap-1 hover:bg-[#ECFDF5] transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span className="font-mono text-xs tabular-nums">250ml</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateWater(item, item.waterMl + 500)}
                className="min-h-[44px] rounded-xl bg-[#059669] text-sm font-semibold text-white flex items-center justify-center gap-1 hover:bg-[#047857] transition-colors"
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
