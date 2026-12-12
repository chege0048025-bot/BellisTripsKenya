import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  MapPin,
  Navigation,
  PackageCheck,
  Phone,
  Power,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Star,
  Truck,
  Wallet,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { AuthorizedDocPreview } from '../components/AuthorizedDocPreview';
import { VerifiedPaymentAlert } from '../components/VerifiedPaymentAlert';
import { useWebPush } from '../hooks/useWebPush';
import type {
  AuthUser,
  RiderAvailabilitySlot,
  RiderDashboardData,
  RiderDelivery,
} from '../types/bellis';

interface RiderDashboardPageProps {
  user: AuthUser | null;
  campusZones: string[];
  refreshTick: number;
  onRequireAuth: () => void;
  onOpenRecruitment: () => void;
  onToast: (msg: string) => void;
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export const RiderDashboardPage: React.FC<RiderDashboardPageProps> = ({
  user,
  campusZones,
  refreshTick,
  onRequireAuth,
  onOpenRecruitment,
  onToast,
}) => {
  const [data, setData] = useState<RiderDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [gateError, setGateError] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<
    'operations' | 'history' | 'earnings' | 'performance' | 'notifications' | 'settings'
  >('operations');

  const [nowMs, setNowMs] = useState(() => Date.now());
  const webPush = useWebPush(user?.id ?? null);
  const [togglingOnline, setTogglingOnline] = useState(false);
  const [busyDeliveryId, setBusyDeliveryId] = useState<string | null>(null);
  const [decliningId, setDecliningId] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState('');
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [proofNotes, setProofNotes] = useState<Record<string, string>>({});

  const [appealingIncidentId, setAppealingIncidentId] = useState<string | null>(null);
  const [appealText, setAppealText] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  // Availability / settings state
  const [prefZone, setPrefZone] = useState('');
  const [prefTransport, setPrefTransport] = useState('');
  const [availSlots, setAvailSlots] = useState<RiderAvailabilitySlot[]>([]);

  const loadDashboard = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setGateError(null);
    try {
      const res = await apiRequest<RiderDashboardData>('/api/rider/dashboard');
      setData(res);
      setPrefZone(res.profile.campus_zone);
      setPrefTransport(res.profile.transport_mode);
      setAvailSlots(
        res.availability.length > 0
          ? res.availability
          : DAYS.map((d) => ({
              day_of_week: d,
              morning: false,
              afternoon: true,
              evening: true,
              flexible: true,
            }))
      );
    } catch (err) {
      setData(null);
      setGateError(
        err instanceof Error
          ? err.message
          : 'Rider Dashboard access is unlocked once your application is approved.'
      );
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, refreshTick]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 pb-24 pt-12 text-center sm:px-6">
        <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-10 space-y-4">
          <Truck className="mx-auto h-10 w-10 text-amber-400" />
          <h1 className="font-display text-2xl font-extrabold text-white">
            BellisTrips Rider Hub
          </h1>
          <p className="text-sm text-stone-400">
            Sign in with your approved BellisTrips Rider account to go online and manage campus deliveries.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="min-h-[44px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-6 text-sm font-extrabold text-[#12100E] cursor-pointer"
          >
            Sign In
          </button>
        </div>
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm text-stone-400">
        Loading Rider Operational Dashboard...
      </div>
    );
  }

  if (gateError || !data) {
    return (
      <div className="mx-auto max-w-2xl px-4 pb-24 pt-12 text-center sm:px-6">
        <div className="rounded-3xl border border-amber-500/30 bg-[#181614] p-8 space-y-4">
          <ShieldCheck className="mx-auto h-10 w-10 text-amber-400" />
          <h1 className="font-display text-2xl font-extrabold text-white">
            Rider Dashboard Locked
          </h1>
          <p className="text-sm text-stone-300 leading-relaxed">
            {gateError ||
              'Your Rider Dashboard unlocks once an administrator reviews and approves your BellisTrips rider application.'}
          </p>
          <button
            type="button"
            onClick={onOpenRecruitment}
            className="min-h-[44px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-6 text-xs font-extrabold text-[#12100E] cursor-pointer"
          >
            Go to Rider Recruitment &amp; Tracker
          </button>
        </div>
      </div>
    );
  }

  const { profile, deliveries, earnings, reviews, incidents, notifications } = data;
  const offers = deliveries.filter((d) => d.assignment_status === 'OFFERED');
  const activeDeliveries = deliveries.filter((d) =>
    ['ACCEPTED', 'ARRIVED_PICKUP', 'PICKED_UP', 'ON_THE_WAY'].includes(d.assignment_status)
  );
  const historyDeliveries = deliveries.filter((d) =>
    ['DELIVERED', 'DECLINED', 'TIMED_OUT', 'CANCELLED'].includes(d.assignment_status)
  );
  const unreadNotifs = notifications.filter((n) => !n.is_read).length;

  const handleToggleOnline = async () => {
    setTogglingOnline(true);
    try {
      const res = await apiRequest<{ is_online: boolean; availability_mode: string }>(
        '/api/rider/status',
        {
          method: 'PATCH',
          body: JSON.stringify({ isOnline: !profile.is_online }),
        }
      );
      onToast(
        res.is_online
          ? 'You are now ONLINE for dispatch offers.'
          : 'You are now OFFLINE.'
      );
      await loadDashboard();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to switch online status.');
    } finally {
      setTogglingOnline(false);
    }
  };

  const handleOfferResponse = async (
    deliveryId: string,
    action: 'ACCEPT' | 'DECLINE'
  ) => {
    setBusyDeliveryId(deliveryId);
    try {
      await apiRequest(`/api/rider/deliveries/${deliveryId}/respond`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          ...(action === 'DECLINE' ? { reason: declineReason || 'Schedule conflict' } : {}),
        }),
      });
      setDecliningId(null);
      setDeclineReason('');
      onToast(
        action === 'ACCEPT'
          ? 'Delivery accepted! Head to pickup location.'
          : 'Offer declined and returned for dispatch reassignment.'
      );
      await loadDashboard();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update delivery offer.');
    } finally {
      setBusyDeliveryId(null);
    }
  };

  const handleAdvanceStage = async (
    delivery: RiderDelivery,
    stage: 'ARRIVED_PICKUP' | 'PICKED_UP' | 'ON_THE_WAY' | 'DELIVERED'
  ) => {
    setBusyDeliveryId(delivery.id);
    try {
      await apiRequest(`/api/rider/deliveries/${delivery.id}/stage`, {
        method: 'POST',
        body: JSON.stringify({
          stage,
          otpCode: stage === 'DELIVERED' ? otpInputs[delivery.id] || '' : undefined,
          proofNote: proofNotes[delivery.id] || '',
        }),
      });
      onToast(
        stage === 'DELIVERED'
          ? `Delivery confirmed! +KSh ${delivery.rider_earning_amount} added to pending earnings.`
          : `Delivery updated: ${stage.replace(/_/g, ' ')}`
      );
      await loadDashboard();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update delivery stage.');
    } finally {
      setBusyDeliveryId(null);
    }
  };

  const handleSubmitAppeal = async (incidentId: string) => {
    if (appealText.trim().length < 5) {
      onToast('Write at least 5 characters explaining your appeal.');
      return;
    }
    setBusyAction(true);
    try {
      await apiRequest(`/api/rider/incidents/${incidentId}/appeal`, {
        method: 'POST',
        body: JSON.stringify({ appealText }),
      });
      setAppealingIncidentId(null);
      setAppealText('');
      onToast('Appeal submitted to BellisTrips administration.');
      await loadDashboard();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to submit appeal.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleMarkNotificationsRead = async () => {
    try {
      await apiRequest('/api/rider/notifications/read-all', { method: 'POST' });
      await loadDashboard();
    } catch {
      // ignore
    }
  };

  const handleSaveAvailability = async () => {
    setBusyAction(true);
    try {
      await apiRequest('/api/rider/availability', {
        method: 'PATCH',
        body: JSON.stringify({
          preferredZone: prefZone,
          transportMode: prefTransport,
          availability: availSlots.map((a) => ({
            dayOfWeek: a.day_of_week,
            morning: a.morning,
            afternoon: a.afternoon,
            evening: a.evening,
            flexible: a.flexible,
          })),
        }),
      });
      onToast('Zone, transport, and weekly availability updated.');
      await loadDashboard();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update availability.');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:pb-12 space-y-6">
      {/* Rider Operational Header Card */}
      <section className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {profile.profile_photo_url ? (
              <AuthorizedDocPreview
                docUrl={profile.profile_photo_url}
                variant="avatar"
                alt={profile.preferred_name}
                className="h-14 w-14 rounded-2xl shrink-0"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500 text-lg font-extrabold text-[#12100E] shrink-0">
                {profile.preferred_name.slice(0, 1).toUpperCase()}
              </div>
            )}

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white truncate">
                  {profile.preferred_name}
                </h1>
                <span className="font-mono text-xs font-bold text-amber-400">
                  {profile.rider_code}
                </span>
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                  <ShieldCheck className="h-3 w-3" />
                  {profile.verification_status}
                </span>
              </div>
              <p className="mt-1 text-xs text-stone-400 truncate">
                {profile.campus_zone} · {profile.transport_mode} · Status:{' '}
                <strong
                  className={
                    profile.account_status === 'ACTIVE' ? 'text-emerald-400' : 'text-red-400'
                  }
                >
                  {profile.account_status}
                </strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={loadDashboard}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-xs font-semibold text-stone-200 hover:border-amber-500/40 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5 text-amber-400" />
              Sync
            </button>
            <button
              type="button"
              disabled={togglingOnline || profile.account_status !== 'ACTIVE'}
              onClick={handleToggleOnline}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 text-xs font-extrabold transition-all cursor-pointer disabled:opacity-45 ${
                profile.is_online
                  ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'bg-gradient-to-r from-amber-500 to-orange-500 text-[#12100E]'
              }`}
            >
              <Power className="h-4 w-4" />
              <span>
                {profile.is_online
                  ? `ONLINE (${profile.availability_mode.replace(/_/g, ' ')})`
                  : 'GO ONLINE'}
              </span>
            </button>
          </div>
        </div>

        {profile.account_status !== 'ACTIVE' && (
          <div className="mt-4 rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-200 flex items-start gap-2.5">
            <ShieldAlert className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-red-300">
                Rider Dispatch Paused ({profile.account_status})
              </p>
              <p className="mt-0.5">
                {profile.suspension_reason || 'Contact BellisTrips operations for account details.'} You can still view earnings and appeal notices under Performance &amp; Appeals.
              </p>
            </div>
          </div>
        )}
      </section>

      <VerifiedPaymentAlert audience="rider" />

      {/* Auditable Rider Earnings & Performance KPIs */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[
          {
            label: "Today's Earnings",
            value: `KSh ${earnings.todayKsh}`,
            sub: `${earnings.todayDeliveries} drops today`,
          },
          {
            label: 'Weekly Earnings',
            value: `KSh ${earnings.weeklyKsh}`,
            sub: `Monthly: KSh ${earnings.monthlyKsh}`,
          },
          {
            label: 'Completed Drops',
            value: String(profile.completed_deliveries),
            sub: `${profile.completion_rate ?? 100}% completion`,
          },
          {
            label: 'Rider Rating',
            value: `${Number(profile.rating_avg || 5).toFixed(1)} / 5`,
            sub: `${profile.rating_count} ratings · ${profile.punctuality_rate ?? 100}% on-time`,
          },
          {
            label: 'Awaiting Payout',
            value: `KSh ${earnings.pendingKsh + earnings.approvedKsh}`,
            sub: `Paid: KSh ${earnings.paidKsh}`,
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-2xl border border-white/[0.08] bg-[#181614] p-4 space-y-1"
          >
            <p className="text-[11px] font-medium text-stone-400">{kpi.label}</p>
            <p className="font-display text-lg sm:text-xl font-extrabold text-white tabular-nums">
              {kpi.value}
            </p>
            <p className="text-[11px] text-amber-400/90 tabular-nums">{kpi.sub}</p>
          </div>
        ))}
      </section>

      {/* Dashboard Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/[0.08] pb-3">
        {(
          [
            ['operations', `Deliveries (${offers.length + activeDeliveries.length})`],
            ['history', `History (${historyDeliveries.length})`],
            ['earnings', 'Earnings Ledger'],
            ['performance', `Performance & Appeals (${incidents.length})`],
            ['notifications', `Alerts (${unreadNotifs})`],
            ['settings', 'Schedule & Support'],
          ] as Array<[typeof subTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`min-h-[40px] rounded-xl px-4 text-xs font-bold cursor-pointer whitespace-nowrap ${
              subTab === id
                ? 'bg-amber-500 text-[#12100E]'
                : 'border border-white/10 bg-[#181614] text-stone-300 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: OPERATIONS */}
      {subTab === 'operations' && (
        <div className="space-y-6">
          {/* Incoming Offers with Countdown Timer */}
          {offers.map((offer) => {
            const secsLeft = Math.max(
              0,
              Math.floor((new Date(offer.offer_expires_at).getTime() - nowMs) / 1000)
            );
            const mins = Math.floor(secsLeft / 60);
            const remSecs = String(secsLeft % 60).padStart(2, '0');
            return (
              <div
                key={offer.id}
                className="rounded-3xl border border-amber-500/45 bg-[#1B1712] p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="font-mono text-xs font-bold text-amber-400">
                      NEW DELIVERY OFFER · {offer.order_number}
                    </span>
                    <h2 className="mt-1 font-display text-xl font-extrabold text-white">
                      Payout: KSh {offer.rider_earning_amount}
                    </h2>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 font-mono text-xs font-bold text-amber-300 tabular-nums">
                    <Clock className="h-3.5 w-3.5" />
                    {mins}:{remSecs} remaining
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-white/[0.08] bg-[#12100E] p-3">
                    <p className="text-stone-400">Pickup Location</p>
                    <p className="mt-1 font-bold text-white">{offer.pickup_location}</p>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-[#12100E] p-3">
                    <p className="text-stone-400">Delivery Destination</p>
                    <p className="mt-1 font-bold text-white">
                      {offer.delivery_destination}
                      {offer.distance_km ? ` (${offer.distance_km} km)` : ''}
                    </p>
                  </div>
                </div>

                {decliningId === offer.id ? (
                  <div className="space-y-3 rounded-2xl border border-white/10 bg-[#12100E] p-4">
                    <p className="text-xs font-bold text-stone-200">
                      Reason for declining (helps dispatch assign another rider cleanly):
                    </p>
                    <input
                      type="text"
                      value={declineReason}
                      onChange={(e) => setDeclineReason(e.target.value)}
                      placeholder="e.g. In class until 3 PM, far from Njokerio"
                      className="w-full min-h-[40px] rounded-xl border border-white/10 bg-[#181614] px-3 text-xs text-white focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyDeliveryId === offer.id}
                        onClick={() => handleOfferResponse(offer.id, 'DECLINE')}
                        className="min-h-[40px] rounded-xl bg-red-500 px-4 text-xs font-bold text-white cursor-pointer"
                      >
                        Confirm Decline
                      </button>
                      <button
                        type="button"
                        onClick={() => setDecliningId(null)}
                        className="min-h-[40px] rounded-xl border border-white/10 px-4 text-xs text-stone-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={busyDeliveryId === offer.id || secsLeft === 0}
                      onClick={() => handleOfferResponse(offer.id, 'ACCEPT')}
                      className="min-h-[44px] flex-1 sm:flex-initial rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-400 px-6 text-xs font-extrabold text-[#0E0D0C] cursor-pointer disabled:opacity-50"
                    >
                      Accept Delivery
                    </button>
                    <button
                      type="button"
                      disabled={busyDeliveryId === offer.id}
                      onClick={() => setDecliningId(offer.id)}
                      className="min-h-[44px] rounded-xl border border-red-500/35 bg-red-500/10 px-5 text-xs font-bold text-red-300 cursor-pointer"
                    >
                      Decline Offer
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {/* Active Deliveries */}
          {activeDeliveries.length > 0 ? (
            activeDeliveries.map((del) => {
              const nextMap: Record<
                string,
                { stage: 'ARRIVED_PICKUP' | 'PICKED_UP' | 'ON_THE_WAY' | 'DELIVERED'; label: string }
              > = {
                ACCEPTED: { stage: 'ARRIVED_PICKUP', label: 'Mark Arrived at Pickup' },
                ARRIVED_PICKUP: { stage: 'PICKED_UP', label: 'Confirm Order Picked Up' },
                PICKED_UP: { stage: 'ON_THE_WAY', label: 'Start On the Way to Customer' },
                ON_THE_WAY: { stage: 'DELIVERED', label: 'Verify 4-Digit OTP & Complete' },
              };
              const nextAction = nextMap[del.assignment_status];

              return (
                <div
                  key={del.id}
                  className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span className="font-mono text-xs font-bold text-amber-400">
                        {del.order_number} · {del.order_type?.toUpperCase()}
                      </span>
                      <h2 className="mt-1 font-display text-lg font-extrabold text-white">
                        Stage: {del.assignment_status.replace(/_/g, ' ')}
                      </h2>
                    </div>
                    <span className="rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 tabular-nums">
                      Your Payout: KSh {del.rider_earning_amount}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-2xl border border-white/[0.06] bg-[#12100E] p-3.5 space-y-1">
                      <p className="text-stone-400 flex items-center gap-1.5">
                        <Navigation className="h-3.5 w-3.5 text-amber-400" />
                        Pickup
                      </p>
                      <p className="font-bold text-white">{del.pickup_location}</p>
                    </div>
                    <div className="rounded-2xl border border-white/[0.06] bg-[#12100E] p-3.5 space-y-1">
                      <p className="text-stone-400 flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-amber-400" />
                        Drop-off Destination
                      </p>
                      <p className="font-bold text-white">{del.delivery_destination}</p>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-white/[0.06] bg-[#12100E] p-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-stone-400">
                        Customer: <strong className="text-white">{del.customer_name}</strong> ·{' '}
                        {del.payment_method === 'CASH_ON_DELIVERY'
                          ? 'Collect Cash on Delivery'
                          : 'Paid / Verified via M-Pesa'}
                      </p>
                    </div>
                    {del.customer_phone && (
                      <a
                        href={`tel:${del.customer_phone}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/15 px-3 py-1.5 font-mono font-bold text-amber-300"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        {del.customer_phone}
                      </a>
                    )}
                  </div>

                  {del.assignment_status === 'ON_THE_WAY' && (
                    <div className="rounded-2xl border border-amber-500/35 bg-[#12100E] p-4 space-y-3">
                      <p className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                        <KeyRound className="h-4 w-4" />
                        Customer 4-Digit Delivery Confirmation OTP Required
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={otpInputs[del.id] || ''}
                          onChange={(e) =>
                            setOtpInputs((prev) => ({
                              ...prev,
                              [del.id]: e.target.value.replace(/\D/g, '').slice(0, 4),
                            }))
                          }
                          placeholder="Enter 4-digit customer OTP"
                          className="min-h-[44px] rounded-xl border border-white/15 bg-[#181614] px-3.5 font-mono text-base font-bold tracking-widest text-white focus:border-amber-500 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={proofNotes[del.id] || ''}
                          onChange={(e) =>
                            setProofNotes((prev) => ({ ...prev, [del.id]: e.target.value }))
                          }
                          placeholder="Optional handoff note (e.g. Left at Gate B desk)"
                          className="min-h-[44px] rounded-xl border border-white/10 bg-[#181614] px-3.5 text-xs text-white focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {nextAction && (
                    <button
                      type="button"
                      disabled={busyDeliveryId === del.id}
                      onClick={() => handleAdvanceStage(del, nextAction.stage)}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-6 text-xs font-extrabold text-[#12100E] cursor-pointer disabled:opacity-50"
                    >
                      <PackageCheck className="h-4 w-4" />
                      {busyDeliveryId === del.id ? 'Updating...' : nextAction.label}
                    </button>
                  )}
                </div>
              );
            })
          ) : offers.length === 0 ? (
            <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-10 text-center space-y-3">
              <Truck className="mx-auto h-9 w-9 text-stone-500" />
              <h2 className="font-display text-lg font-bold text-white">
                {profile.is_online
                  ? 'Online & Ready for Campus Dispatch'
                  : 'Currently Offline'}
              </h2>
              <p className="mx-auto max-w-md text-xs text-stone-400">
                {profile.is_online
                  ? 'New delivery offers assigned by BellisTrips dispatch appear immediately above with a countdown timer.'
                  : 'Switch Online at the top right whenever you are ready to receive delivery requests.'}
              </p>
            </div>
          ) : null}
        </div>
      )}

      {/* TAB 2: HISTORY */}
      {subTab === 'history' && (
        <div className="space-y-3">
          {historyDeliveries.length === 0 ? (
            <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-10 text-center text-xs text-stone-400">
              No past delivery assignments yet.
            </div>
          ) : (
            historyDeliveries.map((del) => (
              <div
                key={del.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#181614] p-4 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-amber-400">{del.order_number}</span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                        del.assignment_status === 'DELIVERED'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-stone-700/40 text-stone-300'
                      }`}
                    >
                      {del.assignment_status}
                    </span>
                  </div>
                  <p className="text-stone-300">
                    {del.pickup_location} → {del.delivery_destination}
                  </p>
                  <p className="text-[11px] text-stone-500">
                    {new Date(del.delivered_at || del.offered_at).toLocaleString()}
                    {del.decline_reason ? ` · Note: ${del.decline_reason}` : ''}
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <p className="font-bold text-white">KSh {del.rider_earning_amount}</p>
                  <p className="text-[11px] text-stone-400">Rider delivery payout</p>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: AUDITED RIDER EARNINGS LEDGER */}
      {subTab === 'earnings' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              ['Pending Review', `KSh ${earnings.pendingKsh}`, 'text-amber-300'],
              ['Approved Payouts', `KSh ${earnings.approvedKsh}`, 'text-blue-300'],
              ['Paid Out (M-Pesa)', `KSh ${earnings.paidKsh}`, 'text-emerald-300'],
              ['Lifetime Rider Earnings', `KSh ${earnings.lifetimeKsh}`, 'text-white'],
            ].map(([label, val, color]) => (
              <div
                key={label}
                className="rounded-2xl border border-white/[0.08] bg-[#181614] p-4"
              >
                <p className="text-[11px] text-stone-400">{label}</p>
                <p className={`mt-1 font-display text-xl font-extrabold tabular-nums ${color}`}>
                  {val}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-3">
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Wallet className="h-4 w-4 text-amber-400" />
              Rider Earnings &amp; Payout Ledger
            </h2>
            {earnings.transactions.length === 0 ? (
              <p className="text-xs text-stone-400 py-4">
                Complete your first OTP-verified delivery to see payout ledger entries here.
              </p>
            ) : (
              <div className="space-y-2.5 text-xs">
                {earnings.transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-[#12100E] p-3.5"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-amber-400">
                          {tx.reference_code}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                            tx.status === 'PAID'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : tx.status === 'APPROVED'
                                ? 'bg-blue-500/15 text-blue-300'
                                : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {tx.status}
                        </span>
                      </div>
                      <p className="mt-1 text-stone-300">{tx.notes}</p>
                      <p className="mt-0.5 text-[11px] text-stone-500">
                        {new Date(tx.created_at).toLocaleString()}
                        {tx.payment_reference ? ` · Paid Ref: ${tx.payment_reference}` : ''}
                      </p>
                    </div>
                    <span className="font-display text-base font-extrabold text-white tabular-nums">
                      +KSh {tx.amount_ksh}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: PERFORMANCE & APPEALS */}
      {subTab === 'performance' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 space-y-4">
            <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-3">
              <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Award className="h-4 w-4 text-amber-400" />
                Operational Reliability Metrics
              </h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-[#12100E] p-3">
                  <p className="text-stone-400">Completion Rate</p>
                  <p className="mt-1 text-lg font-extrabold text-white">
                    {profile.completion_rate ?? 100}%
                  </p>
                </div>
                <div className="rounded-xl bg-[#12100E] p-3">
                  <p className="text-stone-400">Punctuality Rate</p>
                  <p className="mt-1 text-lg font-extrabold text-white">
                    {profile.punctuality_rate ?? 100}%
                  </p>
                </div>
                <div className="rounded-xl bg-[#12100E] p-3">
                  <p className="text-stone-400">Accepted / Declined</p>
                  <p className="mt-1 text-lg font-extrabold text-white">
                    {profile.accepted_assignments} / {profile.declined_assignments}
                  </p>
                </div>
                <div className="rounded-xl bg-[#12100E] p-3">
                  <p className="text-stone-400">Active Warnings</p>
                  <p className="mt-1 text-lg font-extrabold text-white">
                    {profile.warnings_count}
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-stone-400">
                Note: Declining an offer when unavailable during lectures is tracked transparently and never triggers an automatic penalty.
              </p>
            </div>

            <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Star className="h-4 w-4 text-amber-400" />
                Recent Customer Feedback ({reviews.length})
              </h3>
              {reviews.length === 0 ? (
                <p className="text-xs text-stone-400">No customer rider ratings yet.</p>
              ) : (
                reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="rounded-xl border border-white/[0.06] bg-[#12100E] p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">{rev.customer_name}</span>
                      <span className="font-mono font-bold text-amber-400">
                        {rev.rating}.0 ★
                      </span>
                    </div>
                    {rev.comment && <p className="text-stone-300">{rev.comment}</p>}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-6 rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-4">
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              Accountability Notices, Incidents &amp; Appeals
            </h2>
            {incidents.length === 0 ? (
              <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-6 text-center text-xs text-emerald-300">
                Clean record — no warnings or compliance incidents on your rider profile.
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                {incidents.map((inc) => (
                  <div
                    key={inc.id}
                    className="rounded-2xl border border-white/[0.08] bg-[#12100E] p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-white">{inc.title}</span>
                      <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                        {inc.status}
                      </span>
                    </div>
                    <p className="text-stone-300">{inc.documented_reason}</p>
                    {inc.rider_appeal_text && (
                      <p className="rounded-xl bg-[#181614] p-2.5 text-stone-300">
                        <strong className="text-amber-300">Your Appeal:</strong>{' '}
                        {inc.rider_appeal_text}
                      </p>
                    )}
                    {inc.resolution_notes && (
                      <p className="rounded-xl bg-emerald-500/10 p-2.5 text-emerald-200">
                        <strong className="text-emerald-300">Resolution:</strong>{' '}
                        {inc.resolution_notes}
                      </p>
                    )}

                    {inc.status === 'OPEN' && (
                      <>
                        {appealingIncidentId === inc.id ? (
                          <div className="space-y-2 pt-1">
                            <textarea
                              rows={2}
                              value={appealText}
                              onChange={(e) => setAppealText(e.target.value)}
                              placeholder="Explain context or submit an appeal to administration..."
                              className="w-full rounded-xl border border-white/10 bg-[#181614] p-2.5 text-xs text-white focus:outline-none"
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => handleSubmitAppeal(inc.id)}
                                className="min-h-[36px] rounded-lg bg-amber-500 px-3 font-bold text-[#12100E] cursor-pointer"
                              >
                                Submit Appeal
                              </button>
                              <button
                                type="button"
                                onClick={() => setAppealingIncidentId(null)}
                                className="min-h-[36px] rounded-lg border border-white/10 px-3 text-stone-300 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setAppealingIncidentId(inc.id);
                              setAppealText('');
                            }}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 font-bold text-amber-300 cursor-pointer"
                          >
                            Submit Appeal / Explanation
                          </button>
                        )}
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: NOTIFICATIONS */}
      {subTab === 'notifications' && (
        <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Bell className="h-4 w-4 text-amber-400" />
              Rider Operational Alerts
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {webPush.supported && (
                webPush.subscribed ? (
                  <button
                    type="button"
                    disabled={webPush.busy}
                    onClick={() => void webPush.sendTestPush().then(loadDashboard)}
                    className="rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 cursor-pointer"
                  >
                    Push Active · Test Alert
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={webPush.busy || webPush.permission === 'denied'}
                    onClick={() => void webPush.enablePush()}
                    className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-[#12100E] cursor-pointer"
                  >
                    {webPush.busy ? 'Enabling...' : 'Enable Device Push'}
                  </button>
                )
              )}
              {unreadNotifs > 0 && (
                <button
                  type="button"
                  onClick={handleMarkNotificationsRead}
                  className="text-xs font-bold text-amber-400 hover:underline cursor-pointer"
                >
                  Mark all read
                </button>
              )}
            </div>
          </div>
          {(webPush.error || webPush.lastTestMessage) && (
            <p className={`text-xs font-medium ${webPush.error ? 'text-red-300' : 'text-emerald-300'}`}>
              {webPush.error || webPush.lastTestMessage}
            </p>
          )}
          {notifications.length === 0 ? (
            <p className="text-xs text-stone-400">No rider notifications yet.</p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`rounded-2xl border p-3.5 ${
                    n.is_read
                      ? 'border-white/[0.06] bg-[#12100E]'
                      : 'border-amber-500/35 bg-amber-500/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-white">{n.title}</p>
                    <span className="text-[11px] text-stone-500">
                      {new Date(n.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 text-stone-300">{n.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 6: PROFILE, AVAILABILITY SETTINGS & SUPPORT */}
      {subTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-white">
                Zone, Transport &amp; Weekly Availability
              </h2>
              <span className="inline-flex items-center gap-1 text-[11px] text-stone-400">
                <Lock className="h-3.5 w-3.5 text-amber-400" />
                Verified ID Locked
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-stone-300 font-semibold mb-1.5">
                  Preferred Delivery Zone
                </label>
                <select
                  value={prefZone}
                  onChange={(e) => setPrefZone(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-white/10 bg-[#12100E] px-3 text-white focus:outline-none"
                >
                  {campusZones.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-stone-300 font-semibold mb-1.5">
                  Primary Transport Mode
                </label>
                <select
                  value={prefTransport}
                  onChange={(e) => setPrefTransport(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-white/10 bg-[#12100E] px-3 text-white focus:outline-none"
                >
                  <option value="Walking deliveries">Walking deliveries</option>
                  <option value="Bicycle deliveries">Bicycle deliveries</option>
                  <option value="Motorcycle deliveries (licensed & insured)">
                    Motorcycle deliveries (licensed &amp; insured)
                  </option>
                  <option value="Other approved transport">Other approved transport</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#12100E]">
              <table className="w-full min-w-[420px] text-left text-xs">
                <thead className="border-b border-white/[0.08] text-stone-400">
                  <tr>
                    <th className="p-2.5">Day</th>
                    <th className="p-2.5 text-center">Morning</th>
                    <th className="p-2.5 text-center">Afternoon</th>
                    <th className="p-2.5 text-center">Evening</th>
                    <th className="p-2.5 text-center">Flexible</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {availSlots.map((slot) => (
                    <tr key={slot.day_of_week}>
                      <td className="p-2.5 font-semibold text-white">{slot.day_of_week}</td>
                      {(['morning', 'afternoon', 'evening', 'flexible'] as const).map((period) => (
                        <td key={period} className="p-1.5 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              setAvailSlots((prev) =>
                                prev.map((r) =>
                                  r.day_of_week === slot.day_of_week
                                    ? { ...r, [period]: !r[period] }
                                    : r
                                )
                              )
                            }
                            className={`inline-flex h-7 w-10 items-center justify-center rounded-lg border cursor-pointer ${
                              slot[period]
                                ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                                : 'border-white/10 bg-[#181614] text-stone-500'
                            }`}
                          >
                            {slot[period] ? <Check className="h-3.5 w-3.5" /> : '—'}
                          </button>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <button
              type="button"
              disabled={busyAction}
              onClick={handleSaveAvailability}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-5 text-xs font-extrabold text-[#12100E] cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" />
              {busyAction ? 'Saving...' : 'Save Availability Settings'}
            </button>
          </div>

          <div className="lg:col-span-5 rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-4">
            <h2 className="font-display text-base font-bold text-white">
              Rider Dispatch Support
            </h2>
            <p className="text-xs text-stone-300 leading-relaxed">
              Stuck at a hostel gate, customer unreachable, or need urgent reassignment? Call BellisTrips campus dispatch directly:
            </p>
            <a
              href="tel:0748088655"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 font-mono text-sm font-bold text-amber-300"
            >
              <Phone className="h-4 w-4" />
              0748 088 655
            </a>
            <div className="rounded-2xl border border-white/[0.06] bg-[#12100E] p-4 space-y-1.5 text-xs text-stone-400">
              <p className="font-bold text-white">Locked Verified Details</p>
              <p>Legal Name: {profile.full_name}</p>
              <p>Verification Status: {profile.verification_status}</p>
              <p className="text-[11px] text-stone-500">
                To change legal name or national ID details, contact administration for re-verification.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
