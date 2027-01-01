import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import type { AppView } from './SideDrawer.tsx';

interface TourStep {
  selector: string;
  title: string;
  description: string;
  requiresView?: AppView;
  requiresDrawer?: boolean;
  padding?: number;
  radius?: number;
}

const TOUR_STEPS: TourStep[] = [
  {
    selector: '[data-tour="date-strip"]',
    title: 'Switch any day',
    description:
      'Tap a date here to view past logs or jump back to today’s scheduled plan.',
    requiresView: 'hub',
    requiresDrawer: false,
    padding: 6,
    radius: 18,
  },
  {
    selector: '[data-tour="card-workout"]',
    title: 'Track your workout',
    description:
      'Opens today’s auto-matched strength & cardio split. Tap each exercise card to mark it done.',
    requiresView: 'hub',
    requiresDrawer: false,
    padding: 6,
    radius: 24,
  },
  {
    selector: '[data-tour="card-nutrition"]',
    title: 'Meals & hydration',
    description:
      'Check off daily routines, snap meal photos, record voice notes, and tap +250 / +500 ml for water.',
    requiresView: 'hub',
    requiresDrawer: false,
    padding: 6,
    radius: 24,
  },
  {
    selector: '[data-tour="card-score"]',
    title: 'Daily Fitness Score',
    description:
      'Tap here anytime for your score out of 10 with BMI-aware tips from today’s logs.',
    requiresView: 'hub',
    requiresDrawer: false,
    padding: 6,
    radius: 24,
  },
  {
    selector: '[data-tour="feedback-button"]',
    title: 'Send feedback or report a bug',
    description:
      'Tap this icon from any screen to share suggestions, request new features, or report a bug with category & severity so we can fix it fast.',
    requiresView: 'hub',
    requiresDrawer: false,
    padding: 4,
    radius: 14,
  },
  {
    selector: '[data-tour="menu-button"]',
    title: 'Open the main menu',
    description:
      'Tap these three lines to customize your plan, enter your BMI, install the PWA, or replay this guide.',
    requiresView: 'hub',
    requiresDrawer: false,
    padding: 4,
    radius: 14,
  },
  {
    selector: '[data-tour="drawer-workout"]',
    title: 'Edit weekly workouts',
    description:
      'Change splits or add, edit, and remove exercise cards for every day from Monday to Sunday.',
    requiresView: 'hub',
    requiresDrawer: true,
    padding: 4,
    radius: 14,
  },
  {
    selector: '[data-tour="drawer-nutrition"]',
    title: 'Customize nutrition cards',
    description:
      'Add new check-off routines, meal slots, or tweak your daily hydration card here.',
    requiresView: 'hub',
    requiresDrawer: true,
    padding: 4,
    radius: 14,
  },
  {
    selector: '[data-tour="drawer-profile"]',
    title: 'BMI, goals & AI cache',
    description:
      'Enter your BMI (or calculate from weight & height), adjust your water goal, or manage cached offline AI.',
    requiresView: 'hub',
    requiresDrawer: true,
    padding: 4,
    radius: 14,
  },
  {
    selector: '[data-tour="drawer-feedback"]',
    title: 'Track feedback & replies',
    description:
      'You can also open Feedback & Bug Reports here and check My Reports to see status updates and replies from the team.',
    requiresView: 'hub',
    requiresDrawer: true,
    padding: 4,
    radius: 14,
  },
  {
    selector: '[data-tour="drawer-tutorial"]',
    title: 'Replay this tour anytime',
    description:
      'Come back here whenever you want to walk through every control in PulseTrack again.',
    requiresView: 'hub',
    requiresDrawer: true,
    padding: 4,
    radius: 14,
  },
];

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface WalkthroughModalProps {
  open: boolean;
  onClose: () => void;
  onComplete: () => void;
  onSetActiveView: (view: AppView) => void;
  onSetDrawerOpen: (open: boolean) => void;
}

