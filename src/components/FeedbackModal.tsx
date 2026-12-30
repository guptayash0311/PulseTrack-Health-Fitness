import React, { useEffect, useState } from 'react';
import {
  Bug,
  Check,
  Lightbulb,
  MessageSquarePlus,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type {
  FeedbackReportDTO,
  FeedbackSeverity,
  FeedbackStatus,
  FeedbackType,
} from '../shared/types.ts';

interface FeedbackModalProps {
  open: boolean;
  pageContext: string;
  onClose: () => void;
}

const BUG_CATEGORIES = [
  'Workout',
  'Nutrition',
  'Water Pour',
  'Fitness Score',
  'Local AI',
  'Animations',
  'Profile / BMI',
  'UI / Layout',
  'Performance',
  'Other',
];

const IDEA_CATEGORIES = [
  'Workout Plans',
  'Animations',
  'Nutrition & Meals',
  'Water Tracking',
  'Local AI',
  'Fitness Score',
  'Profile & Goals',
  'Other',
];

const STATUS_STYLE: Record<FeedbackStatus, string> = {
  open: 'bg-amber-50 text-amber-800 border-amber-200',
  in_review: 'bg-sky-50 text-sky-800 border-sky-200',
  planned: 'bg-[#ECFDF5] text-[#059669] border-[#059669]/30',
  resolved: 'bg-[#141816] text-[#10B981] border-[#141816]',
};

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  open,
  pageContext,
  onClose,
}) => {
  const [tab, setTab] = useState<'new' | 'mine'>('new');
  const [type, setType] = useState<FeedbackType>('suggestion');
  const [category, setCategory] = useState('Workout Plans');
  const [severity, setSeverity] = useState<FeedbackSeverity>('medium');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const [myReports, setMyReports] = useState<FeedbackReportDTO[]>([]);
  const [loadingMine, setLoadingMine] = useState(false);

  const categories = type === 'bug' ? BUG_CATEGORIES : IDEA_CATEGORIES;

  useEffect(() => {
    setCategory(type === 'bug' ? BUG_CATEGORIES[0] : IDEA_CATEGORIES[0]);
  }, [type]);

  const loadMine = async () => {
    setLoadingMine(true);
    try {
      const res = await authFetch('/api/feedback/mine');
      const data = await res.json();
      if (res.ok) setMyReports(data.reports ?? []);
    } finally {
      setLoadingMine(false);
    }
  };

  useEffect(() => {
    if (open) {
      setSubmitted(false);
      setError(null);
      void loadMine();
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3 || description.trim().length < 5) {
      setError('Please enter a short title and at least a brief description.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await authFetch('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({
          type,
          category,
          severity: type === 'bug' ? severity : null,
          title: title.trim(),
          description: description.trim(),
          pageContext,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not submit feedback.');
      setTitle('');
      setDescription('');
      setSubmitted(true);
      await loadMine();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#141816]/60 backdrop-blur-xs animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90dvh] rounded-t-3xl sm:rounded-3xl bg-[#F6F7F6] flex flex-col overflow-hidden shadow-2xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-white border-b border-[#E2E6E3] px-5 pt-5 pb-4 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="h-9 w-9 rounded-xl bg-[#141816] text-[#10B981] flex items-center justify-center">
                <MessageSquarePlus className="w-4 h-4" />
              </span>
              <div>
                <h2 className="font-display text-lg font-bold text-[#141816]">
                  Feedback &amp; Bug Reports
                </h2>
                <p className="text-xs text-[#525B56]">
                  Help shape PulseTrack’s next update
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-[#525B56] hover:bg-[#EEF1EE]"
              aria-label="Close feedback"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#EEF1EE]">
            <button
              type="button"
              onClick={() => setTab('new')}
              className={`min-h-[38px] rounded-xl text-xs font-semibold transition-colors ${
                tab === 'new' ? 'bg-white text-[#141816] shadow-xs' : 'text-[#525B56]'
              }`}
            >
              Send Feedback
            </button>
            <button
              type="button"
              onClick={() => setTab('mine')}
              className={`min-h-[38px] rounded-xl text-xs font-semibold transition-colors ${
                tab === 'mine' ? 'bg-white text-[#141816] shadow-xs' : 'text-[#525B56]'
              }`}
            >
              My Reports ({myReports.length})
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'new' ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              {submitted && (
                <div className="rounded-2xl bg-[#ECFDF5] border border-[#059669]/30 p-3.5 flex items-center gap-2.5 text-sm font-medium text-[#059669]">
                  <Check className="w-4 h-4 shrink-0 stroke-[3]" />
                  <span>Thanks! Your report was saved for the PulseTrack team.</span>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-2xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700"
                >
                  {error}
                </div>
              )}

              {/* Type selector */}
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#141816]">What is this about?</p>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { id: 'suggestion', label: 'Suggestion', icon: <Lightbulb className="w-4 h-4" /> },
                    { id: 'bug', label: 'Bug Report', icon: <Bug className="w-4 h-4" /> },
                    { id: 'feature', label: 'New Feature', icon: <Sparkles className="w-4 h-4" /> },
                  ] as const).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setType(t.id);
                        setSubmitted(false);
                      }}
                      className={`min-h-[60px] rounded-2xl border flex flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors ${
                        type === t.id
                          ? 'bg-[#141816] border-[#141816] text-white'
                          : 'bg-white border-[#E2E6E3] text-[#141816] hover:border-[#141816]/30'
                      }`}
                    >
                      <span className={type === t.id ? 'text-[#10B981]' : 'text-[#059669]'}>
                        {t.icon}
                      </span>
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Category chips */}
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#141816]">Category</p>
                <div className="flex flex-wrap gap-1.5">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`min-h-[34px] px-3 rounded-xl border text-xs font-medium transition-colors ${
                        category === cat
                          ? 'bg-[#ECFDF5] border-[#059669] text-[#059669]'
                          : 'bg-white border-[#E2E6E3] text-[#525B56] hover:text-[#141816]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Bug severity */}
              {type === 'bug' && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#141816]">Severity</p>
                  <div className="grid grid-cols-3 gap-2">
                    {(['low', 'medium', 'high'] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSeverity(s)}
                        className={`min-h-[38px] rounded-xl border text-xs font-semibold capitalize ${
                          severity === s
                            ? s === 'high'
                              ? 'bg-red-600 border-red-600 text-white'
                              : s === 'medium'
                                ? 'bg-amber-500 border-amber-500 text-white'
                                : 'bg-[#059669] border-[#059669] text-white'
                            : 'bg-white border-[#E2E6E3] text-[#525B56]'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#141816]">Summary</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={120}
                  placeholder={
                    type === 'bug'
                      ? 'e.g. Lat Pulldown animation lagged on Safari'
                      : 'e.g. Add rest timer between sets'
                  }
                  className="w-full min-h-[46px] rounded-xl border border-[#E2E6E3] bg-white px-3.5 text-sm focus:border-[#059669] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#141816]">Details</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={1500}
                  rows={4}
                  placeholder={
                    type === 'bug'
                      ? 'Tell us what happened and how to reproduce it…'
                      : 'Describe your idea or how it would improve your routine…'
                  }
                  className="w-full rounded-xl border border-[#E2E6E3] bg-white p-3.5 text-sm focus:border-[#059669] focus:outline-none resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] rounded-2xl bg-[#141816] text-sm font-semibold text-white inline-flex items-center justify-center gap-2 hover:bg-[#262C29] disabled:opacity-60"
              >
                <Send className="w-4 h-4 text-[#10B981]" />
                <span>{submitting ? 'Submitting…' : 'Submit Report'}</span>
              </button>
            </form>
          ) : loadingMine ? (
            <p className="py-10 text-center text-sm text-[#525B56]">Loading your reports…</p>
          ) : myReports.length === 0 ? (
            <p className="py-10 text-center text-sm text-[#525B56]">
              No submissions yet. Share a suggestion or bug report anytime.
            </p>
          ) : (
            <div className="space-y-2.5">
              {myReports.map((r) => (
                <div
                  key={r.id}
                  className="rounded-2xl bg-white border border-[#E2E6E3] p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-[#525B56] capitalize">
                        {r.type} · {r.category}
                        {r.severity ? ` · ${r.severity}` : ''}
                      </p>
                      <h3 className="text-sm font-bold text-[#141816] mt-0.5">{r.title}</h3>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full border text-[10px] font-semibold capitalize shrink-0 ${STATUS_STYLE[r.status]}`}
                    >
                      {r.status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-xs text-[#525B56] leading-relaxed">{r.description}</p>
                  {r.adminNote && (
                    <p className="rounded-xl bg-[#ECFDF5] px-3 py-2 text-xs text-[#059669]">
                      <strong>Team note:</strong> {r.adminNote}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
