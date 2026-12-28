/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  Activity,
  BarChart3,
  ChevronRight,
  Dumbbell,
  Menu,
  Utensils,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen.tsx';
import { DateStrip } from './components/DateStrip.tsx';
import { FitnessScoreView } from './components/FitnessScoreView.tsx';
import { HeroScreen } from './components/HeroScreen.tsx';
import { MealLogSheet } from './components/MealLogSheet.tsx';
import { NutritionView } from './components/NutritionView.tsx';
import { PlanEditorModal } from './components/PlanEditorModal.tsx';
import { OfflineIndicator } from './components/PWAInstallButton.tsx';
import { ProgressRing } from './components/ProgressRing.tsx';
import { SideDrawer, type AppView } from './components/SideDrawer.tsx';
import { WorkoutView } from './components/WorkoutView.tsx';
import { auth, authFetch, logOut } from './lib/firebase.ts';
import type {
  DailyStateResponse,
  FitnessScoreDTO,
  NutritionItemDTO,
  WorkoutItemDTO,
} from './shared/types.ts';

const WORKOUT_CARD_IMG = '/src/assets/images/card_workout_1798443853161.jpg';
const NUTRITION_CARD_IMG = '/src/assets/images/card_nutrition_1798443853186.jpg';

function getTodayIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function App() {
  const todayIso = useMemo(() => getTodayIsoLocal(), []);

  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [entryStage, setEntryStage] = useState<'hero' | 'auth'>('hero');

  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [activeView, setActiveView] = useState<AppView>('hub');

  const [daily, setDaily] = useState<DailyStateResponse | null>(null);
  const [loadingDaily, setLoadingDaily] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeMealItem, setActiveMealItem] = useState<NutritionItemDTO | null>(
    null,
  );
  const [editorState, setEditorState] = useState<{
    open: boolean;
    tab: 'workout' | 'nutrition' | 'profile';
    dayOfWeek?: number;
  }>({ open: false, tab: 'workout' });

  const [workoutImgFailed, setWorkoutImgFailed] = useState(false);
  const [nutritionImgFailed, setNutritionImgFailed] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const fetchDaily = useCallback(async (dateIso: string) => {
    setLoadingDaily(true);
    setBannerError(null);
    try {
      const res = await authFetch(`/api/daily?date=${encodeURIComponent(dateIso)}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not load your daily plan.');
      }
      setDaily(data as DailyStateResponse);
    } catch (err) {
      setBannerError(
        err instanceof Error
          ? err.message
          : 'Unable to sync right now. Check your connection.',
      );
    } finally {
      setLoadingDaily(false);
    }
  }, []);

  useEffect(() => {
    if (fbUser) {
      void fetchDaily(selectedDate);
    } else {
      setDaily(null);
    }
  }, [fbUser, selectedDate, fetchDaily]);

  const handleToggleWorkout = async (item: WorkoutItemDTO) => {
    if (!daily) return;
    const nextDone = !item.completed;

    // Optimistic update
    setDaily((prev) => {
      if (!prev || !prev.workoutDay) return prev;
      return {
        ...prev,
        workoutDay: {
          ...prev.workoutDay,
          items: prev.workoutDay.items.map((x) =>
            x.id === item.id ? { ...x, completed: nextDone } : x,
          ),
        },
      };
    });

    try {
      const res = await authFetch('/api/workout/toggle', {
        method: 'POST',
        body: JSON.stringify({
          date: daily.date,
          workoutItemId: item.id,
          completed: nextDone,
        }),
      });
      if (!res.ok) throw new Error('Failed to save exercise state.');
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Could not save exercise update.',
      );
      void fetchDaily(daily.date);
    }
  };

  const handleToggleRoutine = async (item: NutritionItemDTO) => {
    if (!daily) return;
    const nextDone = !item.completed;

    setDaily((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        nutritionItems: prev.nutritionItems.map((x) =>
          x.id === item.id ? { ...x, completed: nextDone, inputSource: 'check' } : x,
        ),
      };
    });

    try {
      const res = await authFetch('/api/nutrition/log', {
        method: 'POST',
        body: JSON.stringify({
          date: daily.date,
          templateId: item.id,
          completed: nextDone,
          inputSource: 'check',
        }),
      });
      if (!res.ok) throw new Error('Failed to save routine check.');
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Could not update routine card.',
      );
      void fetchDaily(daily.date);
    }
  };

  const handleUpdateWater = async (
    item: NutritionItemDTO,
    nextWaterMl: number,
    explicitCompleted?: boolean,
  ) => {
    if (!daily) return;
    const target = daily.user.waterTargetMl;
    const nextCompleted =
      explicitCompleted !== undefined
        ? explicitCompleted
        : nextWaterMl >= target;

    setDaily((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        nutritionItems: prev.nutritionItems.map((x) =>
          x.id === item.id
            ? { ...x, waterMl: nextWaterMl, completed: nextCompleted }
            : x,
        ),
      };
    });

    try {
      const res = await authFetch('/api/nutrition/log', {
        method: 'POST',
        body: JSON.stringify({
          date: daily.date,
          templateId: item.id,
          completed: nextCompleted,
          inputSource: 'check',
          waterMl: nextWaterMl,
        }),
      });
      if (!res.ok) throw new Error('Failed to update water intake.');
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Could not save water intake.',
      );
      void fetchDaily(daily.date);
    }
  };

  const handleMealSaved = (updated: {
    templateId: number;
    completed: boolean;
    inputSource: 'check' | 'text' | 'voice' | 'photo';
    logText: string | null;
    aiNote: string | null;
    updatedAt: string;
  }) => {
    setDaily((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        nutritionItems: prev.nutritionItems.map((x) =>
          x.id === updated.templateId
            ? {
                ...x,
                completed: updated.completed,
                inputSource: updated.inputSource,
                logText: updated.logText,
                aiNote: updated.aiNote,
                updatedAt: updated.updatedAt,
              }
            : x,
        ),
      };
    });
  };

  const handleScoreUpdated = (score: FitnessScoreDTO) => {
    setDaily((prev) => (prev ? { ...prev, score } : prev));
  };

  const handleSignOut = async () => {
    try {
      await logOut();
      setActiveView('hub');
      setEntryStage('hero');
    } catch (err) {
      console.error('Sign out failed:', err);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-dvh bg-[#F6F7F6] flex items-center justify-center">
        <div className="h-8 w-8 rounded-full border-2 border-[#059669]/25 border-t-[#059669] animate-spin" />
      </div>
    );
  }

  // Unauthenticated Flow: Hero -> Google Auth
  if (!fbUser) {
    return (
      <>
        {entryStage === 'hero' ? (
          <HeroScreen onEnter={() => setEntryStage('auth')} />
        ) : (
          <AuthScreen onBack={() => setEntryStage('hero')} />
        )}
        <OfflineIndicator />
      </>
    );
  }

  // Derived Hub Metrics
  const wItems = daily?.workoutDay?.items ?? [];
  const wDone = wItems.filter((i) => i.completed).length;
  const wPct = wItems.length > 0 ? Math.round((wDone / wItems.length) * 100) : 0;

  const nItems = daily?.nutritionItems ?? [];
  const nDone = nItems.filter((i) => i.completed).length;
  const nPct = nItems.length > 0 ? Math.round((nDone / nItems.length) * 100) : 0;

  const waterItem = nItems.find((i) => i.kind === 'water');
  const waterL = waterItem ? (waterItem.waterMl / 1000).toFixed(1) : '0.0';
  const targetL = daily ? (daily.user.waterTargetMl / 1000).toFixed(1) : '3.0';

  const firstName =
    daily?.user.displayName?.split(' ')[0] ||
    fbUser.displayName?.split(' ')[0] ||
    'there';

  return (
    <div className="min-h-dvh bg-[#F6F7F6] text-[#141816] flex flex-col">
      {/* Compact Sticky Top Bar (56px — well under 15% mobile height cap) */}
      <header className="sticky top-0 z-30 h-14 bg-white/90 backdrop-blur-md border-b border-[#E2E6E3]">
        <div className="mx-auto max-w-5xl h-full px-3 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#141816] hover:bg-[#EEF1EE] transition-colors"
              aria-label="Open menu and plan editor"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setActiveView('hub')}
              className="flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Activity className="w-4 h-4 text-[#059669]" />
              <span className="font-display text-base font-bold tracking-tight text-[#141816]">
                PulseTrack
              </span>
            </button>
          </div>

          <span className="font-mono text-xs font-medium text-[#525B56] tabular-nums whitespace-nowrap shrink-0">
            {selectedDate}
          </span>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 sm:px-6 pt-4 pb-10 space-y-5">
        <DateStrip
          selectedDate={selectedDate}
          todayDate={todayIso}
          onSelectDate={setSelectedDate}
        />

        {bannerError && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {bannerError}
          </div>
        )}

        {loadingDaily && !daily ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-44 rounded-3xl bg-white border border-[#E2E6E3] animate-pulse"
              />
            ))}
          </div>
        ) : activeView === 'hub' ? (
          <div className="space-y-6 animate-fade-in">
            <div className="px-1">
              <p className="text-xs font-medium text-[#059669]">
                {selectedDate === todayIso ? 'Today’s Dashboard' : 'Daily Snapshot'}
              </p>
              <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#141816]">
                Ready for your check-in, {firstName}
              </h1>
            </div>

            {/* Primary Two Core Cards: Workout + Nutrition */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Workout Card */}
              <button
                type="button"
                onClick={() => setActiveView('workout')}
                className="group rounded-3xl bg-white border border-[#E2E6E3] overflow-hidden text-left hover:border-[#141816]/30 transition-all active:scale-[0.985] flex flex-col"
              >
                <div className="relative h-36 w-full overflow-hidden bg-[#EEF1EE]">
                  {!workoutImgFailed ? (
                    <img
                      src={WORKOUT_CARD_IMG}
                      alt="Minimalist dumbbells and weight plates on pale stone floor"
                      referrerPolicy="no-referrer"
                      onError={() => setWorkoutImgFailed(true)}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="h-full w-full flex items-center justify-center bg-[#EEF1EE]">
                      <Dumbbell className="w-10 h-10 text-[#059669]" />
                    </div>
                  )}
                </div>

                <div className="p-5 flex items-center justify-between gap-4 flex-1">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#059669]">
                      Workout · {daily?.workoutDay?.title ?? 'Today'}
                    </p>
                    <h2 className="mt-1 font-display text-xl font-bold text-[#141816] flex items-center gap-1.5">
                      <span>Track Workout</span>
                      <ChevronRight className="w-4 h-4 text-[#88928C] transition-transform group-hover:translate-x-0.5" />
                    </h2>
                    <p className="mt-1 font-mono text-xs text-[#525B56] tabular-nums">
                      {wDone}/{wItems.length} exercises done
                    </p>
                  </div>
                  <ProgressRing value={wPct} size={58} strokeWidth={5} />
                </div>
              </button>

              {/* Nutrition Card */}
              <button
                type="button"
                onClick={() => setActiveView('nutrition')}
                className="group rounded-3xl bg-white border border-[#E2E6E3] overflow-hidden text-left hover:border-[#141816]/30 transition-all active:scale-[0.985] flex flex-col"
              >
                <div className="relative h-36 w-full overflow-hidden bg-[#EEF1EE]">
                  {!nutritionImgFailed ? (
                    <img
                      src={NUTRITION_CARD_IMG}
                      alt="High-protein oatmeal bowl with kiwi, blueberries, and almonds"
                      referrerPolicy="no-referrer"
                      onError={() => setNutritionImgFailed(true)}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="h-full w-full flex items-center justify-center bg-[#EEF1EE]">
                      <Utensils className="w-10 h-10 text-[#059669]" />
                    </div>
                  )}
                </div>

                <div className="p-5 flex items-center justify-between gap-4 flex-1">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#059669]">
                      Nutrition · {waterL} / {targetL} L water
                    </p>
                    <h2 className="mt-1 font-display text-xl font-bold text-[#141816] flex items-center gap-1.5">
                      <span>Track Nutrition</span>
                      <ChevronRight className="w-4 h-4 text-[#88928C] transition-transform group-hover:translate-x-0.5" />
                    </h2>
                    <p className="mt-1 font-mono text-xs text-[#525B56] tabular-nums">
                      {nDone}/{nItems.length} check-ins done
                    </p>
                  </div>
                  <ProgressRing value={nPct} size={58} strokeWidth={5} />
                </div>
              </button>
            </div>

            {/* Third Core Card: Check My Fitness Score */}
            <button
              type="button"
              onClick={() => setActiveView('score')}
              className="group w-full rounded-3xl bg-[#141816] text-white p-6 flex items-center justify-between gap-5 text-left hover:bg-[#1E2421] transition-all active:scale-[0.99]"
            >
              <div className="min-w-0 space-y-1.5">
                <p className="flex items-center gap-1.5 text-xs font-medium text-[#10B981]">
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>Daily Evaluation</span>
                </p>
                <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2">
                  <span>Check My Fitness Score</span>
                  <ChevronRight className="w-5 h-5 text-[#10B981] transition-transform group-hover:translate-x-0.5" />
                </h2>
                <p className="text-sm text-[#B8C2BC] line-clamp-2">
                  {daily?.score
                    ? daily.score.verdict
                    : 'Evaluate today’s workout, meals, and hydration into a score out of 10.'}
                </p>
              </div>

              <ProgressRing
                value={daily?.score ? daily.score.score * 10 : 0}
                size={72}
                strokeWidth={6}
                label={daily?.score ? daily.score.score.toFixed(1) : '—'}
                trackColor="rgba(255,255,255,0.14)"
                progressColor="#10B981"
                textClassName="font-mono text-lg font-bold text-white"
              />
            </button>
          </div>
        ) : activeView === 'workout' ? (
          <WorkoutView
            date={selectedDate}
            workoutDay={daily?.workoutDay ?? null}
            onBack={() => setActiveView('hub')}
            onToggleItem={handleToggleWorkout}
            onEditPlan={() =>
              setEditorState({
                open: true,
                tab: 'workout',
                dayOfWeek: daily?.dayOfWeek ?? 1,
              })
            }
          />
        ) : activeView === 'nutrition' ? (
          <NutritionView
            date={selectedDate}
            items={daily?.nutritionItems ?? []}
            waterTargetMl={daily?.user.waterTargetMl ?? 3000}
            onBack={() => setActiveView('hub')}
            onToggleRoutine={handleToggleRoutine}
            onOpenMealSheet={setActiveMealItem}
            onUpdateWater={handleUpdateWater}
            onEditCards={() =>
              setEditorState({ open: true, tab: 'nutrition' })
            }
          />
        ) : (
          <FitnessScoreView
            date={selectedDate}
            currentScore={daily?.score ?? null}
            onBack={() => setActiveView('hub')}
            onScoreUpdated={handleScoreUpdated}
          />
        )}
      </main>

      {/* Left-Side Dashboard Drawer */}
      <SideDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        user={daily?.user ?? null}
        activeView={activeView}
        onNavigate={setActiveView}
        onOpenPlanEditor={(tab) =>
          setEditorState({
            open: true,
            tab,
            dayOfWeek: daily?.dayOfWeek ?? 1,
          })
        }
        onSignOut={handleSignOut}
      />

      {/* Meal Logging Bottom Sheet (Photo / Voice / Text) */}
      <MealLogSheet
        item={activeMealItem}
        date={selectedDate}
        onClose={() => setActiveMealItem(null)}
        onSaved={handleMealSaved}
      />

      {/* Profile & Plan Editor Modal */}
      <PlanEditorModal
        open={editorState.open}
        initialTab={editorState.tab}
        initialDayOfWeek={editorState.dayOfWeek}
        onClose={() => setEditorState((prev) => ({ ...prev, open: false }))}
        onChanged={() => void fetchDaily(selectedDate)}
      />

      <OfflineIndicator />
    </div>
  );
}
