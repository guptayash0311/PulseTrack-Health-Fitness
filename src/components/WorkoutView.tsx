import React from 'react';
import { ArrowLeft, Check, Dumbbell, Flame, Plus } from 'lucide-react';
import type { WorkoutDayDTO, WorkoutItemDTO } from '../shared/types.ts';
import { ProgressRing } from './ProgressRing.tsx';

interface WorkoutViewProps {
  date: string;
  workoutDay: WorkoutDayDTO | null;
  onBack: () => void;
  onToggleItem: (item: WorkoutItemDTO) => void;
  onEditPlan: () => void;
}

const DAY_FULL = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export const WorkoutView: React.FC<WorkoutViewProps> = ({
  date,
  workoutDay,
  onBack,
  onToggleItem,
  onEditPlan,
}) => {
  const items = workoutDay?.items ?? [];
  const strength = items.filter((i) => i.category === 'strength');
  const cardio = items.filter((i) => i.category === 'cardio');
  const doneCount = items.filter((i) => i.completed).length;
  const pct = items.length > 0 ? Math.round((doneCount / items.length) * 100) : 0;

  const renderExerciseCard = (item: WorkoutItemDTO) => {
    const done = !!item.completed;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onToggleItem(item)}
        className={`w-full min-h-[64px] rounded-2xl border px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-all active:scale-[0.985] ${
          done
            ? 'bg-[#ECFDF5] border-[#059669]/35'
            : 'bg-white border-[#E2E6E3] hover:border-[#141816]/25'
        }`}
      >
        <div className="min-w-0">
          <p
            className={`text-[15px] font-semibold leading-snug ${
              done ? 'text-[#059669] line-through decoration-[#059669]/50' : 'text-[#141816]'
            }`}
          >
            {item.name}
          </p>
          <p className="mt-0.5 font-mono text-xs text-[#525B56] tabular-nums">
            {item.target}
          </p>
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
  };

  return (
    <div className="space-y-6 animate-fade-in pb-10">
      {/* View Sub-Header */}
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
          onClick={onEditPlan}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-[#E2E6E3] bg-white text-xs font-semibold text-[#141816] hover:bg-[#EEF1EE] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5 text-[#059669]" />
          <span>Edit Plan</span>
        </button>
      </div>

      {/* Split Summary Hero Card */}
      <div className="rounded-3xl bg-white border border-[#E2E6E3] p-5 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[#059669]">
            {workoutDay ? DAY_FULL[workoutDay.dayOfWeek] : ''} · {date}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#141816]">
            {workoutDay?.title ?? 'Today’s Workout'}
          </h1>
          <p className="mt-1 text-sm text-[#525B56] tabular-nums">
            {doneCount} of {items.length} exercises completed
            {workoutDay?.subtitle ? ` · ${workoutDay.subtitle}` : ''}
          </p>
        </div>

        <ProgressRing value={pct} size={64} strokeWidth={6} />
      </div>

      {/* Strength Section */}
      {strength.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#141816]">
              <Dumbbell className="w-4 h-4 text-[#059669]" />
              <span>Strength Training</span>
            </h2>
            <span className="font-mono text-xs text-[#525B56] tabular-nums">
              {strength.filter((i) => i.completed).length}/{strength.length}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {strength.map(renderExerciseCard)}
          </div>
        </section>
      )}

      {/* Cardio Section */}
      {cardio.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#141816]">
              <Flame className="w-4 h-4 text-[#059669]" />
              <span>Cardio &amp; Conditioning</span>
            </h2>
            <span className="font-mono text-xs text-[#525B56] tabular-nums">
              {cardio.filter((i) => i.completed).length}/{cardio.length}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {cardio.map(renderExerciseCard)}
          </div>
        </section>
      )}

      {items.length === 0 && (
        <div className="rounded-3xl bg-white border border-[#E2E6E3] p-8 text-center">
          <p className="font-display text-base font-bold text-[#141816]">
            No exercises scheduled for this day
          </p>
          <p className="mt-1 text-sm text-[#525B56]">
            Add strength or cardio cards in your weekly plan editor.
          </p>
          <button
            type="button"
            onClick={onEditPlan}
            className="mt-4 min-h-[44px] px-5 rounded-xl bg-[#141816] text-sm font-semibold text-white hover:bg-[#262C29]"
          >
            Add Exercise Cards
          </button>
        </div>
      )}
    </div>
  );
};
