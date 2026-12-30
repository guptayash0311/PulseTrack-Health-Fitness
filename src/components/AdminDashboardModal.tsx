import React, { useEffect, useState } from 'react';
import {
  Bug,
  Lightbulb,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type {
  AdminOverviewDTO,
  FeedbackReportDTO,
  FeedbackStatus,
} from '../shared/types.ts';

interface AdminDashboardModalProps {
  open: boolean;
  onClose: () => void;
}

type AdminTab = 'overview' | 'users' | 'feedback';
type FeedbackFilter = 'all' | 'open' | 'bug' | 'suggestion' | 'feature' | 'resolved';

export const AdminDashboardModal: React.FC<AdminDashboardModalProps> = ({
  open,
  onClose,
}) => {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [data, setData] = useState<AdminOverviewDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [fbFilter, setFbFilter] = useState<FeedbackFilter>('all');
  const [savingId, setSavingId] = useState<number | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});

  const fetchOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/admin/overview');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Access denied or failed to load.');
      setData(json as AdminOverviewDTO);
      const drafts: Record<number, string> = {};
      for (const r of (json.feedbackReports ?? []) as FeedbackReportDTO[]) {
        drafts[r.id] = r.adminNote ?? '';
      }
      setNoteDrafts(drafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void fetchOverview();
    }
  }, [open]);

  if (!open) return null;

  const updateFeedbackStatus = async (report: FeedbackReportDTO, status: FeedbackStatus) => {
    setSavingId(report.id);
    setError(null);
    try {
      const res = await authFetch(`/api/admin/feedback/${report.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          adminNote: noteDrafts[report.id]?.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update status.');
      const updated = json.report as FeedbackReportDTO;
      setData((prev) =>
        prev
          ? {
              ...prev,
              feedbackReports: prev.feedbackReports.map((r) =>
                r.id === updated.id ? updated : r,
              ),
              counts: {
                ...prev.counts,
                openFeedback: prev.feedbackReports.filter((r) =>
                  r.id === updated.id ? updated.status === 'open' : r.status === 'open',
                ).length,
              },
            }
          : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setSavingId(null);
    }
  };

  const filteredUsers = (data?.users ?? []).filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.email.toLowerCase().includes(q) ||
      (u.displayName ?? '').toLowerCase().includes(q) ||
      (u.fitnessGoal ?? '').toLowerCase().includes(q)
    );
  });

  const filteredFeedback = (data?.feedbackReports ?? []).filter((r) => {
    if (fbFilter === 'all') return true;
    if (fbFilter === 'open') return r.status === 'open';
    if (fbFilter === 'resolved') return r.status === 'resolved';
    return r.type === fbFilter;
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#141816]/70 backdrop-blur-xs animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-4xl h-[92dvh] sm:h-[88vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#F6F7F6] overflow-hidden shadow-2xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#141816] text-white px-5 pt-5 pb-4 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="h-10 w-10 rounded-xl bg-[#10B981]/15 text-[#10B981] flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </span>
              <div>
                <h2 className="font-display text-lg font-bold">Admin Dashboard</h2>
                <p className="text-xs text-[#B8C2BC]">
                  Super Admin only · Live PostgreSQL records &amp; user feedback
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void fetchOverview()}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#B8C2BC] hover:bg-white/10 hover:text-white"
                aria-label="Refresh admin dashboard"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-[#B8C2BC] hover:bg-white/10 hover:text-white"
                aria-label="Close admin dashboard"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-1 p-1 rounded-2xl bg-white/10">
            {([
              { id: 'overview', label: 'Overview' },
              { id: 'users', label: `Users (${data?.counts.users ?? 0})` },
              { id: 'feedback', label: `Feedback (${data?.counts.openFeedback ?? 0} open)` },
            ] as const).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`min-h-[38px] rounded-xl text-xs font-semibold transition-colors ${
                  tab === t.id
                    ? 'bg-[#10B981] text-[#141816]'
                    : 'text-[#D0D7D3] hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div
              role="alert"
              className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {loading && !data ? (
            <p className="py-12 text-center text-sm text-[#525B56]">
              Loading live database snapshot…
            </p>
          ) : !data ? null : tab === 'overview' ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[
                  { label: 'Total Users', value: data.counts.users },
                  { label: 'Open Feedback', value: data.counts.openFeedback },
                  { label: 'All Reports', value: data.counts.feedbackReports },
                  { label: 'Workout Logs', value: data.counts.dailyWorkoutLogs },
                  { label: 'Nutrition Logs', value: data.counts.dailyNutritionLogs },
                  { label: 'Fitness Scores', value: data.counts.dailyFitnessScores },
                  { label: 'Workout Plans', value: data.counts.workoutDays },
                  { label: 'Exercise Cards', value: data.counts.workoutItems },
                  { label: 'Nutrition Cards', value: data.counts.nutritionTemplates },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-2xl bg-white border border-[#E2E6E3] p-4"
                  >
                    <p className="text-xs text-[#525B56]">{stat.label}</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-[#141816] tabular-nums">
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl bg-white border border-[#E2E6E3] p-4 space-y-3">
                <h3 className="text-sm font-bold text-[#141816]">Recent Fitness Scores</h3>
                {data.recentScores.length === 0 ? (
                  <p className="text-xs text-[#525B56]">No scores evaluated yet.</p>
                ) : (
                  <div className="divide-y divide-[#EEF1EE]">
                    {data.recentScores.map((s, idx) => (
                      <div key={idx} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#141816] truncate">
                            {s.userEmail} · {s.date}
                          </p>
                          <p className="text-[11px] text-[#525B56] truncate">{s.verdict}</p>
                        </div>
                        <span className="font-mono text-sm font-bold text-[#059669] tabular-nums shrink-0">
                          {s.score.toFixed(1)}/10
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : tab === 'users' ? (
            <div className="space-y-4">
              <div className="relative">
                <Search className="w-4 h-4 text-[#88928C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search by name, email, or goal…"
                  className="w-full min-h-[44px] rounded-xl border border-[#E2E6E3] bg-white pl-10 pr-4 text-sm focus:border-[#059669] focus:outline-none"
                />
              </div>

              <div className="space-y-2.5">
                {filteredUsers.map((u) => (
                  <div
                    key={u.id}
                    className="rounded-2xl bg-white border border-[#E2E6E3] p-4 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="h-9 w-9 rounded-full bg-[#141816] text-[#10B981] flex items-center justify-center shrink-0">
                          <Users className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#141816] truncate">
                            {u.displayName || 'Unnamed User'}
                          </p>
                          <p className="text-xs text-[#525B56] truncate">{u.email}</p>
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-[#525B56] shrink-0">
                        {u.createdAt.slice(0, 10)}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#525B56] pt-1 border-t border-[#EEF1EE]">
                      <span>Water: <strong className="text-[#141816]">{(u.waterTargetMl / 1000).toFixed(1)} L</strong></span>
                      {u.bmi && <span>BMI: <strong className="text-[#059669]">{u.bmi.toFixed(1)}</strong></span>}
                      {u.gender && <span>Figure: <strong className="text-[#141816] capitalize">{u.gender}</strong></span>}
                      {u.fitnessGoal && <span>Goal: <strong className="text-[#141816] capitalize">{u.fitnessGoal.replace(/_/g, ' ')}</strong></span>}
                      {u.experienceLevel && <span>Level: <strong className="text-[#141816] capitalize">{u.experienceLevel}</strong></span>}
                      {u.daysPerWeek && <span>Split: <strong className="text-[#141816]">{u.daysPerWeek}d/wk</strong></span>}
                      {u.dietPreference && <span>Diet: <strong className="text-[#141816] capitalize">{u.dietPreference.replace(/_/g, ' ')}</strong></span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {(['all', 'open', 'bug', 'suggestion', 'feature', 'resolved'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFbFilter(f)}
                    className={`min-h-[36px] px-3.5 rounded-xl border text-xs font-semibold capitalize ${
                      fbFilter === f
                        ? 'bg-[#141816] border-[#141816] text-white'
                        : 'bg-white border-[#E2E6E3] text-[#525B56]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>

              {filteredFeedback.length === 0 ? (
                <p className="py-10 text-center text-sm text-[#525B56]">
                  No feedback reports match this filter.
                </p>
              ) : (
                <div className="space-y-3">
                  {filteredFeedback.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-2xl bg-white border border-[#E2E6E3] p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="mt-0.5 text-[#059669] shrink-0">
                            {r.type === 'bug' ? (
                              <Bug className="w-4 h-4 text-red-500" />
                            ) : r.type === 'feature' ? (
                              <Sparkles className="w-4 h-4" />
                            ) : (
                              <Lightbulb className="w-4 h-4 text-amber-500" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="text-[11px] font-medium text-[#525B56] capitalize">
                              {r.type} · {r.category}
                              {r.severity ? ` · ${r.severity} severity` : ''}
                              {r.pageContext ? ` · from ${r.pageContext}` : ''}
                            </p>
                            <h4 className="text-sm font-bold text-[#141816]">{r.title}</h4>
                            <p className="text-[11px] text-[#525B56]">
                              {r.userName || 'User'} ({r.userEmail}) · {r.createdAt.slice(0, 10)}
                            </p>
                          </div>
                        </div>
                      </div>

                      <p className="text-xs text-[#262C29] leading-relaxed bg-[#F6F7F6] rounded-xl p-3">
                        {r.description}
                      </p>

                      <input
                        type="text"
                        value={noteDrafts[r.id] ?? ''}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))
                        }
                        placeholder="Optional reply/note visible to the user…"
                        className="w-full min-h-[38px] rounded-xl border border-[#E2E6E3] px-3 text-xs focus:border-[#059669] focus:outline-none"
                      />

                      <div className="flex flex-wrap gap-1.5">
                        {(['open', 'in_review', 'planned', 'resolved'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={savingId === r.id}
                            onClick={() => void updateFeedbackStatus(r, st)}
                            className={`min-h-[34px] px-3 rounded-xl border text-[11px] font-semibold capitalize transition-colors ${
                              r.status === st
                                ? 'bg-[#059669] border-[#059669] text-white'
                                : 'bg-white border-[#E2E6E3] text-[#525B56] hover:text-[#141816]'
                            }`}
                          >
                            {st.replace('_', ' ')}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
