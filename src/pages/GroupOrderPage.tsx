import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Link2,
  Lock,
  MessageCircle,
  Minus,
  Plus,
  Search,
  Share2,
  ShoppingBag,
  Trash2,
  Unlock,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { VerifiedPaymentAlert } from '../components/VerifiedPaymentAlert';
import {
  EGERTON_HOSTELS,
  INSIDE_CAMPUS_ZONE,
  OUTSIDE_CAMPUS_ZONE,
} from '../types/bellis';
import type {
  AuthUser,
  CartItem,
  GroupOrderDetail,
  GroupSplitMode,
  Kitchen,
  Meal,
  OrderRecord,
} from '../types/bellis';

interface GroupOrderPageProps {
  user: AuthUser | null;
  campusLocation: string;
  meals: Meal[];
  kitchens: Kitchen[];
  personalCart: CartItem[];
  activeGroup: GroupOrderDetail | null;
  myGroups: GroupOrderDetail[];
  loading: boolean;
  guestKey: string;
  guestName: string;
  onChangeGuestName: (name: string) => void;
  onSelectGroupCode: (code: string | null) => void;
  onGroupUpdated: (group: GroupOrderDetail) => void;
  onGroupOrderPlaced: (order: OrderRecord, group: GroupOrderDetail) => Promise<void>;
  onClearPersonalCart: () => void;
  onRequireAuth: () => void;
  onCelebration?: () => void;
  onToast: (msg: string) => void;
}

const DESTINATION_OPTIONS = [
  ...EGERTON_HOSTELS,
  INSIDE_CAMPUS_ZONE,
  'Njokerio',
  'Ahero',
  OUTSIDE_CAMPUS_ZONE,
];

function extractCodeFromInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.includes('http://') || trimmed.includes('https://') || trimmed.includes('group=')) {
      const url = new URL(trimmed.startsWith('http') ? trimmed : `https://example.com/${trimmed}`);
      const param = url.searchParams.get('group');
      if (param) return param.trim().toUpperCase();
    }
  } catch {
    // Fallback to raw token extraction
  }
  return trimmed.toUpperCase();
}

function getEffectiveMealPrice(meal: Meal): number {
  return meal.is_student_deal && meal.deal_price && meal.deal_price < meal.base_price
    ? meal.deal_price
    : meal.base_price;
}

