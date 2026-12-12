import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Bike,
  Check,
  Package,
  Radio,
  ShieldAlert,
  Sparkles,
  Tag,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { AppTab } from '../types/bellis';

export interface LiveAlertBanner {
  id: string;
  notificationId?: string;
  kind: 'notification' | 'order' | 'security' | 'group' | 'toast';
  category:
    | 'ORDER'
    | 'REWARDS'
    | 'PROMOTIONS'
    | 'ERRANDS'
    | 'ACCOUNT'
    | 'RIDER'
    | 'SECURITY'
    | 'GROUP'
    | 'SYSTEM';
  title: string;
  message?: string;
  createdAt: string;
  linkTab?: AppTab | null;
  urgent?: boolean;
}

interface LiveNotificationStackProps {
  alerts: LiveAlertBanner[];
  onDismiss: (id: string) => void;
  onOpenAlert: (alert: LiveAlertBanner) => void;
  onMarkRead?: (notificationId: string) => void;
}

function formatExactClock(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Now';
  return dt.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function actionLabelForTab(tab: AppTab | null | undefined, category: LiveAlertBanner['category']): string {
  if (tab === 'orders') return 'Track Live Order';
  if (tab === 'rider_dashboard' || tab === 'riders') return 'Open Rider Hub';
  if (tab === 'rewards') return 'Open Rewards';
  if (tab === 'admin') return 'Open Admin Desk';
  if (tab === 'group') return 'Open Group Cart';
  if (tab === 'food') return 'Explore Menu';
  if (tab === 'payments') return 'View Payment Desk';
  if (tab === 'profile') return 'View Profile';
  if (category === 'ORDER' || category === 'ERRANDS') return 'View Orders';
  return 'Open Alert';
}

function iconForBanner(category: LiveAlertBanner['category']) {
  if (category === 'RIDER') return Bike;
  if (category === 'REWARDS') return Sparkles;
  if (category === 'PROMOTIONS') return Tag;
  if (category === 'SECURITY') return ShieldAlert;
  if (category === 'GROUP') return Users;
  if (category === 'ACCOUNT') return UserCheck;
  if (category === 'ORDER' || category === 'ERRANDS') return Package;
  return Bell;
}

const LiveAlertCard: React.FC<{
  alert: LiveAlertBanner;
  onDismiss: (id: string) => void;
  onOpenAlert: (alert: LiveAlertBanner) => void;
  onMarkRead?: (notificationId: string) => void;
}> = ({ alert, onDismiss, onOpenAlert, onMarkRead }) => {
  const [paused, setPaused] = useState(false);
  const durationMs = alert.kind === 'toast' ? 3800 : alert.urgent ? 10000 : 7500;
  const [remainingMs, setRemainingMs] = useState(durationMs);

  useEffect(() => {
    if (paused) return;
    const tickMs = 100;
    const timer = window.setInterval(() => {
      setRemainingMs((prev) => {
        const next = prev - tickMs;
        if (next <= 0) {
          window.clearInterval(timer);
          onDismiss(alert.id);
          return 0;
        }
        return next;
      });
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [alert.id, paused, onDismiss]);

  const progressPct = Math.max(0, Math.min(100, Math.round((remainingMs / durationMs) * 100)));

  if (alert.kind === 'toast') {
    return (
      <div
        role="status"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        className="pointer-events-auto relative overflow-hidden rounded-xl border border-amber-500/40 bg-[#1B1815]/95 px-3.5 py-2.5 text-xs font-semibold text-amber-200 shadow-2xl backdrop-blur-md"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Check className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="truncate">{alert.title}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[10px] text-stone-400 tabular-nums">
              {formatExactClock(alert.createdAt)}
            </span>
            <button
              type="button"
              onClick={() => onDismiss(alert.id)}
              aria-label="Dismiss notification"
              className="rounded-md p-0.5 text-stone-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        <div
          aria-hidden="true"
          className="absolute bottom-0 left-0 h-0.5 bg-amber-400/70 transition-[width] duration-100 ease-linear"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    );
  }

  const Icon = iconForBanner(alert.category);
  const isSecurity = alert.category === 'SECURITY';
  const isOrderOrRider =
    alert.category === 'ORDER' || alert.category === 'ERRANDS' || alert.category === 'RIDER';

  const borderClasses = isSecurity
    ? 'border-red-500/50 bg-[#221414]/95'
    : isOrderOrRider
      ? 'border-amber-500/50 bg-[#1B1713]/95'
      : 'border-emerald-500/40 bg-[#161916]/95';

  const iconBgClasses = isSecurity
    ? 'bg-red-500/20 text-red-300'
    : isOrderOrRider
      ? 'bg-amber-500/20 text-amber-300'
      : 'bg-emerald-500/20 text-emerald-300';

  const progressBarColor = isSecurity
    ? 'bg-red-400/80'
    : isOrderOrRider
      ? 'bg-amber-400/80'
      : 'bg-emerald-400/80';

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`pointer-events-auto relative overflow-hidden rounded-2xl border p-3.5 shadow-2xl backdrop-blur-md transition-all ${borderClasses}`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${iconBgClasses}`}
        >
          <Icon className="h-4.5 w-4.5" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider">
              <span className={isSecurity ? 'text-red-300' : 'text-amber-400'}>
                {alert.category}
              </span>
              <span className="text-stone-500">·</span>
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <Radio className="h-2.5 w-2.5 animate-pulse" />
                LIVE
              </span>
              <span className="text-stone-500">·</span>
              <span className="text-stone-400 tabular-nums font-medium">
                {formatExactClock(alert.createdAt)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => onDismiss(alert.id)}
              aria-label="Close live alert"
              className="rounded-lg p-1 text-stone-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <p className="mt-1 text-sm font-bold leading-snug text-white">{alert.title}</p>
          {alert.message && (
            <p className="mt-1 text-xs leading-relaxed text-stone-300 line-clamp-3">
              {alert.message}
            </p>
          )}

          {(alert.linkTab || alert.notificationId) && (
            <div className="mt-2.5 flex items-center justify-between gap-2 pt-1.5 border-t border-white/[0.07]">
              {alert.linkTab ? (
                <button
                  type="button"
                  onClick={() => onOpenAlert(alert)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-400 hover:text-amber-300 cursor-pointer whitespace-nowrap"
                >
                  <span>{actionLabelForTab(alert.linkTab, alert.category)}</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              ) : (
                <span />
              )}

              {alert.notificationId && onMarkRead && (
                <button
                  type="button"
                  onClick={() => {
                    onMarkRead(alert.notificationId!);
                    onDismiss(alert.id);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/[0.06] px-2 py-1 text-[10px] font-semibold text-stone-300 hover:bg-white/[0.12] hover:text-white cursor-pointer whitespace-nowrap"
                >
                  <Check className="h-3 w-3 text-emerald-400" />
                  Mark read
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      <div
        aria-hidden="true"
        className={`absolute bottom-0 left-0 h-0.5 transition-[width] duration-100 ease-linear ${progressBarColor}`}
        style={{ width: `${progressPct}%` }}
      />
    </div>
  );
};

export const LiveNotificationStack: React.FC<LiveNotificationStackProps> = ({
  alerts,
  onDismiss,
  onOpenAlert,
  onMarkRead,
}) => {
  if (alerts.length === 0) return null;
  const visible = alerts.slice(0, 3);

  return (
    <div
      aria-label="Live notifications"
      className="pointer-events-none fixed right-3 top-16 z-50 w-[calc(100vw-1.5rem)] max-w-sm space-y-2.5 sm:right-4"
    >
      {visible.map((alert) => (
        <LiveAlertCard
          key={alert.id}
          alert={alert}
          onDismiss={onDismiss}
          onOpenAlert={onOpenAlert}
          onMarkRead={onMarkRead}
        />
      ))}
    </div>
  );
};
