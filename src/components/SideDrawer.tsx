import React from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Cpu,
  Dumbbell,
  Home,
  LogOut,
  MessageSquarePlus,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Utensils,
  X,
} from 'lucide-react';
import type { LocalAIState } from '../lib/localAiClient.ts';
import { getBmiCategory } from '../lib/nutritionEstimator.ts';
import type { UserProfile } from '../shared/types.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

export type AppView = 'hub' | 'workout' | 'nutrition' | 'score';
export type EditorTab = 'workout' | 'nutrition' | 'profile' | 'tutorial';

interface SideDrawerProps {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  activeView: AppView;
  aiState: LocalAIState;
  onNavigate: (view: AppView) => void;
  onOpenPlanEditor: (tab: EditorTab) => void;
  onOpenAILoader: () => void;
  onOpenFeedback: () => void;
  onOpenQuestionnaire: () => void;
  onOpenAdminDashboard: () => void;
  onSignOut: () => void;
}

export const SideDrawer: React.FC<SideDrawerProps> = ({
  open,
  onClose,
  user,
  activeView,
  aiState,
  onNavigate,
  onOpenPlanEditor,
  onOpenAILoader,
  onOpenFeedback,
  onOpenQuestionnaire,
  onOpenAdminDashboard,
  onSignOut,
}) => {
  if (!open) return null;

  const navItems: Array<{ id: AppView; label: string; icon: React.ReactNode }> = [
    { id: 'hub', label: 'Daily Hub', icon: <Home className="w-4 h-4" /> },
    { id: 'workout', label: 'Workout Plan', icon: <Dumbbell className="w-4 h-4" /> },
    { id: 'nutrition', label: 'Nutrition & Water', icon: <Utensils className="w-4 h-4" /> },
    { id: 'score', label: 'Fitness Score', icon: <BarChart3 className="w-4 h-4" /> },
  ];

  const aiReady = aiState.voiceReady && aiState.visionReady;

  return (
    <div
      className="fixed inset-0 z-50 flex bg-black/45 backdrop-blur-xs animate-fade-in"
      onClick={onClose}
    >
      <aside
        className="w-[84%] max-w-[320px] h-full bg-white flex flex-col justify-between p-5 shadow-2xl animate-drawer-in"
        onClick={(e) => e.stopPropagation()}
        aria-label="PulseTrack menu"
      >
        <div className="space-y-5 overflow-y-auto">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#141816] text-[#10B981]">
                <Activity className="w-4 h-4" />
              </span>
              <span className="font-display text-lg font-bold tracking-tight text-[#141816]">
                PulseTrack
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#525B56] hover:bg-[#EEF1EE]"
              aria-label="Close menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* User Profile Summary */}
          {user && (
            <div className="rounded-2xl bg-[#F6F7F6] p-4 border border-[#E2E6E3]">
              <div className="flex items-center gap-3">
                {user.photoUrl ? (
                  <img
                    src={user.photoUrl}
                    alt={user.displayName ?? 'User avatar'}
                    referrerPolicy="no-referrer"
                    className="h-11 w-11 rounded-full object-cover shrink-0 border border-[#E2E6E3]"
                  />
                ) : (
                  <div className="h-11 w-11 rounded-full bg-[#141816] text-[#10B981] font-display font-bold flex items-center justify-center shrink-0">
                    {(user.displayName || user.email).slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#141816] truncate">
                    {user.displayName || 'Athlete'}
                  </p>
                  <p className="text-xs text-[#525B56] truncate">{user.email}</p>
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-[#E2E6E3] flex items-center justify-between text-xs text-[#525B56]">
                <span>Water Goal</span>
                <span className="font-mono font-semibold text-[#141816] tabular-nums">
                  {(user.waterTargetMl / 1000).toFixed(1)} L
                </span>
              </div>
              {user.bmi && (
                <div className="mt-1.5 flex items-center justify-between text-xs text-[#525B56]">
                  <span>BMI ({getBmiCategory(user.bmi)})</span>
                  <span className="font-mono font-semibold text-[#059669] tabular-nums">
                    {user.bmi.toFixed(1)}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Local AI Status Shortcut */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenAILoader();
            }}
            className="w-full rounded-xl border border-[#E2E6E3] bg-white px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-[#F6F7F6] transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Cpu className="w-4 h-4 text-[#059669] shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#141816]">
                  Local Browser AI
                </p>
                <p className="text-[11px] text-[#525B56] truncate">
                  {aiReady
                    ? `Ready offline · ${aiState.device?.toUpperCase() ?? 'Local'}`
                    : aiState.preloadActive
                      ? aiState.statusMessage
                      : 'Tap to download for offline AI'}
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold text-[#059669] shrink-0 ml-2">
              {aiReady ? 'OK' : 'Setup'}
            </span>
          </button>

          {/* Primary Navigation */}
          <nav className="space-y-1">
            <p className="px-3 pb-1.5 text-xs font-medium text-[#525B56]">
              Today
            </p>
            {navItems.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onNavigate(item.id);
                    onClose();
                  }}
                  className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[#141816] text-white'
                      : 'text-[#141816] hover:bg-[#EEF1EE]'
                  }`}
                >
                  <span className={active ? 'text-[#10B981]' : 'text-[#525B56]'}>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Profile & Plan Editor Triggers */}
          <div className="space-y-1 pt-2 border-t border-[#E2E6E3]">
            <p className="px-3 pb-1.5 text-xs font-medium text-[#525B56]">
              Profile &amp; Customize
            </p>
            <button
              type="button"
              data-tour="drawer-workout"
              onClick={() => {
                onClose();
                onOpenPlanEditor('workout');
              }}
              className="w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium text-[#141816] hover:bg-[#EEF1EE] transition-colors"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#059669]" />
              <span>Edit Weekly Workout Plan</span>
            </button>
            <button
              type="button"
              data-tour="drawer-nutrition"
              onClick={() => {
                onClose();
                onOpenPlanEditor('nutrition');
              }}
              className="w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium text-[#141816] hover:bg-[#EEF1EE] transition-colors"
            >
              <Utensils className="w-4 h-4 text-[#059669]" />
              <span>Edit Nutrition Cards</span>
            </button>
            <button
              type="button"
              data-tour="drawer-profile"
              onClick={() => {
                onClose();
                onOpenPlanEditor('profile');
              }}
              className="w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium text-[#141816] hover:bg-[#EEF1EE] transition-colors"
            >
              <Activity className="w-4 h-4 text-[#059669]" />
              <span>BMI, Goals &amp; Local AI</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenQuestionnaire();
              }}
              className="w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium text-[#141816] hover:bg-[#EEF1EE] transition-colors"
            >
              <Sparkles className="w-4 h-4 text-[#059669]" />
              <span>Retake Plan Questionnaire</span>
            </button>
            <button
              type="button"
              data-tour="drawer-tutorial"
              onClick={() => {
                onClose();
                onOpenPlanEditor('tutorial');
              }}
              className="w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium text-[#141816] hover:bg-[#EEF1EE] transition-colors"
            >
              <BookOpen className="w-4 h-4 text-[#059669]" />
              <span>Tutorial &amp; Guide</span>
            </button>
            <button
              type="button"
              data-tour="drawer-feedback"
              onClick={() => {
                onClose();
                onOpenFeedback();
              }}
              className="w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium text-[#141816] hover:bg-[#EEF1EE] transition-colors"
            >
              <MessageSquarePlus className="w-4 h-4 text-[#059669]" />
              <span>Send Feedback / Report Bug</span>
            </button>
            {user?.isOwner && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAdminDashboard();
                }}
                className="w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-semibold text-[#141816] bg-[#ECFDF5] border border-[#059669]/25 hover:bg-[#D1FAE5] transition-colors"
              >
                <ShieldCheck className="w-4 h-4 text-[#059669]" />
                <span>Admin Dashboard</span>
              </button>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="pt-4 border-t border-[#E2E6E3] space-y-2.5">
          <PWAInstallButton variant="drawer" />
          <button
            type="button"
            onClick={() => {
              onClose();
              onSignOut();
            }}
            className="w-full min-h-[44px] px-4 rounded-xl border border-[#E2E6E3] text-sm font-medium text-[#525B56] flex items-center justify-center gap-2 hover:bg-[#EEF1EE] hover:text-[#141816] transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
          <p className="pt-1 text-center text-[11px] text-[#7A847E]">
            © {new Date().getFullYear()} PulseTrack · Made by{' '}
            <span className="font-semibold text-[#141816]">Yash Gupta</span>
          </p>
        </div>
      </aside>
    </div>
  );
};
