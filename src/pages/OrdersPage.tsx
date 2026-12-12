import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileDown,
  KeyRound,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  ShoppingBag,
  Star,
  Truck,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { VerifiedPaymentAlert } from '../components/VerifiedPaymentAlert';
import type { AuthUser, Meal, OrderRecord } from '../types/bellis';
import { downloadOrderReceiptPdf } from '../utils/pdfReceipt';
import { formatDateTimeSafe, formatRating, formatTimeSafe } from '../utils/safeFormat';

interface OrdersPageProps {
  user: AuthUser | null;
  orders: OrderRecord[];
  meals: Meal[];
  onRefreshOrders: () => void;
  onReorderMeals: (order: OrderRecord) => void;
  onRequireAuth: () => void;
  onBrowseFood: () => void;
}

const ORDER_STEPS = [
  'ORDER_RECEIVED',
  'AWAITING_CONFIRMATION',
  'CONFIRMED',
  'PREPARING',
  'READY_FOR_PICKUP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

const STATUS_LABELS: Record<string, string> = {
  ORDER_RECEIVED: 'Order Received',
  AWAITING_CONFIRMATION: 'Awaiting Confirm',
  CONFIRMED: 'Confirmed',
  PREPARING: 'Preparing',
  READY_FOR_PICKUP: 'Ready for Rider',
  OUT_FOR_DELIVERY: 'On the Way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export const OrdersPage: React.FC<OrdersPageProps> = ({
  user,
  orders,
  meals,
  onRefreshOrders,
  onReorderMeals,
  onRequireAuth,
  onBrowseFood,
}) => {
  const [filterMode, setFilterMode] = useState<'active' | 'history'>('active');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [ratingDrafts, setRatingDrafts] = useState<
    Record<string, { score: number; comment: string; busy: boolean; error?: string }>
  >({});

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 pb-24 pt-12 text-center sm:px-6">
        <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-10">
          <Package className="mx-auto h-10 w-10 text-amber-400" />
          <h1 className="mt-4 font-display text-2xl font-extrabold text-white">
            Sign in to track your orders
          </h1>
          <p className="mt-2 text-sm text-stone-400">
            Follow live courier progress from kitchen prep to your campus gate, view receipts, and reorder favourites in one tap.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="mt-6 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-6 py-3 text-sm font-extrabold text-[#12100E] cursor-pointer"
          >
            Sign In / Create Account
          </button>
        </div>
      </div>
    );
  }

  const activeOrders = orders.filter(
    (o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED'
  );
  const historyOrders = orders.filter(
    (o) => o.status === 'DELIVERED' || o.status === 'CANCELLED'
  );
  const displayed = filterMode === 'active' ? activeOrders : historyOrders;

  const handleCancelOrder = async (orderId: string) => {
    setBusyOrderId(orderId);
    setActionMsg(null);
    try {
      await apiRequest(`/api/orders/${orderId}/cancel`, { method: 'POST' });
      setActionMsg('Order cancelled before preparation.');
      onRefreshOrders();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Unable to cancel order.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleSubmitRiderRating = async (orderId: string) => {
    const draft = ratingDrafts[orderId] ?? { score: 5, comment: '', busy: false };
    setRatingDrafts((prev) => ({
      ...prev,
      [orderId]: { ...draft, busy: true, error: undefined },
    }));
    try {
      await apiRequest(`/api/orders/${orderId}/rate-rider`, {
        method: 'POST',
        body: JSON.stringify({ rating: draft.score, comment: draft.comment }),
      });
      setActionMsg('Thank you! Your rider rating has been recorded.');
      onRefreshOrders();
    } catch (err) {
      setRatingDrafts((prev) => ({
        ...prev,
        [orderId]: {
          ...draft,
          busy: false,
          error: err instanceof Error ? err.message : 'Could not submit rating.',
        },
      }));
    }
  };

  const handleDownloadReceipt = (order: OrderRecord) => {
    setDownloadingId(order.id);
    setActionMsg(null);
    try {
      const filename = downloadOrderReceiptPdf(order, user);
      setActionMsg(`Downloaded official PDF receipt: ${filename}`);
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Unable to generate PDF receipt.');
    } finally {
      window.setTimeout(() => {
        setDownloadingId((curr) => (curr === order.id ? null : curr));
      }, 450);
    }
  };

  const mealById = new Map(meals.map((m) => [m.id, m]));

  return (
    <div className="mx-auto max-w-5xl px-4 pb-24 pt-6 sm:px-6 lg:pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-white">Orders &amp; Live Tracking</h1>
          <p className="mt-1 text-sm text-stone-400">
            Real-time order milestones, campus delivery receipts, and one-tap reordering.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefreshOrders}
          className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#181614] px-3.5 py-2 text-xs font-semibold text-stone-200 hover:border-amber-500/40 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5 text-amber-400" />
          Refresh Status
        </button>
      </div>

      {/* Mode Tabs */}
      <div className="mt-5 grid grid-cols-2 gap-2 rounded-2xl border border-white/[0.08] bg-[#181614] p-1.5 max-w-sm">
        <button
          type="button"
          onClick={() => setFilterMode('active')}
          className={`min-h-[40px] rounded-xl text-xs font-bold transition-all cursor-pointer tabular-nums ${
            filterMode === 'active'
              ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-[#12100E]'
              : 'text-stone-300 hover:text-white'
          }`}
        >
          Active ({activeOrders.length})
        </button>
        <button
          type="button"
          onClick={() => setFilterMode('history')}
          className={`min-h-[40px] rounded-xl text-xs font-bold transition-all cursor-pointer tabular-nums ${
            filterMode === 'history'
              ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-[#12100E]'
              : 'text-stone-300 hover:text-white'
          }`}
        >
          Past Orders ({historyOrders.length})
        </button>
      </div>

      <VerifiedPaymentAlert audience="client" compact className="mt-4" />

      {actionMsg && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          {actionMsg}
        </div>
      )}

      {displayed.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-white/[0.08] bg-[#181614] p-12 text-center">
          <ShoppingBag className="mx-auto h-9 w-9 text-stone-500" />
          <h2 className="mt-3 font-display text-lg font-bold text-white">
            {filterMode === 'active' ? 'No active orders right now' : 'No completed orders yet'}
          </h2>
          <p className="mt-1 text-sm text-stone-400">
            Order a hot Kenyan meal or schedule a campus errand to track it live here.
          </p>
          <button
            type="button"
            onClick={onBrowseFood}
            className="mt-5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-2.5 text-xs font-extrabold text-[#12100E] cursor-pointer"
          >
            Explore Food Menu
          </button>
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          {displayed.map((order) => {
            const stepIndex = ORDER_STEPS.indexOf(order.status);
            const isCancelled = order.status === 'CANCELLED';
            const isDelivered = order.status === 'DELIVERED';
            const canCancel =
              order.status === 'ORDER_RECEIVED' || order.status === 'AWAITING_CONFIRMATION';
            const isExpanded = expandedId === order.id;

            const reorderableCount =
              order.order_type === 'food'
                ? order.items.filter((i) => mealById.get(i.mealId)?.is_available).length
                : 0;

            return (
              <article
                key={order.id}
                className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-sm font-bold text-amber-400 tabular-nums">
                        {order.order_number}
                      </span>
                      <span
                        className={`rounded-lg px-2.5 py-0.5 text-[11px] font-bold ${
                          isCancelled
                            ? 'bg-red-500/15 text-red-300'
                            : isDelivered
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {STATUS_LABELS[order.status] ?? order.status}
                      </span>
                      <span className="text-xs text-stone-400">
                        {order.order_type === 'food'
                          ? 'Food Delivery'
                          : order.order_type === 'errand'
                            ? 'Campus Errand'
                            : 'Shop Pickup'}
                      </span>
                    </div>
                    <p className="mt-1.5 flex items-center gap-1.5 text-xs text-stone-300">
                      <MapPin className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      <span>{order.delivery_location}</span>
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-stone-500">
                      <Clock className="h-3 w-3 shrink-0" />
                      <span>Placed {formatDateTimeSafe(order.created_at)}</span>
                    </p>
                  </div>

                  <div className="text-right tabular-nums">
                    <p className="text-lg font-extrabold text-white">KSh {order.total_amount}</p>
                    <p className="text-[11px] text-stone-400">
                      {order.payment_method === 'MPESA' ? 'M-Pesa' : 'Cash on Delivery'} · {order.payment_status}
                    </p>
                  </div>
                </div>

                {/* Live Progress Stepper */}
                {!isCancelled && (
                  <div className="mt-5 overflow-x-auto pb-2 no-scrollbar">
                    <div className="flex min-w-[540px] items-center justify-between gap-2">
                      {ORDER_STEPS.map((step, idx) => {
                        const completed = stepIndex >= idx;
                        const current = stepIndex === idx;
                        return (
                          <div key={step} className="flex flex-1 flex-col items-center text-center">
                            <div className="flex w-full items-center">
                              <div
                                className={`h-0.5 flex-1 ${
                                  idx === 0
                                    ? 'bg-transparent'
                                    : completed
                                      ? 'bg-amber-500'
                                      : 'bg-white/10'
                                }`}
                              />
                              <span
                                className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold shrink-0 ${
                                  current
                                    ? 'bg-amber-500 text-[#12100E] ring-4 ring-amber-500/20'
                                    : completed
                                      ? 'bg-emerald-500 text-[#12100E]'
                                      : 'bg-[#26221E] text-stone-500'
                                }`}
                              >
                                {completed ? <CheckCircle2 className="h-3.5 w-3.5" /> : idx + 1}
                              </span>
                              <div
                                className={`h-0.5 flex-1 ${
                                  idx === ORDER_STEPS.length - 1
                                    ? 'bg-transparent'
                                    : stepIndex > idx
                                      ? 'bg-amber-500'
                                      : 'bg-white/10'
                                }`}
                              />
                            </div>
                            <span
                              className={`mt-1.5 text-[10px] leading-tight ${
                                current
                                  ? 'font-bold text-amber-300'
                                  : completed
                                    ? 'text-stone-300'
                                    : 'text-stone-500'
                              }`}
                            >
                              {STATUS_LABELS[step]}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Items Summary */}
                {order.order_type === 'food' && order.items.length > 0 && (
                  <div className="mt-4 space-y-2 border-t border-white/[0.06] pt-4">
                    {order.items.map((item, idx) => (
                      <div
                        key={`${item.mealId}-${idx}`}
                        className="flex items-center justify-between text-xs text-stone-200"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={item.imageUrl}
                            alt={item.mealName}
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.visibility = 'hidden';
                            }}
                            className="h-9 w-9 rounded-lg object-cover shrink-0 bg-[#25211D]"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-white truncate">
                              {item.quantity}x {item.mealName}
                            </p>
                            <p className="text-[11px] text-stone-400 truncate">
                              {item.sizeLabel}
                              {item.addonLabels.length > 0 ? ` · ${item.addonLabels.join(', ')}` : ''}
                            </p>
                          </div>
                        </div>
                        <span className="font-semibold text-stone-200 tabular-nums shrink-0">
                          KSh {item.lineTotal}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {order.errand_details && (
                  <div className="mt-4 rounded-2xl border border-white/[0.06] bg-[#13110F] p-3.5 text-xs space-y-1">
                    <p className="text-stone-200 font-semibold">
                      Pickup: <span className="text-amber-300">{order.errand_details.pickupLocation}</span>
                    </p>
                    <p className="text-stone-300">{order.errand_details.itemDescription}</p>
                    <p className="text-stone-500">
                      Window: {order.errand_details.scheduledTime}
                      {order.errand_details.instructions ? ` · ${order.errand_details.instructions}` : ''}
                    </p>
                  </div>
                )}

                {/* Assigned Rider & 4-Digit Delivery Confirmation OTP */}
                {(order.assigned_rider || (!isDelivered && !isCancelled && order.delivery_otp_plain)) && (
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {order.assigned_rider && (
                      <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#12100E] p-3.5 text-xs">
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                            Assigned Rider
                          </p>
                          <p className="mt-0.5 font-bold text-white truncate">
                            {order.assigned_rider.preferred_name}{' '}
                            <span className="font-mono text-[11px] text-stone-400">
                              ({order.assigned_rider.rider_code})
                            </span>
                          </p>
                          <p className="mt-0.5 text-[11px] text-stone-400">
                            {order.assigned_rider.transport_mode} · ★{' '}
                            {formatRating(order.assigned_rider.rating_avg)}
                            {order.delivery_assignment_status ? ` · ${order.delivery_assignment_status}` : ''}
                          </p>
                        </div>
                        <a
                          href={`tel:${order.assigned_rider.phone}`}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/15 px-3 py-2 text-[11px] font-bold text-amber-300 hover:bg-amber-500/25 shrink-0"
                        >
                          <Phone className="h-3.5 w-3.5" />
                          Call Rider
                        </a>
                      </div>
                    )}

                    {!isDelivered && !isCancelled && order.delivery_otp_plain && (
                      <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs">
                        <div>
                          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                            <KeyRound className="h-3.5 w-3.5" />
                            Delivery Confirmation OTP
                          </p>
                          <p className="mt-0.5 text-[11px] text-stone-300">
                            Share this 4-digit code with your rider only when handing over your order.
                          </p>
                        </div>
                        <span className="rounded-xl border border-amber-400/40 bg-[#12100E] px-3 py-2 font-mono text-lg font-extrabold tracking-widest text-amber-300 tabular-nums shrink-0">
                          {order.delivery_otp_plain}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Inline Post-Delivery Rider Rating */}
                {isDelivered && order.assigned_rider && !order.has_rated_rider && (
                  <div className="mt-4 rounded-2xl border border-white/[0.08] bg-[#12100E] p-4 text-xs space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-white">
                        Rate {order.assigned_rider.preferred_name}&apos;s Delivery
                      </p>
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((star) => {
                          const currentScore = ratingDrafts[order.id]?.score ?? 5;
                          return (
                            <button
                              key={star}
                              type="button"
                              aria-label={`Rate ${star} stars`}
                              onClick={() =>
                                setRatingDrafts((prev) => ({
                                  ...prev,
                                  [order.id]: {
                                    score: star,
                                    comment: prev[order.id]?.comment ?? '',
                                    busy: false,
                                  },
                                }))
                              }
                              className="p-0.5 cursor-pointer"
                            >
                              <Star
                                className={`h-4.5 w-4.5 ${
                                  star <= currentScore
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-stone-600'
                                }`}
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={ratingDrafts[order.id]?.comment ?? ''}
                        onChange={(e) =>
                          setRatingDrafts((prev) => ({
                            ...prev,
                            [order.id]: {
                              score: prev[order.id]?.score ?? 5,
                              comment: e.target.value,
                              busy: false,
                            },
                          }))
                        }
                        placeholder="Optional feedback on speed & service..."
                        className="flex-1 min-w-[200px] rounded-xl border border-white/10 bg-[#181614] px-3 py-2 text-xs text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={ratingDrafts[order.id]?.busy}
                        onClick={() => handleSubmitRiderRating(order.id)}
                        className="rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-extrabold text-[#12100E] hover:brightness-105 disabled:opacity-50 cursor-pointer"
                      >
                        {ratingDrafts[order.id]?.busy ? 'Saving...' : 'Submit Rider Rating'}
                      </button>
                    </div>
                    {ratingDrafts[order.id]?.error && (
                      <p className="text-[11px] text-red-300">{ratingDrafts[order.id]?.error}</p>
                    )}
                  </div>
                )}

                {isDelivered && order.assigned_rider && order.has_rated_rider && (
                  <p className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Rider rated for this delivery
                  </p>
                )}

                {/* Actions + Expand Receipt */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3.5">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : order.id)}
                    className="text-xs font-semibold text-stone-300 hover:text-amber-400 cursor-pointer"
                  >
                    {isExpanded ? 'Hide Receipt & Timeline' : 'View Receipt & Timeline'}
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    {canCancel && (
                      <button
                        type="button"
                        disabled={busyOrderId === order.id}
                        onClick={() => handleCancelOrder(order.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel Order
                      </button>
                    )}
                    {isDelivered && (
                      <button
                        type="button"
                        disabled={downloadingId === order.id}
                        onClick={() => handleDownloadReceipt(order)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        <FileDown className="h-3.5 w-3.5" />
                        <span>{downloadingId === order.id ? 'Generating PDF...' : 'Download PDF Receipt'}</span>
                      </button>
                    )}
                    {order.order_type === 'food' && reorderableCount > 0 && (
                      <button
                        type="button"
                        onClick={() => onReorderMeals(order)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-3.5 py-2 text-xs font-extrabold text-[#12100E] cursor-pointer whitespace-nowrap"
                      >
                        <Truck className="h-3.5 w-3.5" />
                        Reorder ({reorderableCount})
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-4 grid grid-cols-1 gap-4 rounded-2xl border border-white/[0.06] bg-[#12100E] p-4 sm:grid-cols-2 text-xs">
                    <div className="space-y-1.5 tabular-nums">
                      <div className="flex items-center justify-between gap-2 pb-1">
                        <p className="font-bold text-white">Price Breakdown</p>
                        {!isCancelled && (
                          <button
                            type="button"
                            disabled={downloadingId === order.id}
                            onClick={() => handleDownloadReceipt(order)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-300 hover:bg-amber-500/20 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            <FileDown className="h-3 w-3" />
                            <span>{downloadingId === order.id ? 'Generating...' : 'PDF Receipt'}</span>
                          </button>
                        )}
                      </div>
                      <div className="flex justify-between text-stone-400">
                        <span>Subtotal / Goods Est.</span>
                        <span>KSh {order.subtotal}</span>
                      </div>
                      <div className="flex justify-between text-stone-400">
                        <span>Delivery Fee</span>
                        <span>KSh {order.delivery_fee}</span>
                      </div>
                      {order.discount_amount > 0 && (
                        <div className="flex justify-between text-emerald-400">
                          <span>Promo ({order.promo_code})</span>
                          <span>-KSh {order.discount_amount}</span>
                        </div>
                      )}
                      <div className="flex justify-between border-t border-white/10 pt-1.5 font-bold text-white">
                        <span>Total</span>
                        <span className="text-amber-400">KSh {order.total_amount}</span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <p className="font-bold text-white">Status History</p>
                      <ul className="space-y-1 text-stone-400">
                        {Array.isArray(order.status_history) &&
                          order.status_history.map((h, i) => (
                            <li key={i} className="flex items-start justify-between gap-2">
                              <span className="text-stone-200">
                                {STATUS_LABELS[h.status] ?? h.status}
                                {h.note ? ` — ${h.note}` : ''}
                              </span>
                              <span className="text-[11px] text-stone-500 shrink-0 tabular-nums">
                                {formatTimeSafe(h.timestamp)}
                              </span>
                            </li>
                          ))}
                      </ul>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
