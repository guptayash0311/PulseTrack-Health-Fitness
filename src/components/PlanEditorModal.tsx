import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Cpu,
  Dumbbell,
  MessageSquarePlus,
  Pencil,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  clearLocalAICache,
  type LocalAIState,
} from '../lib/localAiClient.ts';
import {
  computeBmi,
  getBmiCategory,
  suggestWaterMl,
} from '../lib/nutritionEstimator.ts';
import type {
  GenderOption,
  NutritionItemDTO,
  UserProfile,
  WorkoutDayDTO,
  WorkoutItemDTO,
} from '../shared/types.ts';
import type { EditorTab } from './SideDrawer.tsx';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface PlanEditorModalProps {
  open: boolean;
  initialTab: EditorTab;
  initialDayOfWeek?: number;
  aiState: LocalAIState;
  onClose: () => void;
  onChanged: () => void;
  onOpenWalkthrough: () => void;
  onOpenAILoader: () => void;
  onOpenQuestionnaire: () => void;
  onOpenAdminDashboard: () => void;
}

export const PlanEditorModal: React.FC<PlanEditorModalProps> = ({
  open,
  initialTab,
  initialDayOfWeek,
  aiState,
  onClose,
  onChanged,
  onOpenWalkthrough,
  onOpenAILoader,
  onOpenQuestionnaire,
  onOpenAdminDashboard,
}) => {
  const [tab, setTab] = useState<EditorTab>(initialTab);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [days, setDays] = useState<WorkoutDayDTO[]>([]);
  const [nutrition, setNutrition] = useState<NutritionItemDTO[]>([]);
  const [selectedDow, setSelectedDow] = useState<number>(initialDayOfWeek ?? 1);

  // Day edit fields
  const [dayTitle, setDayTitle] = useState('');
  const [daySubtitle, setDaySubtitle] = useState('');
  const [dayIsRest, setDayIsRest] = useState(false);

  // Add / edit workout item form
  const [editingItemId, setEditingItemId] = useState<number | null>(null);
  const [itemCategory, setItemCategory] = useState<'strength' | 'cardio'>('strength');
  const [itemName, setItemName] = useState('');
  const [itemTarget, setItemTarget] = useState('');

  // Add / edit nutrition card form
  const [editingNutId, setEditingNutId] = useState<number | null>(null);
  const [nutKind, setNutKind] = useState<'routine' | 'meal' | 'water'>('routine');
  const [nutTitle, setNutTitle] = useState('');
  const [nutSubtitle, setNutSubtitle] = useState('');

  // Profile & BMI form
  const [displayName, setDisplayName] = useState('');
  const [gender, setGender] = useState<GenderOption>('male');
  const [waterGoalL, setWaterGoalL] = useState('3.0');
  const [bmiMode, setBmiMode] = useState<'calc' | 'manual'>('calc');
  const [weightKg, setWeightKg] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [manualBmi, setManualBmi] = useState('');

  const fetchPlans = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/plans');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load plans.');
      const u = data.user as UserProfile;
      setProfile(u);
      setDisplayName(u.displayName ?? '');
      setGender(u.gender ?? 'male');
      setWaterGoalL((u.waterTargetMl / 1000).toFixed(1));
      setWeightKg(u.weightKg ? String(u.weightKg) : '');
      setHeightCm(u.heightCm ? String(u.heightCm) : '');
      setManualBmi(u.bmi ? u.bmi.toFixed(1) : '');
      setBmiMode(u.bmiIsManual ? 'manual' : 'calc');
      setDays(data.workoutDays ?? []);
      setNutrition(data.nutritionTemplates ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load plans.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      if (initialDayOfWeek !== undefined) setSelectedDow(initialDayOfWeek);
      setNotice(null);
      setError(null);
      void fetchPlans();
    }
  }, [open, initialTab, initialDayOfWeek]);

  const activeDay = days.find((d) => d.dayOfWeek === selectedDow) ?? days[0];

  useEffect(() => {
    if (activeDay) {
      setDayTitle(activeDay.title);
      setDaySubtitle(activeDay.subtitle ?? '');
      setDayIsRest(activeDay.isRestDay);
    }
  }, [activeDay?.id, activeDay?.title, activeDay?.subtitle, activeDay?.isRestDay]);

  if (!open) return null;

  const showSuccess = (msg: string, ms = 3200) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), ms);
  };

  const parsedWeight = parseFloat(weightKg);
  const parsedHeight = parseFloat(heightCm);
  const calculatedBmi =
    Number.isFinite(parsedWeight) &&
    parsedWeight >= 20 &&
    Number.isFinite(parsedHeight) &&
    parsedHeight >= 80
      ? computeBmi(parsedWeight, parsedHeight)
      : null;

  const activePreviewBmi =
    bmiMode === 'calc'
      ? calculatedBmi
      : Number.isFinite(parseFloat(manualBmi))
        ? Math.round(parseFloat(manualBmi) * 10) / 10
        : null;

  const suggestedWater =
    Number.isFinite(parsedWeight) && parsedWeight >= 20
      ? suggestWaterMl(parsedWeight)
      : null;

  const handleSaveDayMeta = async () => {
    if (!activeDay || !dayTitle.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch(`/api/plans/workout-day/${activeDay.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: dayTitle.trim(),
          subtitle: daySubtitle.trim() || null,
          isRestDay: dayIsRest,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save day details.');
      await fetchPlans();
      onChanged();
      showSuccess('Day split updated');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save day.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitWorkoutItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDay || !itemName.trim() || !itemTarget.trim()) {
      setError('Enter both exercise name and target.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (editingItemId) {
        const res = await authFetch(`/api/plans/workout-item/${editingItemId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            category: itemCategory,
            name: itemName.trim(),
            target: itemTarget.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to update exercise.');
        showSuccess('Exercise updated');
      } else {
        const res = await authFetch('/api/plans/workout-item', {
          method: 'POST',
          body: JSON.stringify({
            workoutDayId: activeDay.id,
            category: itemCategory,
            name: itemName.trim(),
            target: itemTarget.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to add exercise.');
        showSuccess('Exercise added');
      }
      setEditingItemId(null);
      setItemName('');
      setItemTarget('');
      await fetchPlans();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save exercise.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteWorkoutItem = async (id: number) => {
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch(`/api/plans/workout-item/${id}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed to delete exercise.');
      await fetchPlans();
      onChanged();
      showSuccess('Exercise removed');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const startEditWorkoutItem = (item: WorkoutItemDTO) => {
    setEditingItemId(item.id);
    setItemCategory(item.category);
    setItemName(item.name);
    setItemTarget(item.target);
  };

  const handleSubmitNutrition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nutTitle.trim()) {
      setError('Enter a card title.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (editingNutId) {
        const res = await authFetch(`/api/plans/nutrition-template/${editingNutId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            kind: nutKind,
            title: nutTitle.trim(),
            subtitle: nutSubtitle.trim() || null,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to update card.');
        showSuccess('Nutrition card updated');
      } else {
        const res = await authFetch('/api/plans/nutrition-template', {
          method: 'POST',
          body: JSON.stringify({
            kind: nutKind,
            title: nutTitle.trim(),
            subtitle: nutSubtitle.trim() || null,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to add card.');
        showSuccess('Nutrition card added');
      }
      setEditingNutId(null);
      setNutTitle('');
      setNutSubtitle('');
      await fetchPlans();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save card.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteNutrition = async (id: number) => {
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch(`/api/plans/nutrition-template/${id}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed to delete nutrition card.');
      await fetchPlans();
      onChanged();
      showSuccess('Card removed');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const liters = parseFloat(waterGoalL);
    if (!Number.isFinite(liters) || liters < 0.5 || liters > 10) {
      setError('Enter a water target between 0.5 L and 10.0 L.');
      return;
    }

    let nextWeight: number | null = null;
    let nextHeight: number | null = null;
    let nextBmi: number | null = null;
    const isManual = bmiMode === 'manual';

    if (isManual) {
      const mVal = parseFloat(manualBmi);
      if (manualBmi.trim() && (!Number.isFinite(mVal) || mVal < 10 || mVal > 70)) {
        setError('Enter a valid BMI between 10 and 70.');
        return;
      }
      nextBmi = manualBmi.trim() ? Math.round(mVal * 10) / 10 : null;
      if (Number.isFinite(parsedWeight) && parsedWeight >= 20 && parsedWeight <= 400) {
        nextWeight = parsedWeight;
      }
      if (Number.isFinite(parsedHeight) && parsedHeight >= 80 && parsedHeight <= 260) {
        nextHeight = parsedHeight;
      }
    } else {
      if (weightKg.trim()) {
        if (!Number.isFinite(parsedWeight) || parsedWeight < 20 || parsedWeight > 400) {
          setError('Enter a weight between 20 kg and 400 kg.');
          return;
        }
        nextWeight = parsedWeight;
      }
      if (heightCm.trim()) {
        if (!Number.isFinite(parsedHeight) || parsedHeight < 80 || parsedHeight > 260) {
          setError('Enter a height between 80 cm and 260 cm.');
          return;
        }
        nextHeight = parsedHeight;
      }
      if (nextWeight && nextHeight) {
        nextBmi = computeBmi(nextWeight, nextHeight);
      }
    }

    setBusy(true);
    setError(null);
    try {
      const res = await authFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: displayName.trim() || undefined,
          gender,
          waterTargetMl: Math.round(liters * 1000),
          weightKg: nextWeight,
          heightCm: nextHeight,
          bmi: nextBmi,
          bmiIsManual: isManual,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update profile.');
      setProfile(data.user);
      setGender(data.user.gender ?? 'male');
      setManualBmi(data.user.bmi ? data.user.bmi.toFixed(1) : '');
      onChanged();
      showSuccess('Profile & BMI saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleClearCache = async () => {
    setBusy(true);
    await clearLocalAICache();
    setBusy(false);
    showSuccess('Local AI cache cleared');
  };

  const visibleTabs: Array<{ id: EditorTab; label: string }> = [
    { id: 'workout', label: 'Workout' },
    { id: 'nutrition', label: 'Nutrition' },
    { id: 'profile', label: 'Profile' },
    { id: 'tutorial', label: 'Tutorial' },
  ];

  const aiReady = aiState.voiceReady && aiState.visionReady;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl h-[92dvh] sm:h-[85vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#F6F7F6] overflow-hidden shadow-2xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-white border-b border-[#E2E6E3] px-5 pt-5 pb-4 shrink-0">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[#141816]">
                Profile &amp; Plan Editor
              </h2>
              <p className="text-xs text-[#525B56] mt-0.5">
                Customize workouts, nutrition cards, BMI goals, and app guide
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#525B56] hover:bg-[#EEF1EE]"
              aria-label="Close editor"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="mt-4 flex items-center gap-1 p-1 rounded-2xl bg-[#EEF1EE] overflow-x-auto no-scrollbar">
            {visibleTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setError(null);
                }}
                className={`flex-1 min-w-[68px] min-h-[40px] px-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  tab === t.id
                    ? 'bg-white text-[#141816] shadow-xs'
                    : 'text-[#525B56] hover:text-[#141816]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {notice && (
            <div className="rounded-xl bg-[#ECFDF5] border border-[#059669]/25 px-4 py-2.5 text-sm font-medium text-[#059669]">
              {notice}
            </div>
          )}
          {error && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-sm text-[#525B56]">
              Loading your profile...
            </div>
          ) : tab === 'workout' ? (
            <>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {days.map((d) => {
                  const active = d.dayOfWeek === selectedDow;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        setSelectedDow(d.dayOfWeek);
                        setEditingItemId(null);
                        setItemName('');
                        setItemTarget('');
                      }}
                      className={`min-h-[44px] min-w-[52px] flex-1 rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#141816] text-white'
                          : 'bg-white border border-[#E2E6E3] text-[#525B56] hover:text-[#141816]'
                      }`}
                    >
                      {DAY_NAMES[d.dayOfWeek]}
                    </button>
                  );
                })}
              </div>

              {activeDay && (
                <>
                  <div className="rounded-2xl bg-white border border-[#E2E6E3] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-[#141816]">
                        {DAY_NAMES[activeDay.dayOfWeek]} Split Focus
                      </h3>
                      <label className="flex items-center gap-2 text-xs font-medium text-[#525B56] cursor-pointer min-h-[36px]">
                        <input
                          type="checkbox"
                          checked={dayIsRest}
                          onChange={(e) => setDayIsRest(e.target.checked)}
                          className="h-4 w-4 accent-[#059669] rounded"
                        />
                        Rest / Recovery Day
                      </label>
                    </div>
                    <input
                      type="text"
                      value={dayTitle}
                      onChange={(e) => setDayTitle(e.target.value)}
                      placeholder="Split title (e.g. Chest & Triceps)"
                      className="w-full min-h-[44px] rounded-xl border border-[#E2E6E3] px-3.5 text-sm text-[#141816] focus:border-[#059669] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={daySubtitle}
                      onChange={(e) => setDaySubtitle(e.target.value)}
                      placeholder="Short note (optional)"
                      className="w-full min-h-[44px] rounded-xl border border-[#E2E6E3] px-3.5 text-sm text-[#141816] focus:border-[#059669] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleSaveDayMeta}
                      className="min-h-[42px] px-4 rounded-xl bg-[#141816] text-xs font-semibold text-white hover:bg-[#262C29] disabled:opacity-60"
                    >
                      Save Day Title
                    </button>
                  </div>

                  <form
                    onSubmit={handleSubmitWorkoutItem}
                    className="rounded-2xl bg-white border border-[#E2E6E3] p-4 space-y-3"
                  >
                    <h3 className="text-sm font-bold text-[#141816]">
                      {editingItemId ? 'Edit Exercise Card' : 'Add Exercise Card'}
                    </h3>
                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#EEF1EE]">
                      {(['strength', 'cardio'] as const).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setItemCategory(cat)}
                          className={`min-h-[38px] rounded-lg text-xs font-semibold capitalize transition-colors ${
                            itemCategory === cat
                              ? 'bg-white text-[#141816] shadow-xs'
                              : 'text-[#525B56]'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={itemName}
                      onChange={(e) => setItemName(e.target.value)}
                      placeholder="Exercise name (e.g. Incline Dumbbell Press)"
                      className="w-full min-h-[44px] rounded-xl border border-[#E2E6E3] px-3.5 text-sm text-[#141816] focus:border-[#059669] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={itemTarget}
                      onChange={(e) => setItemTarget(e.target.value)}
                      placeholder="Target (e.g. 4 × 10 reps or 20 min)"
                      className="w-full min-h-[44px] rounded-xl border border-[#E2E6E3] px-3.5 text-sm text-[#141816] focus:border-[#059669] focus:outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[#059669] text-xs font-semibold text-white hover:bg-[#047857] disabled:opacity-60"
                      >
                        <Plus className="w-4 h-4" />
                        <span>{editingItemId ? 'Update Card' : 'Add Card'}</span>
                      </button>
                      {editingItemId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingItemId(null);
                            setItemName('');
                            setItemTarget('');
                          }}
                          className="min-h-[42px] px-4 rounded-xl border border-[#E2E6E3] text-xs font-medium text-[#525B56]"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </form>

                  <div className="rounded-2xl bg-white border border-[#E2E6E3] divide-y divide-[#EEF1EE]">
                    {activeDay.items.length === 0 ? (
                      <p className="p-5 text-sm text-[#525B56] text-center">
                        No exercises scheduled for this day yet.
                      </p>
                    ) : (
                      activeDay.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-3 px-4 py-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#141816] truncate">
                              {item.name}
                            </p>
                            <p className="text-xs text-[#525B56] tabular-nums">
                              <span className="capitalize">{item.category}</span>
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              <span>{item.target}</span>
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditWorkoutItem(item)}
                              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#525B56] hover:bg-[#EEF1EE] hover:text-[#141816]"
                              aria-label={`Edit ${item.name}`}
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteWorkoutItem(item.id)}
                              disabled={busy}
                              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#525B56] hover:bg-red-50 hover:text-red-600"
                              aria-label={`Delete ${item.name}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </>
          ) : tab === 'nutrition' ? (
            <>
              <form
                onSubmit={handleSubmitNutrition}
                className="rounded-2xl bg-white border border-[#E2E6E3] p-4 space-y-3"
              >
                <h3 className="text-sm font-bold text-[#141816]">
                  {editingNutId ? 'Edit Nutrition Card' : 'Add Nutrition Card'}
                </h3>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#EEF1EE]">
                  {(['routine', 'meal', 'water'] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setNutKind(k)}
                      className={`min-h-[38px] rounded-lg text-xs font-semibold capitalize transition-colors ${
                        nutKind === k
                          ? 'bg-white text-[#141816] shadow-xs'
                          : 'text-[#525B56]'
                      }`}
                    >
                      {k === 'routine' ? 'Check-Off' : k === 'meal' ? 'Meal Log' : 'Water'}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={nutTitle}
                  onChange={(e) => setNutTitle(e.target.value)}
                  placeholder="Card title (e.g. Creatine, Evening Protein Shake)"
                  className="w-full min-h-[44px] rounded-xl border border-[#E2E6E3] px-3.5 text-sm text-[#141816] focus:border-[#059669] focus:outline-none"
                />
                <input
                  type="text"
                  value={nutSubtitle}
                  onChange={(e) => setNutSubtitle(e.target.value)}
                  placeholder="Short description (optional)"
                  className="w-full min-h-[44px] rounded-xl border border-[#E2E6E3] px-3.5 text-sm text-[#141816] focus:border-[#059669] focus:outline-none"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[#059669] text-xs font-semibold text-white hover:bg-[#047857] disabled:opacity-60"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{editingNutId ? 'Update Card' : 'Add Card'}</span>
                  </button>
                  {editingNutId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingNutId(null);
                        setNutTitle('');
                        setNutSubtitle('');
                      }}
                      className="min-h-[42px] px-4 rounded-xl border border-[#E2E6E3] text-xs font-medium text-[#525B56]"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>

              <div className="rounded-2xl bg-white border border-[#E2E6E3] divide-y divide-[#EEF1EE]">
                {nutrition.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#141816] truncate">
                        {tpl.title}
                      </p>
                      <p className="text-xs text-[#525B56] truncate">
                        <span className="capitalize">
                          {tpl.kind === 'routine'
                            ? 'Routine Check-Off'
                            : tpl.kind === 'meal'
                              ? 'Photo / Voice / Text Meal'
                              : 'Hydration Counter'}
                        </span>
                        {tpl.subtitle && (
                          <>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span>{tpl.subtitle}</span>
                          </>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNutId(tpl.id);
                          setNutKind(tpl.kind);
                          setNutTitle(tpl.title);
                          setNutSubtitle(tpl.subtitle ?? '');
                        }}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#525B56] hover:bg-[#EEF1EE] hover:text-[#141816]"
                        aria-label={`Edit ${tpl.title}`}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteNutrition(tpl.id)}
                        disabled={busy}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#525B56] hover:bg-red-50 hover:text-red-600"
                        aria-label={`Delete ${tpl.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : tab === 'profile' ? (
            <div className="space-y-4">
              <form
                onSubmit={handleSaveProfile}
                className="rounded-2xl bg-white border border-[#E2E6E3] p-5 space-y-4"
              >
                <div>
                  <p className="text-xs font-medium text-[#525B56]">Signed in as</p>
                  <p className="text-sm font-semibold text-[#141816] mt-0.5">
                    {profile?.email}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-name"
                    className="text-xs font-semibold text-[#141816]"
                  >
                    Display Name
                  </label>
                  <input
                    id="profile-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full min-h-[46px] rounded-xl border border-[#E2E6E3] px-3.5 text-sm text-[#141816] focus:border-[#059669] focus:outline-none"
                  />
                </div>

                {/* Gender */}
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#141816]">
                    Gender
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {([
                      { id: 'male', label: 'Male' },
                      { id: 'female', label: 'Female' },
                    ] as const).map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setGender(g.id)}
                        className={`min-h-[42px] rounded-xl border text-xs font-semibold transition-colors ${
                          gender === g.id
                            ? 'bg-[#141816] border-[#141816] text-white'
                            : 'bg-[#F6F7F6] border-[#E2E6E3] text-[#525B56] hover:text-[#141816]'
                        }`}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* BMI Section */}
                <div className="pt-2 border-t border-[#EEF1EE] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#141816]">
                      <Activity className="w-4 h-4 text-[#059669]" />
                      <span>Body Mass Index (BMI)</span>
                    </h3>
                    {activePreviewBmi && (
                      <span className="font-mono text-xs font-semibold text-[#059669] tabular-nums">
                        {activePreviewBmi.toFixed(1)} · {getBmiCategory(activePreviewBmi)}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#EEF1EE]">
                    <button
                      type="button"
                      onClick={() => setBmiMode('calc')}
                      className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                        bmiMode === 'calc'
                          ? 'bg-white text-[#141816] shadow-xs'
                          : 'text-[#525B56]'
                      }`}
                    >
                      Calculate (Weight &amp; Height)
                    </button>
                    <button
                      type="button"
                      onClick={() => setBmiMode('manual')}
                      className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                        bmiMode === 'manual'
                          ? 'bg-white text-[#141816] shadow-xs'
                          : 'text-[#525B56]'
                      }`}
                    >
                      Enter BMI Directly
                    </button>
                  </div>

                  {bmiMode === 'calc' ? (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label
                          htmlFor="profile-weight"
                          className="text-xs font-medium text-[#525B56]"
                        >
                          Weight (kg)
                        </label>
                        <input
                          id="profile-weight"
                          type="number"
                          step="0.1"
                          min="20"
                          max="400"
                          value={weightKg}
                          onChange={(e) => setWeightKg(e.target.value)}
                          placeholder="e.g. 72"
                          className="w-full min-h-[44px] rounded-xl border border-[#E2E6E3] px-3.5 font-mono text-sm text-[#141816] tabular-nums focus:border-[#059669] focus:outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label
                          htmlFor="profile-height"
                          className="text-xs font-medium text-[#525B56]"
                        >
                          Height (cm)
                        </label>
                        <input
                          id="profile-height"
                          type="number"
                          step="0.5"
                          min="80"
                          max="260"
                          value={heightCm}
                          onChange={(e) => setHeightCm(e.target.value)}
                          placeholder="e.g. 176"
                          className="w-full min-h-[44px] rounded-xl border border-[#E2E6E3] px-3.5 font-mono text-sm text-[#141816] tabular-nums focus:border-[#059669] focus:outline-none"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <label
                        htmlFor="profile-bmi-manual"
                        className="text-xs font-medium text-[#525B56]"
                      >
                        Your BMI
                      </label>
                      <input
                        id="profile-bmi-manual"
                        type="number"
                        step="0.1"
                        min="10"
                        max="70"
                        value={manualBmi}
                        onChange={(e) => setManualBmi(e.target.value)}
                        placeholder="e.g. 22.8"
                        className="w-full min-h-[44px] rounded-xl border border-[#E2E6E3] px-3.5 font-mono text-sm text-[#141816] tabular-nums focus:border-[#059669] focus:outline-none"
                      />
                    </div>
                  )}

                  <p className="text-[11px] text-[#525B56] leading-relaxed">
                    Height and weight provide a general BMI estimate used to tailor
                    your daily fitness score tips and suggested water target.
                  </p>
                </div>

                {/* Water Target */}
                <div className="pt-2 border-t border-[#EEF1EE] space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="profile-water"
                      className="text-xs font-semibold text-[#141816]"
                    >
                      Daily Water Target (Liters)
                    </label>
                    {suggestedWater && (
                      <button
                        type="button"
                        onClick={() =>
                          setWaterGoalL((suggestedWater / 1000).toFixed(1))
                        }
                        className="text-xs font-medium text-[#059669] hover:underline whitespace-nowrap"
                      >
                        Use suggested {(suggestedWater / 1000).toFixed(1)} L
                      </button>
                    )}
                  </div>
                  <input
                    id="profile-water"
                    type="number"
                    step="0.1"
                    min="0.5"
                    max="10"
                    value={waterGoalL}
                    onChange={(e) => setWaterGoalL(e.target.value)}
                    className="w-full min-h-[46px] rounded-xl border border-[#E2E6E3] px-3.5 font-mono text-sm text-[#141816] tabular-nums focus:border-[#059669] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] rounded-2xl bg-[#141816] text-sm font-semibold text-white hover:bg-[#262C29] disabled:opacity-60 transition-colors"
                >
                  Save Profile &amp; BMI
                </button>
              </form>

              {/* Personalize Plan & Owner Admin Shortcuts */}
              <div className="rounded-2xl bg-white border border-[#E2E6E3] p-5 space-y-3">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#141816]">
                  <Sparkles className="w-4 h-4 text-[#059669]" />
                  <span>Personalized Plan Setup</span>
                </h3>
                <p className="text-xs text-[#525B56] leading-relaxed">
                  Re-run the quick questionnaire anytime to regenerate your Mon–Sun workout
                  split and nutrition routine based on your goals and equipment.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenQuestionnaire();
                    }}
                    className="min-h-[42px] px-4 rounded-xl bg-[#141816] text-xs font-semibold text-white hover:bg-[#262C29]"
                  >
                    Personalize My Plan
                  </button>
                  {profile?.isOwner && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAdminDashboard();
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[#ECFDF5] border border-[#059669]/30 text-xs font-semibold text-[#059669] hover:bg-[#D1FAE5]"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>Open Admin Dashboard</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Local Browser AI Storage Card */}
              <div className="rounded-2xl bg-white border border-[#E2E6E3] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-[#141816]">
                    <Cpu className="w-4 h-4 text-[#059669]" />
                    <span>Local Browser AI Cache</span>
                  </h3>
                  <span className="text-xs font-mono text-[#059669]">
                    {aiReady ? 'Ready offline' : 'Not cached'}
                  </span>
                </div>
                <p className="text-xs text-[#525B56] leading-relaxed">
                  Voice transcription (Whisper Tiny) and meal vision (SmolVLM-256M)
                  run directly on your device with zero cloud API keys.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAILoader();
                    }}
                    className="min-h-[42px] px-4 rounded-xl bg-[#059669] text-xs font-semibold text-white hover:bg-[#047857]"
                  >
                    {aiReady ? 'View AI Status' : 'Enable Local AI'}
                  </button>
                  <button
                    type="button"
                    onClick={handleClearCache}
                    disabled={busy}
                    className="min-h-[42px] px-4 rounded-xl border border-[#E2E6E3] text-xs font-medium text-[#525B56] hover:bg-[#EEF1EE]"
                  >
                    Clear Cache
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-2xl bg-[#141816] text-white p-5 space-y-3">
                <div className="flex items-center gap-2.5 text-[#10B981]">
                  <BookOpen className="w-5 h-5" />
                  <span className="text-xs font-semibold">App Guide</span>
                </div>
                <h3 className="font-display text-lg font-bold">
                  PulseTrack Walkthrough
                </h3>
                <p className="text-sm text-[#B8C2BC] leading-relaxed">
                  Take a quick 11-step live spotlight tour that points right to
                  each control inside PulseTrack—date strip, workout, meals,
                  fitness score, feedback button, menu, BMI, and customization tools.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenWalkthrough();
                  }}
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#10B981] text-sm font-bold text-[#141816] hover:bg-[#34D399] transition-colors"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Start Live Tour</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-2xl bg-white border border-[#E2E6E3] p-4 space-y-1.5">
                  <Dumbbell className="w-4 h-4 text-[#059669]" />
                  <h4 className="text-sm font-bold text-[#141816]">Workout Plan</h4>
                  <p className="text-xs text-[#525B56] leading-relaxed">
                    Loads today’s split as square cards. Tap any exercise card to
                    tick it done, or tap again to uncheck it.
                  </p>
                </div>
                <div className="rounded-2xl bg-white border border-[#E2E6E3] p-4 space-y-1.5">
                  <Utensils className="w-4 h-4 text-[#059669]" />
                  <h4 className="text-sm font-bold text-[#141816]">Nutrition &amp; Water</h4>
                  <p className="text-xs text-[#525B56] leading-relaxed">
                    Tap routine cards like High Protein Oats to tick them done,
                    log meals via photo, voice, or text, and tap to track water.
                  </p>
                </div>
                <div className="rounded-2xl bg-white border border-[#E2E6E3] p-4 space-y-1.5">
                  <BarChart3 className="w-4 h-4 text-[#059669]" />
                  <h4 className="text-sm font-bold text-[#141816]">Fitness Score</h4>
                  <p className="text-xs text-[#525B56] leading-relaxed">
                    Scores Training (45%), Nutrition (35%), and Hydration (20%) out
                    of 10 with BMI-aware tips and 14-day history.
                  </p>
                </div>
                <div className="rounded-2xl bg-white border border-[#E2E6E3] p-4 space-y-1.5">
                  <Cpu className="w-4 h-4 text-[#059669]" />
                  <h4 className="text-sm font-bold text-[#141816]">Offline Local AI</h4>
                  <p className="text-xs text-[#525B56] leading-relaxed">
                    Once downloaded, Whisper Tiny and SmolVLM-256M stay cached on
                    your device so you never hit cloud API key limits.
                  </p>
                </div>
                <div className="rounded-2xl bg-white border border-[#E2E6E3] p-4 space-y-1.5 sm:col-span-2">
                  <MessageSquarePlus className="w-4 h-4 text-[#059669]" />
                  <h4 className="text-sm font-bold text-[#141816]">Feedback &amp; Bug Reports</h4>
                  <p className="text-xs text-[#525B56] leading-relaxed">
                    Tap the feedback icon in the top bar (or in the menu) to send
                    suggestions, request new features, or report bugs by category
                    and severity. Track team replies anytime under My Reports.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
