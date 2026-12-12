import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BellRing,
  Bike,
  Check,
  CheckCheck,
  Clock,
  Monitor,
  Package,
  Radio,
  Search,
  Send,
  Sparkles,
  Tag,
  Trash2,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import {
  isAlwaysDesktopPopEnabled,
  isNotificationSoundEnabled,
  setAlwaysDesktopPopEnabled,
  SOUND_PREF_KEY,
} from '../hooks/useRealtimeEvents';
import { useWebPush } from '../hooks/useWebPush';
import { PWAInstallButton } from '../components/PWAInstallButton';
import type { AppTab, AuthUser, NotificationItem } from '../types/bellis';

interface NotificationsPageProps {
  user: AuthUser | null;
  notifications: NotificationItem[];
  wsConnected?: boolean;
  lastEventAt?: string | null;
  onRefresh: () => Promise<void> | void;
  onLocalTestNotification?: (notif: NotificationItem) => void;
  onNavigate: (tab: AppTab) => void;
  onRequireAuth: () => void;
}

const CATEGORIES = ['ALL', 'ORDER', 'ERRANDS', 'RIDER', 'REWARDS', 'PROMOTIONS', 'ACCOUNT'] as const;

const SAFE_TABS: readonly AppTab[] = [
  'home',
  'food',
  'kitchen',
  'errands',
  'orders',
  'rewards',
  'payments',
  'favourites',
  'help',
  'notifications',
  'profile',
  'group',
  'planner',
  'riders',
  'rider_dashboard',
  'admin',
];

