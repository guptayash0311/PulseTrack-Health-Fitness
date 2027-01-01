import React, { useState } from 'react';
import { Activity, ArrowRight } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface HeroScreenProps {
  onEnter: () => void;
}

const HERO_IMG = '/src/assets/images/hero_fitness_1798443851815.jpg';

export const HeroScreen: React.FC<HeroScreenProps> = ({ onEnter }) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="relative min-h-dvh w-full bg-[#141816] text-white overflow-hidden flex flex-col lg:grid lg:grid-cols-12">
      {/* Photographic Hero Surface */}
      <div className="absolute inset-0 lg:relative lg:col-span-7 lg:min-h-dvh">
        {!imgFailed ? (
          <img
            src={HERO_IMG}
            alt="Minimalist daylight strength studio with charcoal barbell rack"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover object-center"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-[#141816] via-[#1E2622] to-[#064E3B] flex items-center justify-center">
            <Activity className="w-20 h-20 text-[#10B981]/50" />
          </div>
        )}
        {/* Measured contrast scrim for crisp mobile legibility */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#141816] via-[#141816]/65 to-[#141816]/25 lg:bg-gradient-to-r lg:from-transparent lg:via-transparent lg:to-[#141816]/40" />
      </div>

      {/* Editorial Copy & Primary CTA */}
      <div className="relative z-10 flex flex-col justify-between min-h-dvh p-6 sm:p-10 lg:col-span-5 lg:bg-[#141816] lg:justify-center lg:px-14">
        {/* Top Wordmark */}
        <header className="flex items-center justify-between gap-4 lg:mb-16 animate-fade-in">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#10B981]/15 text-[#10B981]">
              <Activity className="w-5 h-5" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-white">
              PulseTrack
            </span>
          </div>
          <span className="text-[11px] font-medium text-[#9AA59F] whitespace-nowrap">
            By Yash Gupta
          </span>
        </header>

        {/* Bottom-weighted Thumb-Zone Content on Mobile */}
        <div className="mt-auto lg:mt-0 max-w-md space-y-6 animate-fade-slide-up">
          <p className="text-xs font-medium tracking-wider text-[#10B981]">
            Workout · Nutrition · Daily Score
          </p>

          <h1 className="font-display text-[clamp(2.25rem,5vw,3.5rem)] font-bold leading-[1.06] tracking-tight text-white">
            Train with intent. Fuel with clarity.
          </h1>

          <p className="text-[15px] leading-relaxed text-[#D1D8D4]">
            Check off today&apos;s strength and cardio plan, log meals by photo,
            voice note, or text, and earn an AI fitness score out of 10 every
            evening.
          </p>

          <div className="pt-2 space-y-3">
            <button
              type="button"
              onClick={onEnter}
              className="group w-full min-h-[54px] rounded-2xl bg-[#10B981] px-6 text-[15px] font-bold text-[#141816] flex items-center justify-center gap-2 hover:bg-[#34D399] transition-all active:scale-[0.98] whitespace-nowrap"
            >
              <span>Enter PulseTrack</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </button>

            <PWAInstallButton variant="hero" />

            <div className="pt-1 flex items-center justify-center lg:justify-start gap-2 text-xs text-[#9AA59F]">
              <span>Weekly Split</span>
              <span aria-hidden="true">·</span>
              <span>Voice &amp; Photo Logs</span>
              <span aria-hidden="true">·</span>
              <span>Offline PWA</span>
            </div>

            <p className="pt-2 text-center lg:text-left text-[11px] text-[#7D8983]">
              © {new Date().getFullYear()} PulseTrack · Made by{' '}
              <span className="font-semibold text-[#C8D1CC]">Yash Gupta</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
