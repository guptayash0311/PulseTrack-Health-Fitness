/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  Activity,
  BarChart3,
  ChevronRight,
  Dumbbell,
  Menu,
  MessageSquarePlus,
  Utensils,
} from 'lucide-react';
import { AdminDashboardModal } from './components/AdminDashboardModal.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { DateStrip } from './components/DateStrip.tsx';
import { FeedbackModal } from './components/FeedbackModal.tsx';
import { FitnessScoreView } from './components/FitnessScoreView.tsx';
import { HeroScreen } from './components/HeroScreen.tsx';
import { LocalAILoader } from './components/LocalAILoader.tsx';
import { MealLogSheet } from './components/MealLogSheet.tsx';
import { NutritionView } from './components/NutritionView.tsx';
import { PlanEditorModal } from './components/PlanEditorModal.tsx';
import { OfflineIndicator } from './components/PWAInstallButton.tsx';
import { ProgressRing } from './components/ProgressRing.tsx';
import { QuestionnaireModal } from './components/QuestionnaireModal.tsx';
import { SideDrawer, type AppView, type EditorTab } from './components/SideDrawer.tsx';
import { WalkthroughModal } from './components/WalkthroughModal.tsx';
import { WorkoutView } from './components/WorkoutView.tsx';
import { auth, authFetch, logOut } from './lib/firebase.ts';
import {
  getLocalAIState,
  hasLocalAICacheFlag,
  preloadLocalAI,
  subscribeLocalAI,
  verifyBrowserCachePresent,
  type LocalAIState,
} from './lib/localAiClient.ts';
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
    tab: EditorTab;
    dayOfWeek?: number;
  }>({ open: false, tab: 'workout' });

  // Local AI, Personalization Questionnaire, Walkthrough, Feedback & Admin states
  const [aiState, setAiState] = useState<LocalAIState>(() => getLocalAIState());
  const [aiLoaderOpen, setAiLoaderOpen] = useState(false);
  const [questionnaireOpen, setQuestionnaireOpen] = useState(false);
  const [walkthroughOpen, setWalkthroughOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const postLoginCheckedRef = useRef<string | null>(null);

  const [workoutImgFailed, setWorkoutImgFailed] = useState(false);
  const [nutritionImgFailed, setNutritionImgFailed] = useState(false);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (!user) postLoginCheckedRef.current = null;
    });
    const unsubAI = subscribeLocalAI(setAiState);
    return () => {
      unsubAuth();
      unsubAI();
    };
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

  // Trigger post-login Local AI loader -> Questionnaire -> live spotlight Walkthrough for new users
  useEffect(() => {
    if (!daily?.user || postLoginCheckedRef.current === daily.user.uid) return;
    postLoginCheckedRef.current = daily.user.uid;
    const needsQuestionnaire = !daily.user.questionnaireCompleted;
    const needsWalkthrough = !daily.user.onboardingCompleted;

    void (async () => {
      const cached = hasLocalAICacheFlag() || (await verifyBrowserCachePresent());
      if (cached) {
        // Silently warm cached browser weights in background with zero modal flash
        void preloadLocalAI();
        if (needsQuestionnaire) {
          setQuestionnaireOpen(true);
        } else if (needsWalkthrough) {
          setWalkthroughOpen(true);
        }
      } else if (needsQuestionnaire || needsWalkthrough) {
        // New user: Local AI setup first -> Questionnaire -> Walkthrough
        setAiLoaderOpen(true);
      } else if (!aiState.voiceReady && !aiState.visionReady) {
        // Existing user who hasn't downloaded local AI yet
        setAiLoaderOpen(true);
      }
    })();
  }, [daily?.user, aiState.voiceReady, aiState.visionReady]);

  const handleCloseAILoader = () => {
    setAiLoaderOpen(false);
    if (!daily?.user) return;
    if (!daily.user.questionnaireCompleted) {
      setQuestionnaireOpen(true);
    } else if (!daily.user.onboardingCompleted) {
      setWalkthroughOpen(true);
    }
  };

  const handleQuestionnaireApplied = async () => {
    setQuestionnaireOpen(false);
    await fetchDaily(selectedDate);
    if (daily?.user && !daily.user.onboardingCompleted) {
      setWalkthroughOpen(true);
    }
  };

  const handleQuestionnaireClose = () => {
    setQuestionnaireOpen(false);
    if (daily?.user && !daily.user.onboardingCompleted) {
      setWalkthroughOpen(true);
    }
  };

  const handleCompleteWalkthrough = async () => {
    if (!daily?.user || daily.user.onboardingCompleted) return;
    setDaily((prev) =>
      prev ? { ...prev, user: { ...prev.user, onboardingCompleted: true } } : prev,
    );
    try {
      await authFetch('/api/profile/onboarding-complete', { method: 'POST' });
    } catch (err) {
      console.error('Could not save walkthrough completion:', err);
    }
  };

  const handleToggleWorkout = async (item: WorkoutItemDTO) => {
    if (!daily) return;
    const nextDone = !item.completed;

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
      setAiLoaderOpen(false);
      setQuestionnaireOpen(false);
      setWalkthroughOpen(false);
      setFeedbackOpen(false);
      setAdminOpen(false);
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
      <header className="sticky top-0 z-30 h-14 bg-white/90 backdrop-blur-md border-b border-[#E2E6E3]">
        <div className="mx-auto max-w-5xl h-full px-3 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-tour="menu-button"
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

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="font-mono text-xs font-medium text-[#525B56] tabular-nums whitespace-nowrap">
              {selectedDate}
            </span>
            <button
              type="button"
              data-tour="feedback-button"
              onClick={() => setFeedbackOpen(true)}
              className="min-h-[40px] min-w-[40px] -mr-1 flex items-center justify-center rounded-xl text-[#525B56] hover:bg-[#EEF1EE] hover:text-[#059669] transition-colors"
              aria-label="Send feedback or report a bug"
              title="Feedback & Bug Reports"
            >
              <MessageSquarePlus className="w-[18px] h-[18px]" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 sm:px-6 pt-4 pb-10 space-y-5">
        <div data-tour="date-strip">
          <DateStrip
            selectedDate={selectedDate}
            todayDate={todayIso}
            onSelectDate={setSelectedDate}
          />
        </div>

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
                {daily?.user.bmi ? ` · BMI ${daily.user.bmi.toFixed(1)}` : ''}
              </p>
              <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#141816]">
                Ready for your check-in, {firstName}
              </h1>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <button
                type="button"
                data-tour="card-workout"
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

              <button
                type="button"
                data-tour="card-nutrition"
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

            <button
              type="button"
              data-tour="card-score"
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
            dayOfWeek={daily?.dayOfWeek ?? 1}
            user={daily?.user ?? null}
            workoutDay={daily?.workoutDay ?? null}
            nutritionItems={daily?.nutritionItems ?? []}
            currentScore={daily?.score ?? null}
            aiState={aiState}
            onOpenAILoader={() => setAiLoaderOpen(true)}
            onBack={() => setActiveView('hub')}
            onScoreUpdated={handleScoreUpdated}
          />
        )}
      </main>

      <SideDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        user={daily?.user ?? null}
        activeView={activeView}
        aiState={aiState}
        onNavigate={setActiveView}
        onOpenPlanEditor={(tab) =>
          setEditorState({
            open: true,
            tab,
            dayOfWeek: daily?.dayOfWeek ?? 1,
          })
        }
        onOpenAILoader={() => setAiLoaderOpen(true)}
        onOpenFeedback={() => setFeedbackOpen(true)}
        onOpenQuestionnaire={() => setQuestionnaireOpen(true)}
        onOpenAdminDashboard={() => setAdminOpen(true)}
        onSignOut={handleSignOut}
      />

      <MealLogSheet
        item={activeMealItem}
        date={selectedDate}
        onClose={() => setActiveMealItem(null)}
        onOpenAILoader={() => {
          setActiveMealItem(null);
          setAiLoaderOpen(true);
        }}
        onSaved={handleMealSaved}
      />

      <PlanEditorModal
        open={editorState.open}
        initialTab={editorState.tab}
        initialDayOfWeek={editorState.dayOfWeek}
        aiState={aiState}
        onClose={() => setEditorState((prev) => ({ ...prev, open: false }))}
        onChanged={() => void fetchDaily(selectedDate)}
        onOpenWalkthrough={() => setWalkthroughOpen(true)}
        onOpenAILoader={() => setAiLoaderOpen(true)}
        onOpenQuestionnaire={() => setQuestionnaireOpen(true)}
        onOpenAdminDashboard={() => setAdminOpen(true)}
      />

      <LocalAILoader
        open={aiLoaderOpen}
        aiState={aiState}
        onStartDownload={() => void preloadLocalAI()}
        onContinue={handleCloseAILoader}
      />

      <QuestionnaireModal
        open={questionnaireOpen}
        user={daily?.user ?? null}
        aiState={aiState}
        onClose={handleQuestionnaireClose}
        onOpenAILoader={() => setAiLoaderOpen(true)}
        onApplied={() => void handleQuestionnaireApplied()}
      />

      <WalkthroughModal
        open={walkthroughOpen}
        onClose={() => setWalkthroughOpen(false)}
        onComplete={() => void handleCompleteWalkthrough()}
        onSetActiveView={setActiveView}
        onSetDrawerOpen={setDrawerOpen}
      />

      <FeedbackModal
        open={feedbackOpen}
        pageContext={activeView}
        onClose={() => setFeedbackOpen(false)}
      />

      <AdminDashboardModal
        open={adminOpen}
        onClose={() => setAdminOpen(false)}
      />

      <OfflineIndicator />
    </div>
  );
}