function formatRelativeAge(iso: string, nowMs: number): string {
  const createdMs = new Date(iso).getTime();
  if (Number.isNaN(createdMs)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((nowMs - createdMs) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatExactTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const datePart = dt.toLocaleDateString([], { month: 'short', day: 'numeric' });
  const timePart = dt.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  return `${datePart} · ${timePart}`;
}

function getDayGroup(iso: string, nowMs: number): 'Today' | 'Yesterday' | 'Earlier' {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Today';
  const now = new Date(nowMs);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const ts = dt.getTime();
  if (ts >= startOfToday) return 'Today';
  if (ts >= startOfYesterday) return 'Yesterday';
  return 'Earlier';
}

function resolveActionLabel(linkTab: string | null, category: string): string {
  if (linkTab === 'orders') return 'Track Live Order';
  if (linkTab === 'rider_dashboard' || linkTab === 'riders') return 'Open Rider Hub';
  if (linkTab === 'rewards') return 'Open Rewards Wallet';
  if (linkTab === 'food') return 'Browse Menu';
  if (linkTab === 'payments') return 'Open Payment Desk';
  if (linkTab === 'profile') return 'View Profile';
  if (linkTab === 'admin') return 'Open Admin Panel';
  if (category === 'ORDER' || category === 'ERRANDS') return 'Track Order';
  if (category === 'RIDER') return 'Open Rider Hub';
  return 'View Details';
}

export const NotificationsPage: React.FC<NotificationsPageProps> = ({
  user,
  notifications,
  wsConnected = false,
  lastEventAt = null,
  onRefresh,
  onLocalTestNotification,
  onNavigate,
  onRequireAuth,
}) => {
  const [filterCat, setFilterCat] = useState<(typeof CATEGORIES)[number]>('ALL');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => isNotificationSoundEnabled());
  const [desktopAlwaysPop, setDesktopAlwaysPop] = useState<boolean>(() =>
    isAlwaysDesktopPopEnabled()
  );
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const webPush = useWebPush(user?.id ?? null);

  // Live 15-second tick so relative timestamps ("Just now", "1m ago") & live clock stay accurate 24/7
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowTick(Date.now());
    }, 15_000);
    return () => window.clearInterval(id);
  }, []);

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    try {
      window.localStorage.setItem(SOUND_PREF_KEY, String(next));
    } catch {
      // Ignore storage error
    }
  };

  const toggleDesktopAlwaysPop = () => {
    const next = !desktopAlwaysPop;
    setDesktopAlwaysPop(next);
    setAlwaysDesktopPopEnabled(next);
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notifications.filter((n) => {
      if (filterCat !== 'ALL' && n.category !== filterCat) return false;
      if (unreadOnly && n.is_read) return false;
      if (q) {
        const hay = `${n.title} ${n.message} ${n.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notifications, filterCat, unreadOnly, searchQuery]);

  const groupedSections = useMemo(() => {
    const buckets: Record<'Today' | 'Yesterday' | 'Earlier', NotificationItem[]> = {
      Today: [],
      Yesterday: [],
      Earlier: [],
    };
    for (const item of filtered) {
      buckets[getDayGroup(item.created_at, nowTick)].push(item);
    }
    return (['Today', 'Yesterday', 'Earlier'] as const)
      .filter((label) => buckets[label].length > 0)
      .map((label) => ({ label, items: buckets[label] }));
  }, [filtered, nowTick]);

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 pb-24 pt-12 text-center sm:px-6">
        <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-10">
          <Bell className="mx-auto h-10 w-10 text-amber-400" />
          <h1 className="mt-4 font-display text-2xl font-extrabold text-white">
            Notifications &amp; Live Campus Alerts
          </h1>
          <p className="mt-2 text-sm text-stone-400">
            Sign in to receive real-time order tracking, courier arrival alerts, reward approvals,
            and live campus offers 24/7.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="mt-6 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-6 py-3 text-sm font-extrabold text-[#12100E] cursor-pointer"
          >
            Sign In
          </button>
        </div>
      </div>
    );
  }

  const totalUnread = notifications.filter((n) => !n.is_read).length;
  const readOwnedCount = notifications.filter((n) => n.is_read && Boolean(n.user_id)).length;

  const unreadByCat = (cat: (typeof CATEGORIES)[number]) =>
    cat === 'ALL'
      ? totalUnread
      : notifications.filter((n) => n.category === cat && !n.is_read).length;

  const navigateSafe = (linkTab: string | null) => {
    if (linkTab && (SAFE_TABS as readonly string[]).includes(linkTab)) {
      onNavigate(linkTab as AppTab);
    }
  };

  const handleOpenNotification = async (n: NotificationItem) => {
    setActionError(null);
    if (!n.is_read) {
      try {
        await apiRequest(`/api/notifications/${n.id}/read`, { method: 'POST' });
        await onRefresh();
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Unable to mark notification as read.');
      }
    }
    navigateSafe(n.link_tab);
  };

  const handleToggleRead = async (e: React.MouseEvent, n: NotificationItem) => {
    e.stopPropagation();
    setActionError(null);
    try {
      await apiRequest(`/api/notifications/${n.id}/${n.is_read ? 'unread' : 'read'}`, {
        method: 'POST',
      });
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update read status.');
    }
  };

  const handleDeleteOne = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setActionError(null);
    try {
      await apiRequest(`/api/notifications/${id}`, { method: 'DELETE' });
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete notification.');
    }
  };

  const handleMarkAll = async () => {
    setActionError(null);
    setBusyAction('read-all');
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' });
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to mark all as read.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleClearRead = async () => {
    setActionError(null);
    setBusyAction('clear-read');
    try {
      await apiRequest('/api/notifications/clear-read', { method: 'DELETE' });
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to clear read notifications.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestLiveAlert = async () => {
    setActionError(null);
    setBusyAction('test-live');
    try {
      await webPush.sendTestPush();
      await onRefresh();
      if (!wsConnected && onLocalTestNotification) {
        onLocalTestNotification({
          id: `local_${Date.now()}`,
          user_id: user.id,
          category: user.role === 'rider' ? 'RIDER' : 'ACCOUNT',
          title: `Live Alert Verified · ${new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })}`,
          message: 'On-screen live pop-up and feed sync verified.',
          link_tab: 'notifications',
          link_ref_id: null,
          is_read: false,
          created_at: new Date().toISOString(),
        });
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to fire test alert.');
    } finally {
      setBusyAction(null);
    }
  };

  const iconForCategory = (cat: string) => {
    if (cat === 'REWARDS') return Sparkles;
    if (cat === 'PROMOTIONS') return Tag;
    if (cat === 'ACCOUNT') return UserCheck;
    if (cat === 'RIDER') return Bike;
    return Package;
  };

  const liveClockLabel = new Date(nowTick).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  const lastHeartbeatLabel = lastEventAt
    ? formatRelativeAge(lastEventAt, nowTick)
    : wsConnected
      ? 'Active'
      : 'Syncing';

  return (
    <div className="mx-auto max-w-4xl px-4 pb-24 pt-6 sm:px-6 lg:pb-12">
      {/* Top Header & Live 24/7 Stream Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-3xl font-extrabold text-white">
              Live Notifications Centre
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                wsConnected
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              <Radio className={`h-3 w-3 ${wsConnected ? 'animate-pulse' : ''}`} />
              <span>{wsConnected ? '24/7 Live Stream' : 'Reconnecting'}</span>
            </span>
          </div>
          <p className="mt-1.5 text-xs text-stone-400 tabular-nums">
            {totalUnread > 0 ? `${totalUnread} unread alert${totalUnread === 1 ? '' : 's'}` : 'All caught up'}
            {' · '}
            Last signal: {lastHeartbeatLabel}
            {' · '}
            Clock: {liveClockLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleSound}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#181614] px-3 text-xs font-semibold text-stone-200 hover:border-amber-500/40 cursor-pointer whitespace-nowrap"
          >
            {soundEnabled ? (
              <Volume2 className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 text-stone-500" />
            )}
            <span>{soundEnabled ? 'Chime On' : 'Muted'}</span>
          </button>

          {webPush.supported && (
            <button
              type="button"
              onClick={toggleDesktopAlwaysPop}
              title="Show native browser pop-ups even while actively browsing this tab"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#181614] px-3 text-xs font-semibold text-stone-200 hover:border-amber-500/40 cursor-pointer whitespace-nowrap"
            >
              <Monitor
                className={`h-3.5 w-3.5 ${desktopAlwaysPop ? 'text-emerald-400' : 'text-stone-500'}`}
              />
              <span>{desktopAlwaysPop ? 'Always Pop OS' : 'Background OS'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={busyAction !== null || totalUnread === 0}
            onClick={handleMarkAll}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#181614] px-3 text-xs font-semibold text-stone-200 hover:border-amber-500/40 disabled:opacity-45 cursor-pointer whitespace-nowrap"
          >
            <CheckCheck className="h-3.5 w-3.5 text-amber-400" />
            <span>Mark all read</span>
          </button>

          {readOwnedCount > 0 && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleClearRead}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#181614] px-3 text-xs font-semibold text-stone-300 hover:border-red-500/40 hover:text-red-300 disabled:opacity-45 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear read ({readOwnedCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* Native Device Push & Instant Live Test Bar */}
      <div className="mt-5 rounded-2xl border border-white/[0.08] bg-[#161412] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400 shrink-0">
              <BellRing className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white">
                Instant Live Screen Pop-Ups &amp; Device Push
              </p>
              <p className="mt-0.5 text-xs text-stone-400">
                {!webPush.supported
                  ? 'In-app WebSocket live pop-ups and audio chime alerts are active 24/7.'
                  : webPush.subscribed
                    ? `Active on this device (${webPush.deviceCount} linked) · Pop-ups fire live on screen and in background.`
                    : webPush.permission === 'denied'
                      ? 'Browser permission blocked — allow notifications in your site settings to receive background OS alerts. In-app live pop-ups remain active.'
                      : 'Enable OS push notifications to get order milestones, rider arrivals, and approvals even when the tab is minimized.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <PWAInstallButton compact />

            <button
              type="button"
              disabled={busyAction === 'test-live' || webPush.busy}
              onClick={handleTestLiveAlert}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-3.5 text-xs font-extrabold text-[#12100E] hover:brightness-105 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{busyAction === 'test-live' ? 'Sending...' : 'Test Live Pop-Up'}</span>
            </button>

            {webPush.supported && (
              webPush.subscribed ? (
                <button
                  type="button"
                  disabled={webPush.busy}
                  onClick={() => void webPush.disablePush()}
                  className="inline-flex min-h-[38px] items-center rounded-xl border border-white/10 bg-[#12100E] px-3 text-xs font-semibold text-stone-300 hover:border-white/25 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  Pause OS Push
                </button>
              ) : (
                <button
                  type="button"
                  disabled={webPush.busy || webPush.permission === 'denied'}
                  onClick={() => void webPush.enablePush()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 text-xs font-bold text-amber-300 hover:bg-amber-500/20 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <BellRing className="h-3.5 w-3.5" />
                  <span>{webPush.busy ? 'Activating...' : 'Enable OS Push'}</span>
                </button>
              )
            )}
          </div>
        </div>

        {webPush.error && (
          <p role="alert" className="mt-2.5 text-xs font-medium text-red-300">
            {webPush.error}
          </p>
        )}
        {webPush.lastTestMessage && (
          <p className="mt-2.5 text-xs font-medium text-emerald-300">
            {webPush.lastTestMessage}
          </p>
        )}
      </div>

      {/* Search & Unread Filter Row */}
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search order #, rider update, message, or alert..."
            aria-label="Search notifications"
            className="w-full rounded-xl border border-white/[0.08] bg-[#161412] py-2.5 pl-10 pr-9 text-xs text-white placeholder:text-stone-500 focus:border-amber-500/50 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-stone-400 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setUnreadOnly((prev) => !prev)}
          className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl border px-3.5 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 ${
            unreadOnly
              ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
              : 'border-white/[0.08] bg-[#161412] text-stone-300 hover:border-white/20'
          }`}
        >
          <span>Unread Only</span>
          <span className="rounded-md bg-white/[0.08] px-1.5 py-0.5 text-[10px] tabular-nums">
            {totalUnread}
          </span>
        </button>
      </div>

      {/* Category Filter Row */}
      <div className="mt-3 flex gap-2 overflow-x-auto pb-2 no-scrollbar">
        {CATEGORIES.map((cat) => {
          const unread = unreadByCat(cat);
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setFilterCat(cat)}
              className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                filterCat === cat
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-[#12100E]'
                  : 'border border-white/[0.08] bg-[#181614] text-stone-300 hover:border-white/25'
              }`}
            >
              <span>{cat === 'ALL' ? 'All Alerts' : cat.charAt(0) + cat.slice(1).toLowerCase()}</span>
              {unread > 0 && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                    filterCat === cat ? 'bg-[#12100E] text-amber-400' : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {unread}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {actionError && (
        <div
          role="alert"
          className="mt-4 rounded-2xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-200"
        >
          {actionError}
        </div>
      )}

      {groupedSections.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-white/[0.08] bg-[#181614] p-10 text-center">
          <Bell className="mx-auto h-8 w-8 text-stone-500" />
          <p className="mt-3 text-sm font-semibold text-stone-300">
            {unreadOnly || searchQuery
              ? 'No matching notifications found.'
              : 'No notifications in this category yet.'}
          </p>
          {(unreadOnly || searchQuery || filterCat !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setFilterCat('ALL');
                setUnreadOnly(false);
                setSearchQuery('');
              }}
              className="mt-4 rounded-xl border border-white/10 bg-[#12100E] px-4 py-2 text-xs font-semibold text-amber-300 hover:border-amber-500/40 cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>
      ) : (
        <div className="mt-5 space-y-6">
          {groupedSections.map((section) => (
            <section key={section.label} aria-label={section.label}>
              <div className="mb-2.5 flex items-center justify-between px-1">
                <h2 className="text-[11px] font-bold uppercase tracking-widest text-stone-400">
                  {section.label}
                </h2>
                <span className="text-[11px] text-stone-500 tabular-nums">
                  {section.items.length} alert{section.items.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="space-y-3">
                {section.items.map((n) => {
                  const Icon = iconForCategory(n.category);
                  const canDelete = Boolean(n.user_id);
                  const hasDeepLink = Boolean(
                    n.link_tab && (SAFE_TABS as readonly string[]).includes(n.link_tab)
                  );
                  const relativeTime = formatRelativeAge(n.created_at, nowTick);
                  const exactTime = formatExactTimestamp(n.created_at);

                  return (
                    <div
                      key={n.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => void handleOpenNotification(n)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          void handleOpenNotification(n);
                        }
                      }}
                      className={`group rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                        n.is_read
                          ? 'border-white/[0.06] bg-[#161412] hover:border-white/15'
                          : 'border-amber-500/40 bg-[#1D1914] hover:border-amber-500/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3.5 min-w-0 flex-1">
                          <span
                            className={`mt-0.5 flex h-10 w-10 items-center justify-center rounded-xl shrink-0 ${
                              n.is_read
                                ? 'bg-[#24201C] text-stone-400'
                                : 'bg-amber-500/15 text-amber-400'
                            }`}
                          >
                            <Icon className="h-5 w-5" />
                          </span>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                              <span className="font-bold uppercase tracking-wider text-amber-400">
                                {n.category}
                              </span>
                              {!n.is_read && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-300">
                                  NEW
                                </span>
                              )}
                              <span className="text-stone-500">·</span>
                              <span className="inline-flex items-center gap-1 font-semibold text-stone-300 tabular-nums">
                                <Clock className="h-3 w-3 text-stone-500" />
                                {relativeTime}
                              </span>
                              {exactTime && (
                                <>
                                  <span className="text-stone-600">·</span>
                                  <span className="text-stone-500 tabular-nums">{exactTime}</span>
                                </>
                              )}
                            </div>

                            <h3 className="mt-1 text-sm font-bold text-white">{n.title}</h3>
                            <p className="mt-1 text-xs leading-relaxed text-stone-300">
                              {n.message}
                            </p>

                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                              {hasDeepLink ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-400 group-hover:text-amber-300">
                                  <span>{resolveActionLabel(n.link_tab, n.category)}</span>
                                  <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                                </span>
                              ) : (
                                <span className="text-[11px] text-stone-500">BellisTrips Alert</span>
                              )}

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={(e) => void handleToggleRead(e, n)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#12100E] px-2.5 py-1 text-[10px] font-semibold text-stone-300 hover:border-amber-500/40 hover:text-white cursor-pointer whitespace-nowrap"
                                >
                                  <Check className="h-3 w-3 text-emerald-400" />
                                  <span>{n.is_read ? 'Mark unread' : 'Mark read'}</span>
                                </button>

                                {canDelete && (
                                  <button
                                    type="button"
                                    onClick={(e) => void handleDeleteOne(e, n.id)}
                                    aria-label="Delete notification"
                                    className="rounded-lg p-1.5 text-stone-500 hover:bg-red-500/10 hover:text-red-300 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