export const WalkthroughModal: React.FC<WalkthroughModalProps> = ({
  open,
  onClose,
  onComplete,
  onSetActiveView,
  onSetDrawerOpen,
}) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [targetRect, setTargetRect] = useState<RectBox | null>(null);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });

  // Reset step on open
  useEffect(() => {
    if (open) {
      setStepIdx(0);
      setTargetRect(null);
    }
  }, [open]);

  const step = TOUR_STEPS[stepIdx];

  // Sync live app view / drawer state to the active tour step
  useEffect(() => {
    if (!open || !step) return;
    if (step.requiresView) onSetActiveView(step.requiresView);
    if (typeof step.requiresDrawer === 'boolean') onSetDrawerOpen(step.requiresDrawer);
  }, [open, step, onSetActiveView, onSetDrawerOpen]);

  const measure = useCallback(() => {
    if (!open || !step) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    setViewport({ w: vw, h: vh });

    const el = document.querySelector(step.selector) as HTMLElement | null;
    if (!el) {
      setTargetRect(null);
      return;
    }

    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) {
      setTargetRect(null);
      return;
    }

    const pad = step.padding ?? 6;
    const left = Math.max(4, r.left - pad);
    const top = Math.max(4, r.top - pad);
    const right = Math.min(vw - 4, r.right + pad);
    const bottom = Math.min(vh - 4, r.bottom + pad);
    setTargetRect({
      top,
      left,
      width: Math.max(0, right - left),
      height: Math.max(0, bottom - top),
    });
  }, [open, step]);

  // Scroll element into view and re-measure through slide/scroll animations
  useLayoutEffect(() => {
    if (!open || !step) return;

    const scrollTarget = () => {
      const el = document.querySelector(step.selector) as HTMLElement | null;
      if (el) {
        const r = el.getBoundingClientRect();
        const needsScroll = r.top < 64 || r.bottom > window.innerHeight - 64;
        if (needsScroll) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
      measure();
    };

    const t0 = window.setTimeout(scrollTarget, 40);
    const t1 = window.setTimeout(measure, 180);
    const t2 = window.setTimeout(measure, 360);
    const t3 = window.setTimeout(measure, 560);

    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);

    return () => {
      window.clearTimeout(t0);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, step, measure]);

  if (!open || !step) return null;

  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TOUR_STEPS.length - 1;
  const radius = step.radius ?? 16;

  const finish = () => {
    onSetDrawerOpen(false);
    onSetActiveView('hub');
    onComplete();
    onClose();
  };

  // Smart coach-mark card positioning above or below the spotlight cutout
  const cardWidth = Math.min(320, viewport.w - 24);
  const estimatedCardHeight = 196;
  const gap = 14;

  let cardTop = Math.round((viewport.h - estimatedCardHeight) / 2);
  let cardLeft = Math.round((viewport.w - cardWidth) / 2);
  let arrowSide: 'top' | 'bottom' | 'none' = 'none';
  let arrowOffsetX = cardWidth / 2;

  if (targetRect) {
    const spaceBelow = viewport.h - (targetRect.top + targetRect.height);
    const spaceAbove = targetRect.top;
    const placeBelow = spaceBelow >= estimatedCardHeight + gap || spaceBelow >= spaceAbove;

    if (placeBelow) {
      cardTop = Math.min(
        viewport.h - estimatedCardHeight - 12,
        targetRect.top + targetRect.height + gap,
      );
      arrowSide = 'top';
    } else {
      cardTop = Math.max(12, targetRect.top - estimatedCardHeight - gap);
      arrowSide = 'bottom';
    }

    const targetCenterX = targetRect.left + targetRect.width / 2;
    cardLeft = Math.max(
      12,
      Math.min(viewport.w - cardWidth - 12, targetCenterX - cardWidth / 2),
    );
    arrowOffsetX = Math.max(20, Math.min(cardWidth - 20, targetCenterX - cardLeft));
  }

  return (
    <div
      className="fixed inset-0 z-[70]"
      role="dialog"
      aria-modal="true"
      aria-label={`App tour step ${stepIdx + 1} of ${TOUR_STEPS.length}: ${step.title}`}
    >
      {/* Dimmed backdrop with real SVG rounded-rect cutout around the highlighted UI element */}
      <svg
        className="fixed inset-0 w-full h-full pointer-events-auto"
        onClick={(e) => e.stopPropagation()}
        aria-hidden="true"
      >
        <defs>
          <mask id="pulsetrack-tour-mask">
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {targetRect && (
              <rect
                x={targetRect.left}
                y={targetRect.top}
                width={targetRect.width}
                height={targetRect.height}
                rx={radius}
                ry={radius}
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="rgba(20, 24, 22, 0.72)"
          mask="url(#pulsetrack-tour-mask)"
        />
      </svg>

      {/* Crisp emerald focus ring hugging the spotlighted control */}
      {targetRect && (
        <div
          className="fixed pointer-events-none transition-all duration-300 ease-out"
          style={{
            top: targetRect.top,
            left: targetRect.left,
            width: targetRect.width,
            height: targetRect.height,
            borderRadius: radius,
            boxShadow: '0 0 0 2px #10B981, 0 0 0 6px rgba(16, 185, 129, 0.25)',
          }}
        />
      )}

      {/* Compact floating coach-mark tooltip with directional pointer */}
      <div
        className="fixed rounded-2xl bg-[#141816] text-white p-4 shadow-2xl border border-white/10 transition-all duration-300 ease-out"
        style={{
          top: cardTop,
          left: cardLeft,
          width: cardWidth,
        }}
      >
        {arrowSide === 'top' && (
          <div
            className="absolute -top-2 w-3.5 h-3.5 bg-[#141816] border-l border-t border-white/10 rotate-45"
            style={{ left: arrowOffsetX - 7 }}
            aria-hidden="true"
          />
        )}
        {arrowSide === 'bottom' && (
          <div
            className="absolute -bottom-2 w-3.5 h-3.5 bg-[#141816] border-r border-b border-white/10 rotate-45"
            style={{ left: arrowOffsetX - 7 }}
            aria-hidden="true"
          />
        )}

        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-mono text-[11px] font-semibold text-[#10B981] tabular-nums">
              STEP {stepIdx + 1} OF {TOUR_STEPS.length}
            </p>
            <h3 className="mt-0.5 font-display text-base font-bold text-white leading-snug">
              {step.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={finish}
            className="min-h-[32px] min-w-[32px] -mr-1 -mt-1 flex items-center justify-center rounded-lg text-[#B8C2BC] hover:bg-white/10 hover:text-white"
            aria-label="Close tour"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="mt-2 text-[13px] leading-relaxed text-[#D0D7D3]">
          {step.description}
        </p>

        {/* Progress dots + navigation */}
        <div className="mt-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={isFirst ? finish : () => setStepIdx((i) => Math.max(0, i - 1))}
            className="min-h-[38px] px-3 rounded-xl text-xs font-medium text-[#B8C2BC] hover:bg-white/10 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
          >
            {!isFirst && <ArrowLeft className="w-3.5 h-3.5" />}
            <span>{isFirst ? 'Skip tour' : 'Back'}</span>
          </button>

          <div className="flex items-center gap-1" aria-hidden="true">
            {TOUR_STEPS.map((_, idx) => (
              <span
                key={idx}
                className={`h-1 rounded-full transition-all ${
                  idx === stepIdx ? 'w-4 bg-[#10B981]' : 'w-1.5 bg-white/25'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={isLast ? finish : () => setStepIdx((i) => i + 1)}
            className="min-h-[38px] px-3.5 rounded-xl bg-[#10B981] text-xs font-bold text-[#141816] hover:bg-[#34D399] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            <span>{isLast ? 'Done' : 'Next'}</span>
            {!isLast && <ArrowRight className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
};