export const GroupOrderPage: React.FC<GroupOrderPageProps> = ({
  user,
  campusLocation,
  meals,
  kitchens,
  personalCart,
  activeGroup,
  myGroups,
  loading,
  guestKey,
  guestName,
  onChangeGuestName,
  onSelectGroupCode,
  onGroupUpdated,
  onGroupOrderPlaced,
  onClearPersonalCart,
  onRequireAuth,
  onCelebration,
  onToast,
}) => {
  // Lobby creation state
  const [title, setTitle] = useState('');
  const [zone, setZone] = useState<string>(() =>
    DESTINATION_OPTIONS.includes(campusLocation) ? campusLocation : EGERTON_HOSTELS[0]
  );
  const [block, setBlock] = useState('');
  const [room, setRoom] = useState('');
  const [splitMode, setSplitMode] = useState<GroupSplitMode>('ITEMIZED');
  const [seedFromCart, setSeedFromCart] = useState(true);
  const [creating, setCreating] = useState(false);

  // Join by code state
  const [joinInput, setJoinInput] = useState('');
  const [joining, setJoining] = useState(false);

  // Active room UI state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedKitchenFilter, setSelectedKitchenFilter] = useState('ALL');
  const [copiedLink, setCopiedLink] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Checkout state (host)
  const [checkoutZone, setCheckoutZone] = useState(activeGroup?.deliveryZone ?? campusLocation);
  const [checkoutBlock, setCheckoutBlock] = useState(activeGroup?.block ?? '');
  const [checkoutRoom, setCheckoutRoom] = useState(activeGroup?.room ?? '');
  const [checkoutKm, setCheckoutKm] = useState('2');
  const [contactPhone, setContactPhone] = useState(user?.phone ?? '');
  const [paymentMethod, setPaymentMethod] = useState<'MPESA' | 'CASH_ON_DELIVERY'>('MPESA');
  const [promoCode, setPromoCode] = useState('');
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [placingOrder, setPlacingOrder] = useState(false);

  React.useEffect(() => {
    if (activeGroup) {
      setCheckoutZone(activeGroup.deliveryZone);
      setCheckoutBlock(activeGroup.block);
      setCheckoutRoom(activeGroup.room);
    }
  }, [activeGroup?.id, activeGroup?.deliveryZone, activeGroup?.block, activeGroup?.room]);

  React.useEffect(() => {
    if (user?.phone && !contactPhone) {
      setContactPhone(user.phone);
    }
  }, [user?.phone, contactPhone]);

  const kitchenById = useMemo(() => new Map(kitchens.map((k) => [k.id, k])), [kitchens]);

  const filteredMeals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return meals
      .filter((m) => m.is_available)
      .filter((m) => selectedKitchenFilter === 'ALL' || m.kitchen_id === selectedKitchenFilter)
      .filter((m) => {
        if (!q) return true;
        const kName = kitchenById.get(m.kitchen_id)?.name.toLowerCase() ?? '';
        return (
          m.name.toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q) ||
          kName.includes(q)
        );
      })
      .slice(0, 24);
  }, [meals, searchQuery, selectedKitchenFilter, kitchenById]);

  const myParticipantKey = user ? user.id : guestKey;
  const myParticipantName = user ? user.name : guestName.trim();
  const isHost = Boolean(user && activeGroup && activeGroup.hostUserId === user.id);

  const shareUrl = activeGroup
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}/?group=${activeGroup.shareCode}`
    : '';

  const whatsappInviteHref = activeGroup
    ? `https://wa.me/?text=${encodeURIComponent(
        `Join my BellisTrips Group Order "${activeGroup.title}"! Add your meal to our shared cart and split delivery to ${activeGroup.deliveryZone}: ${shareUrl}`
      )}`
    : '#';

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    setCreating(true);
    try {
      const initialItems =
        seedFromCart && personalCart.length > 0
          ? personalCart.map((c) => ({
              mealId: c.meal.id,
              quantity: c.quantity,
              sizeLabel: c.sizeLabel,
              addonIds: c.addonIds,
            }))
          : undefined;

      const res = await apiRequest<{ group: GroupOrderDetail }>('/api/group-orders', {
        method: 'POST',
        body: JSON.stringify({
          title,
          deliveryZone: zone,
          block,
          room,
          splitMode,
          initialItems,
        }),
      });
      if (initialItems && initialItems.length > 0) {
        onClearPersonalCart();
      }
      onGroupUpdated(res.group);
      onSelectGroupCode(res.group.shareCode);
      onCelebration?.();
      onToast(`Group cart ${res.group.shareCode} created! Share the link with friends.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to create group order.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = extractCodeFromInput(joinInput);
    if (!code) return;
    setJoining(true);
    try {
      const res = await apiRequest<{ group: GroupOrderDetail }>(
        `/api/group-orders/${encodeURIComponent(code)}`
      );
      onGroupUpdated(res.group);
      onSelectGroupCode(res.group.shareCode);
      setJoinInput('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Group order not found.');
    } finally {
      setJoining(false);
    }
  };

  const handleCopyShareLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      onCelebration?.();
      onToast('Shareable group cart link copied!');
      window.setTimeout(() => setCopiedLink(false), 2400);
    } catch {
      onToast(`Copy code: ${activeGroup?.shareCode}`);
    }
  };

  const handleNativeShare = async () => {
    if (!activeGroup || !shareUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${activeGroup.title} · BellisTrips Group Order`,
          text: `Add your meal to our shared BellisTrips cart for ${activeGroup.deliveryZone}!`,
          url: shareUrl,
        });
        onCelebration?.();
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopyShareLink();
  };

  const handleAddMealToGroup = async (meal: Meal) => {
    if (!activeGroup) return;
    if (!myParticipantName || myParticipantName.length < 2) {
      onToast('Enter your name first so friends know whose meal this is.');
      return;
    }
    setBusyAction(`add_${meal.id}`);
    try {
      const res = await apiRequest<{ group: GroupOrderDetail }>(
        `/api/group-orders/${encodeURIComponent(activeGroup.shareCode)}/items`,
        {
          method: 'POST',
          body: JSON.stringify({
            participantKey: myParticipantKey,
            participantName: myParticipantName,
            mealId: meal.id,
            quantity: 1,
            sizeLabel: meal.sizes[0]?.label ?? 'Regular',
            addonIds: [],
          }),
        }
      );
      onGroupUpdated(res.group);
      onToast(`Added ${meal.name} to shared cart`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not add meal.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUpdateQty = async (itemId: string, quantity: number) => {
    if (!activeGroup) return;
    setBusyAction(`qty_${itemId}`);
    try {
      const res = await apiRequest<{ group: GroupOrderDetail }>(
        `/api/group-orders/${encodeURIComponent(activeGroup.shareCode)}/items/${encodeURIComponent(itemId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            participantKey: myParticipantKey,
            quantity,
          }),
        }
      );
      onGroupUpdated(res.group);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update item.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleSplitMode = async (nextMode: GroupSplitMode) => {
    if (!activeGroup || !isHost) return;
    try {
      const res = await apiRequest<{ group: GroupOrderDetail }>(
        `/api/group-orders/${encodeURIComponent(activeGroup.shareCode)}/settings`,
        {
          method: 'PATCH',
          body: JSON.stringify({ splitMode: nextMode }),
        }
      );
      onGroupUpdated(res.group);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update split mode.');
    }
  };

  const handleToggleLock = async () => {
    if (!activeGroup || !isHost) return;
    const nextStatus = activeGroup.status === 'OPEN' ? 'LOCKED' : 'OPEN';
    try {
      const res = await apiRequest<{ group: GroupOrderDetail }>(
        `/api/group-orders/${encodeURIComponent(activeGroup.shareCode)}/settings`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      onGroupUpdated(res.group);
      onToast(nextStatus === 'LOCKED' ? 'Group cart locked for checkout.' : 'Group cart reopened.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update lock status.');
    }
  };

  const handleTogglePaid = async (participantKey: string, nextPaid: boolean) => {
    if (!activeGroup) return;
    try {
      const res = await apiRequest<{ group: GroupOrderDetail }>(
        `/api/group-orders/${encodeURIComponent(activeGroup.shareCode)}/participants/paid`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            participantKey,
            actorKey: myParticipantKey,
            paid: nextPaid,
          }),
        }
      );
      onGroupUpdated(res.group);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update payment status.');
    }
  };

  const handleCheckoutGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    if (!user) {
      onRequireAuth();
      return;
    }
    setCheckoutError(null);
    setPlacingOrder(true);
    try {
      const res = await apiRequest<{ group: GroupOrderDetail; order: OrderRecord }>(
        `/api/group-orders/${encodeURIComponent(activeGroup.shareCode)}/checkout`,
        {
          method: 'POST',
          body: JSON.stringify({
            deliveryZone: checkoutZone,
            block: checkoutBlock,
            room: checkoutRoom,
            distanceKm: checkoutZone === OUTSIDE_CAMPUS_ZONE ? Number(checkoutKm) || 1 : null,
            contactPhone,
            paymentMethod,
            promoCode: promoCode.trim() || null,
          }),
        }
      );
      onGroupUpdated(res.group);
      onCelebration?.();
      await onGroupOrderPlaced(res.order, res.group);
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Group checkout failed.');
    } finally {
      setPlacingOrder(false);
    }
  };

  // ==================== VIEW 1: LOBBY (CREATE / JOIN) ====================
  if (!activeGroup) {
    return (
      <div className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6 lg:pb-12 space-y-8">
        <div>
          <p className="text-xs font-semibold text-amber-400">
            Shared Cart · Live Split Billing
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            Group Orders with Friends
          </h1>
          <p className="mt-1.5 text-sm text-stone-400 max-w-2xl">
            Start a shared hostel cart, send the link on WhatsApp, let friends add their own dishes live, and split the delivery fee automatically.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Create New Group Order */}
          <form
            onSubmit={handleCreateGroup}
            className="lg:col-span-7 rounded-3xl border border-white/[0.08] bg-[#161412] p-5 sm:p-7 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-extrabold text-white">
                Start a Group Order
              </h2>
              <span className="text-xs text-stone-400">Generates instant share link</span>
            </div>

            <div>
              <label htmlFor="grp-title" className="block text-xs font-medium text-stone-300">
                Group Cart Name
              </label>
              <input
                id="grp-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Hollywood Block B Supper Run"
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-1">
                <label htmlFor="grp-zone" className="block text-xs font-medium text-stone-300">
                  Delivery Hostel / Zone
                </label>
                <select
                  id="grp-zone"
                  value={zone}
                  onChange={(e) => setZone(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
                >
                  {DESTINATION_OPTIONS.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="grp-block" className="block text-xs font-medium text-stone-300">
                  Block (Optional)
                </label>
                <input
                  id="grp-block"
                  type="text"
                  value={block}
                  onChange={(e) => setBlock(e.target.value)}
                  placeholder="Block B"
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="grp-room" className="block text-xs font-medium text-stone-300">
                  Room (Optional)
                </label>
                <input
                  id="grp-room"
                  type="text"
                  value={room}
                  onChange={(e) => setRoom(e.target.value)}
                  placeholder="Room 14"
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <p className="block text-xs font-medium text-stone-300 mb-1.5">
                Split Billing Method
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSplitMode('ITEMIZED')}
                  className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                    splitMode === 'ITEMIZED'
                      ? 'border-amber-500 bg-amber-500/12 text-white'
                      : 'border-white/10 bg-[#0E0D0C] text-stone-300 hover:border-white/20'
                  }`}
                >
                  <p className="text-xs font-bold">Pay for Own Items</p>
                  <p className="mt-0.5 text-[11px] text-stone-400">
                    Each friend pays their meals + equal delivery share
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setSplitMode('EQUAL')}
                  className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                    splitMode === 'EQUAL'
                      ? 'border-amber-500 bg-amber-500/12 text-white'
                      : 'border-white/10 bg-[#0E0D0C] text-stone-300 hover:border-white/20'
                  }`}
                >
                  <p className="text-xs font-bold">Split Whole Bill Equally</p>
                  <p className="mt-0.5 text-[11px] text-stone-400">
                    Total food + delivery divided evenly per friend
                  </p>
                </button>
              </div>
            </div>

            {personalCart.length > 0 && (
              <label className="flex items-center gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/8 px-3.5 py-2.5 text-xs text-stone-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={seedFromCart}
                  onChange={(e) => setSeedFromCart(e.target.checked)}
                  className="h-4 w-4 accent-amber-500 rounded"
                />
                <span>
                  Move my <strong className="text-amber-300">{personalCart.reduce((s, c) => s + c.quantity, 0)} personal cart item(s)</strong> into this group cart
                </span>
              </label>
            )}

            <button
              type="submit"
              disabled={creating}
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-sm font-extrabold text-[#12100E] hover:brightness-105 disabled:opacity-50 transition-all cursor-pointer"
            >
              {creating
                ? 'Creating Group Cart...'
                : user
                  ? 'Create Shareable Group Cart'
                  : 'Sign In to Start Group Order'}
            </button>
          </form>

          {/* Join by Share Link / Code + Active Groups */}
          <div className="lg:col-span-5 space-y-5">
            <form
              onSubmit={handleJoinGroup}
              className="rounded-3xl border border-white/[0.08] bg-[#161412] p-5 sm:p-6 space-y-3.5"
            >
              <div className="flex items-center gap-2">
                <Link2 className="h-4.5 w-4.5 text-amber-400" />
                <h2 className="font-display text-lg font-extrabold text-white">
                  Join a Friend&apos;s Cart
                </h2>
              </div>
              <p className="text-xs text-stone-400">
                Paste the BellisTrips group link or enter the 6-character code (e.g. GRP-4K9A2B).
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value)}
                  placeholder="Paste link or GRP-XXXXXX"
                  className="flex-1 rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={joining}
                  className="min-h-[42px] rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 text-xs font-bold text-amber-300 hover:bg-amber-500/25 whitespace-nowrap cursor-pointer"
                >
                  {joining ? 'Opening...' : 'Join Cart'}
                </button>
              </div>
            </form>

            {loading ? (
              <div className="h-32 animate-pulse rounded-3xl bg-[#161412]" />
            ) : (
              myGroups.length > 0 && (
                <div className="rounded-3xl border border-white/[0.08] bg-[#161412] p-5 space-y-3">
                  <h3 className="text-sm font-bold text-white">Your Group Orders</h3>
                  <div className="space-y-2.5">
                    {myGroups.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => onSelectGroupCode(g.shareCode)}
                        className="w-full text-left rounded-2xl border border-white/[0.07] bg-[#11100E] p-3.5 hover:border-amber-500/40 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-white truncate">{g.title}</span>
                          <span className="font-mono text-xs font-bold text-amber-400 tabular-nums shrink-0">
                            KSh {g.grandTotal.toLocaleString()}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-stone-400">
                          {g.shareCode} · {g.participants.length} friend{g.participants.length === 1 ? '' : 's'} · {g.status}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==================== VIEW 2: ACTIVE GROUP ORDER ROOM ====================
  const itemsByParticipant = new Map<string, typeof activeGroup.items>();
  for (const item of activeGroup.items) {
    const arr = itemsByParticipant.get(item.participantKey) ?? [];
    arr.push(item);
    itemsByParticipant.set(item.participantKey, arr);
  }

  const paidPercent =
    activeGroup.grandTotal > 0
      ? Math.min(100, Math.round((activeGroup.settledTotal / activeGroup.grandTotal) * 100))
      : 0;

  return (
    <div className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:pb-12 space-y-6">
      {/* Header + Shareable Link Bar */}
      <div className="rounded-3xl border border-white/[0.08] bg-[#161412] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => onSelectGroupCode(null)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-400 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All Group Orders
            </button>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
              {activeGroup.title}
            </h1>
            <p className="text-xs text-stone-400">
              Code <span className="font-mono font-bold text-amber-400">{activeGroup.shareCode}</span>
              {' · '}Host: {activeGroup.hostName}
              {' · '}Destination: {activeGroup.deliveryZone}
              {' · '}
              <span className={activeGroup.status === 'OPEN' ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-semibold'}>
                {activeGroup.status}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#0E0D0C] px-3.5 text-xs font-semibold text-white hover:border-amber-500/40 whitespace-nowrap cursor-pointer"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-amber-400" />}
              <span>{copiedLink ? 'Link Copied' : 'Copy Share Link'}</span>
            </button>

            <a
              href={whatsappInviteHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onCelebration?.()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#25D366]/15 border border-[#25D366]/40 px-3.5 text-xs font-bold text-emerald-300 hover:bg-[#25D366]/25 whitespace-nowrap"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>WhatsApp Friends</span>
            </a>

            <button
              type="button"
              onClick={handleNativeShare}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 text-xs font-extrabold text-[#12100E] hover:brightness-105 whitespace-nowrap cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>Share</span>
            </button>
          </div>
        </div>

        {/* Share URL Preview & Friend Name Setter */}
        <div className="grid grid-cols-1 gap-3 border-t border-white/[0.06] pt-4 lg:grid-cols-12 items-center">
          <div className="lg:col-span-7 flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#0E0D0C] px-3 py-2 text-xs text-stone-300 overflow-hidden">
            <Link2 className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span className="font-mono truncate">{shareUrl}</span>
          </div>

          <div className="lg:col-span-5 flex items-center gap-2">
            {user ? (
              <p className="text-xs text-stone-300">
                Adding items as <strong className="text-white">{user.name}</strong>
              </p>
            ) : (
              <>
                <label htmlFor="guest-friend-name" className="text-xs font-medium text-stone-300 whitespace-nowrap">
                  Your Name:
                </label>
                <input
                  id="guest-friend-name"
                  type="text"
                  value={guestName}
                  onChange={(e) => onChangeGuestName(e.target.value)}
                  placeholder="Enter your name (e.g., Kevin)"
                  className="flex-1 rounded-xl border border-amber-500/35 bg-[#0E0D0C] px-3 py-2 text-xs text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                />
              </>
            )}
          </div>
        </div>
      </div>

      {/* Completed Order Banner */}
      {activeGroup.status === 'ORDERED' && (
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-extrabold text-emerald-300">
              Group Order Placed · #{activeGroup.placedOrderNumber}
            </p>
            <p className="mt-0.5 text-xs text-stone-300">
              The kitchen has received everyone&apos;s meals. Friends can still use the split tracker below to settle their share with {activeGroup.hostName}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectGroupCode(null)}
            className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-[#0E0D0C] cursor-pointer"
          >
            Start Another Group Order
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Shared Cart Items + Add Meal Menu */}
        <div className="lg:col-span-7 space-y-6">
          {/* Shared Cart Grouped by Participant */}
          <section className="rounded-3xl border border-white/[0.08] bg-[#161412] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4.5 w-4.5 text-amber-400" />
                <h2 className="font-display text-lg font-extrabold text-white">
                  Shared Cart ({activeGroup.items.reduce((s, i) => s + i.quantity, 0)} items)
                </h2>
              </div>
              {isHost && activeGroup.status !== 'ORDERED' && (
                <button
                  type="button"
                  onClick={handleToggleLock}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-1.5 text-xs font-semibold text-stone-200 hover:border-amber-500/40 cursor-pointer"
                >
                  {activeGroup.status === 'OPEN' ? (
                    <>
                      <Lock className="h-3.5 w-3.5 text-amber-400" />
                      <span>Lock Cart</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Unlock Cart</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {activeGroup.items.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.06] bg-[#11100E] p-6 text-center">
                <UtensilsCrossed className="mx-auto h-7 w-7 text-stone-500" />
                <p className="mt-2 text-sm font-semibold text-stone-300">
                  Shared cart is empty
                </p>
                <p className="mt-1 text-xs text-stone-500">
                  Pick any dish below to add your meal, or share the link so friends can add theirs!
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {Array.from(itemsByParticipant.entries()).map(([pKey, pItems]) => {
                  const first = pItems[0];
                  const canEdit =
                    activeGroup.status === 'OPEN' && (pKey === myParticipantKey || isHost);
                  const participantTotal = pItems.reduce((s, i) => s + i.lineTotal, 0);

                  return (
                    <div
                      key={pKey}
                      className="rounded-2xl border border-white/[0.06] bg-[#11100E] p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-2.5">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-xs font-extrabold text-[#12100E]"
                            style={{ backgroundColor: first.participantColor }}
                          >
                            {first.participantName.slice(0, 1).toUpperCase()}
                          </span>
                          <span className="text-sm font-bold text-white">
                            {first.participantName}
                            {pKey === activeGroup.hostUserId ? ' · Host' : ''}
                            {pKey === myParticipantKey ? ' (You)' : ''}
                          </span>
                        </div>
                        <span className="font-mono text-xs font-bold text-amber-400 tabular-nums">
                          Food: KSh {participantTotal.toLocaleString()}
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {pItems.map((item) => (
                          <div key={item.id} className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <img
                                src={item.imageUrl}
                                alt={item.mealName}
                                referrerPolicy="no-referrer"
                                className="h-11 w-11 rounded-xl object-cover bg-[#1E1A16] shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-white truncate">{item.mealName}</p>
                                <p className="text-[11px] text-stone-400 truncate">
                                  {item.kitchenName} · {item.sizeLabel} · KSh {item.unitPrice}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {canEdit ? (
                                <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0E0D0C] px-1.5 py-1">
                                  <button
                                    type="button"
                                    disabled={busyAction === `qty_${item.id}`}
                                    onClick={() => handleUpdateQty(item.id, item.quantity - 1)}
                                    aria-label={`Decrease ${item.mealName}`}
                                    className="p-0.5 text-stone-400 hover:text-white cursor-pointer"
                                  >
                                    {item.quantity === 1 ? (
                                      <Trash2 className="h-3.5 w-3.5 text-red-400" />
                                    ) : (
                                      <Minus className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                  <span className="min-w-[18px] text-center text-xs font-bold text-white tabular-nums">
                                    {item.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={busyAction === `qty_${item.id}`}
                                    onClick={() => handleUpdateQty(item.id, item.quantity + 1)}
                                    aria-label={`Increase ${item.mealName}`}
                                    className="p-0.5 text-stone-400 hover:text-white cursor-pointer"
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <span className="text-xs text-stone-400 tabular-nums">×{item.quantity}</span>
                              )}
                              <span className="min-w-[66px] text-right font-mono text-xs font-bold text-white tabular-nums">
                                KSh {item.lineTotal.toLocaleString()}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Add Meals Directly into Shared Cart */}
          {activeGroup.status === 'OPEN' && (
            <section className="rounded-3xl border border-white/[0.08] bg-[#161412] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-extrabold text-white">
                  Add Meals to Shared Cart
                </h2>
                <span className="text-xs text-stone-400">Synced live to all friends</span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                <div className="sm:col-span-7 relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search pilau, chips, chapati, burgers..."
                    className="w-full rounded-xl border border-white/10 bg-[#0E0D0C] py-2.5 pl-9 pr-3 text-xs text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <select
                  value={selectedKitchenFilter}
                  onChange={(e) => setSelectedKitchenFilter(e.target.value)}
                  className="sm:col-span-5 rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                >
                  <option value="ALL">All Partner Hotels ({kitchens.length})</option>
                  {kitchens.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {filteredMeals.map((meal) => {
                  const kitchen = kitchenById.get(meal.kitchen_id);
                  const price = getEffectiveMealPrice(meal);
                  const busy = busyAction === `add_${meal.id}`;
                  return (
                    <div
                      key={meal.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-[#11100E] p-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={meal.image_url}
                          alt={meal.name}
                          referrerPolicy="no-referrer"
                          className="h-14 w-14 rounded-xl object-cover bg-[#1E1A16] shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{meal.name}</p>
                          <p className="text-[11px] text-stone-400 truncate">
                            {kitchen?.name ?? 'Egerton Kitchen'}
                          </p>
                          <p className="mt-0.5 font-mono text-xs font-bold text-amber-400 tabular-nums">
                            KSh {price}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAddMealToGroup(meal)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-amber-500 px-3 text-xs font-extrabold text-[#12100E] hover:brightness-105 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{busy ? '...' : 'Add'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* Right: Split Billing Breakdown & Host Checkout */}
        <div className="lg:col-span-5 space-y-5">
          {/* Split Billing Card */}
          <section className="rounded-3xl border border-white/[0.08] bg-[#161412] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-4.5 w-4.5 text-amber-400" />
                <h2 className="font-display text-lg font-extrabold text-white">
                  Split Billing Breakdown
                </h2>
              </div>
              <span className="text-xs text-stone-400 tabular-nums">
                {activeGroup.paidCount}/{activeGroup.participants.length} settled
              </span>
            </div>

            {isHost && activeGroup.status !== 'ORDERED' && (
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#0E0D0C] p-1">
                <button
                  type="button"
                  onClick={() => handleToggleSplitMode('ITEMIZED')}
                  className={`min-h-[34px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    activeGroup.splitMode === 'ITEMIZED'
                      ? 'bg-amber-500 text-[#12100E]'
                      : 'text-stone-300 hover:text-white'
                  }`}
                >
                  By Item + Delivery
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleSplitMode('EQUAL')}
                  className={`min-h-[34px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    activeGroup.splitMode === 'EQUAL'
                      ? 'bg-amber-500 text-[#12100E]'
                      : 'text-stone-300 hover:text-white'
                  }`}
                >
                  Equal Split
                </button>
              </div>
            )}

            {activeGroup.participants.length === 0 ? (
              <p className="text-xs text-stone-400">
                Per-person split amounts appear automatically as friends add items.
              </p>
            ) : (
              <>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-stone-400 tabular-nums">
                    <span>Collected toward bill</span>
                    <span className="font-semibold text-white">
                      KSh {activeGroup.settledTotal.toLocaleString()} / KSh {activeGroup.grandTotal.toLocaleString()}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-amber-400 transition-all"
                      style={{ width: `${paidPercent}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-2.5">
                  {activeGroup.participants.map((p) => {
                    const canTogglePaid = isHost || p.participantKey === myParticipantKey;
                    return (
                      <div
                        key={p.participantKey}
                        className="rounded-2xl border border-white/[0.06] bg-[#11100E] p-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="flex h-6 w-6 items-center justify-center rounded-md text-[11px] font-extrabold text-[#12100E] shrink-0"
                              style={{ backgroundColor: p.participantColor }}
                            >
                              {p.participantName.slice(0, 1).toUpperCase()}
                            </span>
                            <p className="text-xs font-bold text-white truncate">
                              {p.participantName}
                              {p.isHost ? ' · Host' : ''}
                            </p>
                          </div>
                          <p className="mt-1 text-[11px] text-stone-400 tabular-nums">
                            Items KSh {p.itemsSubtotal} + Delivery KSh {p.deliveryShare}
                          </p>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="font-mono text-sm font-extrabold text-amber-400 tabular-nums">
                            KSh {p.amountDue.toLocaleString()}
                          </span>
                          <button
                            type="button"
                            disabled={!canTogglePaid}
                            onClick={() => handleTogglePaid(p.participantKey, !p.hasPaidSplit)}
                            className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors whitespace-nowrap ${
                              p.hasPaidSplit
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : 'bg-white/[0.06] text-stone-300 border border-white/10 hover:border-amber-500/40'
                            } ${canTogglePaid ? 'cursor-pointer' : 'opacity-70 cursor-default'}`}
                          >
                            {p.hasPaidSplit ? 'Paid' : 'Mark Paid'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            <div className="border-t border-white/[0.08] pt-3 space-y-1.5 text-xs">
              <div className="flex justify-between text-stone-300 tabular-nums">
                <span>Food Subtotal</span>
                <span>KSh {activeGroup.subtotal.toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-stone-300 tabular-nums">
                <span>Delivery Fee ({activeGroup.kitchenCount || 1} hotel stop)</span>
                <span>KSh {activeGroup.deliveryFee.toLocaleString()}</span>
              </div>
              <p className="text-[11px] text-stone-500">{activeGroup.deliveryRuleLabel}</p>
              <div className="flex justify-between pt-2 text-base font-extrabold text-white tabular-nums">
                <span>Group Total</span>
                <span className="text-amber-400">KSh {activeGroup.grandTotal.toLocaleString()}</span>
              </div>
            </div>
          </section>

          {/* Host Checkout Form */}
          {activeGroup.status !== 'ORDERED' && (
            <section className="rounded-3xl border border-white/[0.08] bg-[#161412] p-5 sm:p-6">
              {isHost ? (
                <form onSubmit={handleCheckoutGroup} className="space-y-3.5">
                  <h3 className="font-display text-base font-extrabold text-white">
                    Host Final Checkout
                  </h3>

                  <div>
                    <label htmlFor="grp-co-zone" className="block text-xs font-medium text-stone-300">
                      Delivery Zone
                    </label>
                    <select
                      id="grp-co-zone"
                      value={checkoutZone}
                      onChange={(e) => setCheckoutZone(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                    >
                      {DESTINATION_OPTIONS.map((z) => (
                        <option key={z} value={z}>
                          {z}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="grp-co-block" className="block text-xs font-medium text-stone-300">
                        Block
                      </label>
                      <input
                        id="grp-co-block"
                        type="text"
                        required={(EGERTON_HOSTELS as readonly string[]).includes(checkoutZone)}
                        value={checkoutBlock}
                        onChange={(e) => setCheckoutBlock(e.target.value)}
                        placeholder="Block B"
                        className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="grp-co-room" className="block text-xs font-medium text-stone-300">
                        Room
                      </label>
                      <input
                        id="grp-co-room"
                        type="text"
                        required={(EGERTON_HOSTELS as readonly string[]).includes(checkoutZone)}
                        value={checkoutRoom}
                        onChange={(e) => setCheckoutRoom(e.target.value)}
                        placeholder="Room 14"
                        className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {checkoutZone === OUTSIDE_CAMPUS_ZONE && (
                    <div>
                      <label htmlFor="grp-co-km" className="block text-xs font-medium text-stone-300">
                        Estimated Distance (KM)
                      </label>
                      <input
                        id="grp-co-km"
                        type="number"
                        min={1}
                        max={100}
                        value={checkoutKm}
                        onChange={(e) => setCheckoutKm(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="grp-co-phone" className="block text-xs font-medium text-stone-300">
                        M-Pesa / Contact Phone
                      </label>
                      <input
                        id="grp-co-phone"
                        type="tel"
                        required
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        placeholder="0712 345 678"
                        className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="grp-co-promo" className="block text-xs font-medium text-stone-300">
                        Promo Code (Optional)
                      </label>
                      <input
                        id="grp-co-promo"
                        type="text"
                        value={promoCode}
                        onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                        placeholder="CAMPUS15"
                        className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {(['MPESA', 'CASH_ON_DELIVERY'] as const).map((pm) => (
                      <button
                        key={pm}
                        type="button"
                        onClick={() => setPaymentMethod(pm)}
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${
                          paymentMethod === pm
                            ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                            : 'border-white/10 bg-[#0E0D0C] text-stone-300'
                        }`}
                      >
                        {pm === 'MPESA' ? 'M-Pesa Express' : 'Cash on Delivery'}
                      </button>
                    ))}
                  </div>

                  <VerifiedPaymentAlert audience="client" compact />

                  {checkoutError && (
                    <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                      {checkoutError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={placingOrder || activeGroup.items.length === 0}
                    className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-sm font-extrabold text-[#12100E] hover:brightness-105 disabled:opacity-50 cursor-pointer"
                  >
                    {placingOrder
                      ? 'Submitting Group Order...'
                      : `Place Group Order · KSh ${activeGroup.grandTotal.toLocaleString()}`}
                  </button>
                </form>
              ) : (
                <div className="space-y-3 text-xs text-stone-300">
                  <p className="font-bold text-white">Waiting for Host Checkout</p>
                  <p className="text-stone-400">
                    Once everyone adds their food, <strong className="text-amber-300">{activeGroup.hostName}</strong> places the combined delivery order and collects each person&apos;s split share.
                  </p>
                  <VerifiedPaymentAlert audience="client" compact />
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
