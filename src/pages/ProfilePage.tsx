import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BellRing,
  Bike,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  Eye,
  EyeOff,
  Gift,
  Heart,
  HelpCircle,
  KeyRound,
  LogOut,
  MapPin,
  Plus,
  ReceiptText,
  Send,
  ShieldCheck,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { FaqAccordion } from '../components/FaqAccordion';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ViralReferralCard } from '../components/ViralReferralCard';
import { useWebPush } from '../hooks/useWebPush';
import type {
  AppTab,
  AuthUser,
  PricingConfig,
  PromoCode,
  SavedLocation,
  WalletSummary,
} from '../types/bellis';

interface ProfilePageProps {
  user: AuthUser | null;
  wallet?: WalletSummary;
  promoCodes?: PromoCode[];
  pricingConfig?: PricingConfig;
  campusZones: string[];
  favouriteCount?: number;
  savedLocations: SavedLocation[];
  onProfileUpdated: (user: AuthUser) => void;
  onLocationsUpdated: (locations: SavedLocation[]) => void;
  onNavigate: (tab: AppTab) => void;
  onApplyPromoCode?: (code: string) => void;
  onCelebration?: () => void;
  onLogout: () => void;
  onRequireAuth: () => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  user,
  wallet,
  promoCodes = [],
  pricingConfig,
  campusZones,
  favouriteCount = 0,
  savedLocations,
  onProfileUpdated,
  onLocationsUpdated,
  onNavigate,
  onApplyPromoCode,
  onCelebration,
  onLogout,
  onRequireAuth,
}) => {
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [campusLocation, setCampusLocation] = useState(user?.campus_location ?? campusZones[0] ?? '');
  const [paymentPref, setPaymentPref] = useState<'MPESA' | 'CASH_ON_DELIVERY'>('MPESA');
  const [notifPrefs, setNotifPrefs] = useState({ orders: true, rewards: true, promotions: true });
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const [locLabel, setLocLabel] = useState('');
  const [locZone, setLocZone] = useState(campusZones[0] ?? '');
  const [locDetails, setLocDetails] = useState('');
  const [locationError, setLocationError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [securityBusy, setSecurityBusy] = useState(false);
  const [securityMessage, setSecurityMessage] = useState<string | null>(null);
  const [securityError, setSecurityError] = useState<string | null>(null);
  const webPush = useWebPush(user?.id ?? null);

  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setPhone(user.phone);
    setCampusLocation(user.campus_location);
    apiRequest<{
      paymentPref: 'MPESA' | 'CASH_ON_DELIVERY';
      notificationPrefs: { orders?: boolean; rewards?: boolean; promotions?: boolean };
    }>('/api/profile')
      .then((res) => {
        setPaymentPref(res.paymentPref);
        setNotifPrefs({
          orders: Boolean(res.notificationPrefs.orders ?? true),
          rewards: Boolean(res.notificationPrefs.rewards ?? true),
          promotions: Boolean(res.notificationPrefs.promotions ?? true),
        });
      })
      .catch(() => {});
  }, [user]);

  if (!user) {
    return (
      <div className="mx-auto max-w-5xl px-4 pb-24 pt-10 space-y-8 sm:px-6 lg:pb-12">
        <div className="rounded-3xl border border-white/[0.08] bg-[#161412] p-10 text-center">
          <User className="mx-auto h-10 w-10 text-amber-400" />
          <h1 className="mt-4 font-display text-2xl font-extrabold text-white">
            Your BellisTrips Profile
          </h1>
          <p className="mt-2 text-sm text-stone-400 max-w-lg mx-auto">
            Save hostel drop-off spots, share your Friend Pass code, manage preferences, and access live campus support.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onRequireAuth}
              className="rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-6 py-3 text-sm font-extrabold text-[#12100E] cursor-pointer"
            >
              Sign In / Register
            </button>
            <PWAInstallButton />
          </div>
        </div>

        <ViralReferralCard
          user={null}
          promoCodes={promoCodes}
          variant="profile"
          onRequireAuth={onRequireAuth}
          onApplyInstantCode={onApplyPromoCode}
          onCelebration={onCelebration}
        />

        <FaqAccordion
          pricingConfig={pricingConfig}
          onNavigate={onNavigate}
          showHelpLink
        />
      </div>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMessage(null);
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          phone,
          campusLocation,
          paymentPref,
          notificationPrefs: notifPrefs,
        }),
      });
      onProfileUpdated(res.user);
      setSaveMessage('Your profile has been updated successfully.');
    } catch (err) {
      setSaveMessage(err instanceof Error ? err.message : 'Unable to save profile.');
    }
  };

  const handleAddLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocationError(null);
    try {
      const res = await apiRequest<{ locations: SavedLocation[] }>('/api/profile/locations', {
        method: 'POST',
        body: JSON.stringify({ label: locLabel, campusZone: locZone, details: locDetails }),
      });
      onLocationsUpdated(res.locations);
      setLocLabel('');
      setLocDetails('');
    } catch (err) {
      setLocationError(err instanceof Error ? err.message : 'Unable to save location.');
    }
  };

  const handleDeleteLocation = async (id: string) => {
    setLocationError(null);
    try {
      const res = await apiRequest<{ locations: SavedLocation[] }>(`/api/profile/locations/${id}`, {
        method: 'DELETE',
      });
      onLocationsUpdated(res.locations);
    } catch (err) {
      setLocationError(err instanceof Error ? err.message : 'Unable to delete location.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecurityMessage(null);
    setSecurityError(null);
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setSecurityError('New password must be 8+ characters with at least one letter and one number.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setSecurityError('New password and confirmation do not match.');
      return;
    }
    setSecurityBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; revokedOtherSessions: number }>(
        '/api/auth/change-password',
        {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword }),
        }
      );
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setShowPasswords(false);
      setSecurityMessage(
        res.revokedOtherSessions > 0
          ? `Password updated and ${res.revokedOtherSessions} other active session(s) signed out.`
          : 'Password updated securely.'
      );
    } catch (err) {
      setSecurityError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleSignOutOtherDevices = async () => {
    setSecurityMessage(null);
    setSecurityError(null);
    setSecurityBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; revokedCount: number }>(
        '/api/auth/logout-other-sessions',
        { method: 'POST' }
      );
      setSecurityMessage(
        res.revokedCount > 0
          ? `Signed out ${res.revokedCount} other device session(s). This session stays active.`
          : 'No other active sessions found — only this device is signed in.'
      );
    } catch (err) {
      setSecurityError(err instanceof Error ? err.message : 'Could not revoke other sessions.');
    } finally {
      setSecurityBusy(false);
    }
  };

  const isStaff =
    user.email.trim().toLowerCase() === 'simonkaranjac@gmail.com' &&
    user.role !== 'customer' &&
    user.role !== 'rider';
  const isApprovedRider = user.role === 'rider';

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6 lg:pb-12 space-y-8">
      {/* Profile Identity Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="flex items-center gap-3.5">
          <div
            className="flex h-14 w-14 items-center justify-center rounded-2xl text-xl font-extrabold text-[#12100E]"
            style={{ backgroundColor: user.avatar_color || '#F59E0B' }}
          >
            {user.name.slice(0, 1).toUpperCase()}
          </div>
          <div>
            <h1 className="font-display text-2xl font-extrabold text-white">{user.name}</h1>
            <p className="text-xs text-stone-400">
              {user.email} · Account:{' '}
              <span className="text-stone-200 font-semibold">
                {user.role === 'rider' || user.account_type === 'rider'
                  ? 'Rider / Runner'
                  : 'Client'}
              </span>{' '}
              · Role: <span className="text-amber-400 font-semibold">{user.role}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <PWAInstallButton compact />
          {isApprovedRider && (
            <button
              type="button"
              onClick={() => onNavigate('rider_dashboard')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-extrabold text-[#12100E] cursor-pointer"
            >
              <Bike className="h-4 w-4" />
              <span>Open Rider Dashboard</span>
            </button>
          )}
          {isStaff && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-extrabold text-[#12100E] cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Open Admin Console</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#181614] px-4 py-2.5 text-xs font-semibold text-stone-200 hover:border-red-500/40 hover:text-red-300 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Dedicated App Workspace Navigation Grid */}
      <section aria-label="Account sections">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {(
            [
              { tab: 'orders', label: 'My Orders', sub: 'Track & OTP', icon: ReceiptText },
              { tab: 'payments', label: 'Payments', sub: 'Equity & M-Pesa', icon: CreditCard },
              { tab: 'rewards', label: 'Rewards', sub: 'Points & Vouchers', icon: Gift },
              {
                tab: 'favourites',
                label: 'Favourites',
                sub: favouriteCount > 0 ? `${favouriteCount} saved meals` : 'Saved dishes',
                icon: Heart,
              },
              { tab: 'planner', label: 'Meal Planner', sub: 'Weekly Meals', icon: CalendarDays },
              { tab: 'group', label: 'Group Order', sub: 'Split Basket', icon: Users },
              { tab: 'notifications', label: 'Push & Alerts', sub: 'Live Updates', icon: Bell },
              { tab: 'help', label: 'Help & FAQs', sub: 'Support & Rules', icon: HelpCircle },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.tab}
                type="button"
                onClick={() => onNavigate(item.tab)}
                className="flex min-h-[56px] items-center gap-2.5 rounded-2xl border border-white/[0.08] bg-[#161412] px-3.5 py-2.5 text-left hover:border-amber-500/40 transition-colors cursor-pointer"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/12 text-amber-400 shrink-0">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-bold text-white truncate">{item.label}</span>
                  <span className="block text-[11px] text-stone-400 truncate">{item.sub}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Dedicated Section: Personal Referral & Friend Pass */}
      <ViralReferralCard
        user={user}
        wallet={wallet}
        promoCodes={promoCodes}
        variant="profile"
        onRequireAuth={onRequireAuth}
        onOpenRewards={() => onNavigate('rewards')}
        onApplyInstantCode={onApplyPromoCode}
        onCelebration={onCelebration}
      />

      {/* Dedicated Shortcuts: Verified Payments & Rider Operations */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex items-center justify-between gap-4 rounded-3xl border border-white/[0.08] bg-[#161412] p-5">
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/12 text-amber-400 shrink-0">
              <CreditCard className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base font-extrabold text-white">
                Verified Payment Channels
              </h2>
              <p className="text-xs text-stone-400 truncate">
                Equity Bank 290404 · Lipa na M-Pesa Paybill 247247 (Acc 290404)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('payments')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#1B1815] px-3.5 text-xs font-semibold text-amber-400 hover:border-amber-500/40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Open Payments</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 rounded-3xl border border-white/[0.08] bg-[#161412] p-5">
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/12 text-amber-400 shrink-0">
              <Bike className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base font-extrabold text-white">
                {isApprovedRider ? 'Approved Rider Account' : 'BellisTrips Riders & Runners'}
              </h2>
              <p className="text-xs text-stone-400 truncate">
                {isApprovedRider
                  ? 'Manage live offers, OTP handovers & weekly payouts.'
                  : 'Deliver around Egerton & Njoro or track your application.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(isApprovedRider ? 'rider_dashboard' : 'riders')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#1B1815] px-3.5 text-xs font-semibold text-amber-400 hover:border-amber-500/40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{isApprovedRider ? 'Rider Hub' : 'Rider Portal'}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Account Settings + Saved Locations */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-6 space-y-4 rounded-3xl border border-white/[0.08] bg-[#161412] p-5 sm:p-6"
        >
          <h2 className="font-display text-lg font-extrabold text-white">Account &amp; Preferences</h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="prof-name" className="block text-xs font-medium text-stone-300">
                Full Name
              </label>
              <input
                id="prof-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="prof-phone" className="block text-xs font-medium text-stone-300">
                Phone Number
              </label>
              <input
                id="prof-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="prof-campus" className="block text-xs font-medium text-stone-300">
                Default Campus Zone
              </label>
              <select
                id="prof-campus"
                value={campusLocation}
                onChange={(e) => setCampusLocation(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
              >
                {campusZones.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="prof-pay" className="block text-xs font-medium text-stone-300">
                Preferred Payment
              </label>
              <select
                id="prof-pay"
                value={paymentPref}
                onChange={(e) => setPaymentPref(e.target.value as 'MPESA' | 'CASH_ON_DELIVERY')}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
              >
                <option value="MPESA">M-Pesa Express</option>
                <option value="CASH_ON_DELIVERY">Cash on Delivery</option>
              </select>
            </div>
          </div>

          {/* Device Web Push Subscription Toggle */}
          <div className="space-y-2.5 border-t border-white/[0.08] pt-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-start gap-2.5 min-w-0">
                <BellRing className="mt-0.5 h-4 w-4 text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <p id="prof-webpush-label" className="text-xs font-bold text-white">
                    Web Push &amp; Browser Alerts
                  </p>
                  <p className="mt-0.5 text-[11px] text-stone-400 leading-relaxed">
                    {!webPush.supported
                      ? 'Browser push unsupported here — live in-app updates remain active.'
                      : webPush.permission === 'denied'
                        ? 'Blocked in browser site settings — allow notifications in your browser bar to turn this on.'
                        : webPush.subscribed
                          ? webPush.channelMode === 'web_push'
                            ? `Subscribed (${webPush.deviceCount} device${webPush.deviceCount === 1 ? '' : 's'} linked · encrypted W3C Web Push + live alerts).`
                            : 'Active via Browser Notifications + live WebSocket alerts (zero external keys needed).'
                          : 'Off — enable instant browser alerts for order status, OTP handovers, and rewards.'}
                  </p>
                </div>
              </div>

              {webPush.supported && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={webPush.subscribed}
                  aria-labelledby="prof-webpush-label"
                  disabled={webPush.busy || (webPush.permission === 'denied' && !webPush.subscribed)}
                  onClick={() => void webPush.togglePush()}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-end shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  <span
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      webPush.subscribed ? 'bg-amber-500' : 'bg-stone-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4.5 w-4.5 rounded-full bg-[#12100E] transition-transform ${
                        webPush.subscribed ? 'translate-x-5.5' : 'translate-x-1'
                      }`}
                    />
                  </span>
                </button>
              )}
            </div>

            {webPush.subscribed && (
              <div className="flex flex-wrap items-center justify-between gap-2 pl-6.5">
                <span className="text-[11px] text-emerald-400 font-medium">
                  Receiving alerts on this browser
                </span>
                <button
                  type="button"
                  disabled={webPush.busy}
                  onClick={() => void webPush.sendTestPush()}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 text-[11px] font-bold text-amber-300 hover:bg-amber-500/20 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="h-3 w-3" />
                  <span>{webPush.busy ? 'Sending...' : 'Send Test Alert'}</span>
                </button>
              </div>
            )}

            {webPush.error && (
              <p role="alert" className="pl-6.5 text-[11px] font-medium text-red-300">
                {webPush.error}
              </p>
            )}
            {webPush.lastTestMessage && (
              <p className="pl-6.5 text-[11px] font-medium text-emerald-300">
                {webPush.lastTestMessage}
              </p>
            )}
          </div>

          <div className="space-y-2 border-t border-white/[0.06] pt-3">
            <p className="text-xs font-semibold text-stone-300">Notification Categories</p>
            <div className="flex flex-wrap gap-4 text-xs text-stone-300">
              {(
                [
                  ['orders', 'Order Status Alerts'],
                  ['rewards', 'Reward Approvals'],
                  ['promotions', 'Campus Deals'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifPrefs[key]}
                    onChange={(e) => setNotifPrefs((prev) => ({ ...prev, [key]: e.target.checked }))}
                    className="h-4 w-4 accent-amber-500 rounded"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>

          {saveMessage && (
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              {saveMessage}
            </p>
          )}

          <button
            type="submit"
            className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-sm font-extrabold text-[#12100E] cursor-pointer"
          >
            Save Profile Changes
          </button>
        </form>

        {/* Saved Campus Locations */}
        <div className="lg:col-span-6 space-y-4 rounded-3xl border border-white/[0.08] bg-[#161412] p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <MapPin className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-lg font-extrabold text-white">Saved Campus Drop-off Spots</h2>
          </div>

          <div className="space-y-2.5">
            {savedLocations.length === 0 ? (
              <p className="text-xs text-stone-500">No saved drop-off spots yet.</p>
            ) : (
              savedLocations.map((loc) => (
                <div
                  key={loc.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-[#12100E] p-3.5"
                >
                  <div>
                    <p className="text-sm font-bold text-white">{loc.label}</p>
                    <p className="text-xs text-stone-400">
                      {loc.campus_zone} · {loc.details}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteLocation(loc.id)}
                    aria-label={`Delete ${loc.label}`}
                    className="rounded-lg p-1.5 text-stone-500 hover:bg-red-500/10 hover:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleAddLocation} className="space-y-2.5 border-t border-white/[0.08] pt-4">
            <p className="text-xs font-bold text-stone-300">Add New Location</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                required
                value={locLabel}
                onChange={(e) => setLocLabel(e.target.value)}
                placeholder="Label (e.g., Hollywood Room 12)"
                className="rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
              />
              <select
                value={locZone}
                onChange={(e) => setLocZone(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
              >
                {campusZones.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={locDetails}
                onChange={(e) => setLocDetails(e.target.value)}
                placeholder="Block & Room (e.g., Block B, Room 14)"
                className="flex-1 rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 text-xs font-bold text-amber-300 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </div>
            {locationError && (
              <p role="alert" className="text-xs font-medium text-red-300">
                {locationError}
              </p>
            )}
          </form>
        </div>
      </div>

      {/* Account Security & Password Controls */}
      <section className="rounded-3xl border border-white/[0.08] bg-[#161412] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <KeyRound className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-extrabold text-white">
                Account Security &amp; Password
              </h2>
              <p className="text-xs text-stone-400">
                Change your password or revoke sessions on any lost or shared phone.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={securityBusy}
            onClick={handleSignOutOtherDevices}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-xs font-semibold text-stone-200 hover:border-amber-500/40 disabled:opacity-50 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5 text-amber-400" />
            <span>Sign Out Other Devices</span>
          </button>
        </div>

        <form onSubmit={handleChangePassword} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="sec-cur-pw" className="block text-xs font-medium text-stone-300">
              Current Password
            </label>
            <input
              id="sec-cur-pw"
              type={showPasswords ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password"
              className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="sec-new-pw" className="block text-xs font-medium text-stone-300">
              New Password
            </label>
            <input
              id="sec-new-pw"
              type={showPasswords ? 'text' : 'password'}
              autoComplete="new-password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="8+ chars, letters & numbers"
              className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="sec-confirm-pw" className="block text-xs font-medium text-stone-300">
              Confirm New Password
            </label>
            <input
              id="sec-confirm-pw"
              type={showPasswords ? 'text' : 'password'}
              autoComplete="new-password"
              required
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              placeholder="Repeat new password"
              className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => setShowPasswords((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-400 hover:text-white cursor-pointer"
            >
              {showPasswords ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              <span>{showPasswords ? 'Hide passwords' : 'Show passwords'}</span>
            </button>

            <button
              type="submit"
              disabled={securityBusy}
              className="min-h-[40px] rounded-xl bg-amber-500 px-5 text-xs font-extrabold text-[#12100E] hover:brightness-105 disabled:opacity-50 cursor-pointer"
            >
              {securityBusy ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>

        {securityError && (
          <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {securityError}
          </p>
        )}
        {securityMessage && (
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{securityMessage}</span>
          </p>
        )}
      </section>

      {/* Interactive FAQ Accordion for Delivery Policies & Verified Payments */}
      <FaqAccordion
        pricingConfig={pricingConfig}
        onNavigate={onNavigate}
        showHelpLink
      />
    </div>
  );
};
