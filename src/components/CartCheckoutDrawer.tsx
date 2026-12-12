import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Info,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { VerifiedPaymentAlert } from './VerifiedPaymentAlert';
import {
  EGERTON_HOSTELS,
  INSIDE_CAMPUS_ZONE,
  OUTSIDE_CAMPUS_ZONE,
} from '../types/bellis';
import type {
  AuthUser,
  CartItem,
  Kitchen,
  Meal,
  OrderRecord,
  PricingConfig,
  PromoCode,
  SavedLocation,
} from '../types/bellis';
import {
  analyzeCartSavings,
  estimateCheckoutDeliveryFee,
  suggestSameKitchenPairings,
} from '../utils/campusIntelligence';

interface CartCheckoutDrawerProps {
  isOpen: boolean;
  items: CartItem[];
  meals?: Meal[];
  kitchens?: Kitchen[];
  promoCodes?: PromoCode[];
  user: AuthUser | null;
  campusLocation: string;
  savedLocations: SavedLocation[];
  pricingConfig: PricingConfig;
  suggestedPromoCode?: string | null;
  onClose: () => void;
  onQuickAdd?: (meal: Meal) => void;
  onUpdateQty: (key: string, delta: number) => void;
  onRemoveItem: (key: string) => void;
  onClearCart: () => void;
  onOrderCreated: (order: OrderRecord) => void;
  onRequireAuth: () => void;
  onStartGroupOrder?: () => void;
}

interface QuoteResponse {
  subtotal: number;
  deliveryFee: number;
  discountAmount: number;
  totalAmount: number;
  appliedPromoCode: string | null;
  kitchenCount: number;
  deliveryZone: string;
  deliveryRuleLabel: string;
  perKmRate: number;
  isPerKmApplied: boolean;
}

const DESTINATION_OPTIONS = [
  ...EGERTON_HOSTELS,
  INSIDE_CAMPUS_ZONE,
  'Njokerio',
  'Ahero',
  OUTSIDE_CAMPUS_ZONE,
];

function isHostelSelected(zone: string): boolean {
  return (EGERTON_HOSTELS as readonly string[]).includes(zone);
}

export const CartCheckoutDrawer: React.FC<CartCheckoutDrawerProps> = ({
  isOpen,
  items,
  meals = [],
  kitchens = [],
  promoCodes = [],
  user,
  campusLocation,
  savedLocations,
  pricingConfig,
  suggestedPromoCode,
  onClose,
  onQuickAdd,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onOrderCreated,
  onRequireAuth,
  onStartGroupOrder,
}) => {
  const [promoInput, setPromoInput] = useState(suggestedPromoCode ?? '');
  const [appliedPromo, setAppliedPromo] = useState<string | null>(suggestedPromoCode ?? null);
  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);

  const [deliveryZone, setDeliveryZone] = useState<string>(() =>
    DESTINATION_OPTIONS.includes(campusLocation) ? campusLocation : EGERTON_HOSTELS[0]
  );
  const [block, setBlock] = useState('');
  const [room, setRoom] = useState('');
  const [customLandmark, setCustomLandmark] = useState('');
  const [distanceKm, setDistanceKm] = useState('2');

  const [contactPhone, setContactPhone] = useState(user?.phone ?? '');
  const [paymentMethod, setPaymentMethod] = useState<'MPESA' | 'CASH_ON_DELIVERY'>('MPESA');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (suggestedPromoCode) {
      setPromoInput(suggestedPromoCode);
      setAppliedPromo(suggestedPromoCode);
      setPromoError(null);
    }
  }, [suggestedPromoCode]);

  useEffect(() => {
    if (user?.phone && !contactPhone) setContactPhone(user.phone);
  }, [user, contactPhone]);

  useEffect(() => {
    if (DESTINATION_OPTIONS.includes(campusLocation)) {
      setDeliveryZone(campusLocation);
    }
  }, [campusLocation]);

  const needsDistance = deliveryZone === OUTSIDE_CAMPUS_ZONE;
  const parsedKm = Math.max(1, Math.min(100, Number(distanceKm) || 1));

  // Fetch authoritative server quote whenever cart, destination zone, distance, or promo changes
  useEffect(() => {
    if (!isOpen || items.length === 0) {
      setQuote(null);
      return;
    }
    let active = true;
    setQuoteError(null);
    apiRequest<QuoteResponse>('/api/cart/quote', {
      method: 'POST',
      body: JSON.stringify({
        items: items.map((i) => ({
          mealId: i.meal.id,
          quantity: i.quantity,
          sizeLabel: i.sizeLabel,
          addonIds: i.addonIds,
        })),
        promoCode: appliedPromo,
        deliveryZone,
        distanceKm: needsDistance ? parsedKm : undefined,
      }),
    })
      .then((res) => {
        if (active) setQuote(res);
      })
      .catch((err) => {
        if (active) {
          const msg = err instanceof Error ? err.message : 'Unable to compute server quote.';
          if (appliedPromo) {
            setPromoError(msg);
            setAppliedPromo(null);
          } else {
            setQuoteError(msg);
          }
        }
      });

    return () => {
      active = false;
    };
  }, [isOpen, items, appliedPromo, deliveryZone, needsDistance, parsedKm]);

  if (!isOpen) return null;

  const handleApplyPromo = () => {
    setQuoteError(null);
    setPromoError(null);
    setAppliedPromo(promoInput.trim().toUpperCase() || null);
  };

  const applySavedSpot = (loc: SavedLocation) => {
    if (DESTINATION_OPTIONS.includes(loc.campus_zone)) {
      setDeliveryZone(loc.campus_zone);
    }
    const blockMatch = loc.details.match(/block\s*([a-z0-9]+)/i);
    const roomMatch = loc.details.match(/room\s*([a-z0-9]+)/i);
    if (blockMatch) setBlock(blockMatch[1]);
    if (roomMatch) setRoom(roomMatch[1]);
    if (!blockMatch && !roomMatch) setCustomLandmark(loc.details);
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    setSubmitError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ order: OrderRecord }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: items.map((i) => ({
            mealId: i.meal.id,
            quantity: i.quantity,
            sizeLabel: i.sizeLabel,
            addonIds: i.addonIds,
          })),
          deliveryZone,
          block: isHostelSelected(deliveryZone) ? block : '',
          room: isHostelSelected(deliveryZone) ? room : '',
          deliveryLocation: isHostelSelected(deliveryZone)
            ? `${deliveryZone} ${block} ${room}`.trim()
            : customLandmark || deliveryZone,
          distanceKm: needsDistance ? parsedKm : undefined,
          contactPhone,
          paymentMethod,
          promoCode: appliedPromo,
        }),
      });
      onClearCart();
      setAppliedPromo(null);
      setPromoInput('');
      onOrderCreated(res.order);
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not submit order.');
    } finally {
      setSubmitting(false);
    }
  };

  const localSubtotal = items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const hostelSelected = isHostelSelected(deliveryZone);
  const uniqueKitchenCount = Math.max(1, new Set(items.map((i) => i.meal.kitchen_id)).size);
  const fallbackDeliveryFee = estimateCheckoutDeliveryFee(
    deliveryZone,
    parsedKm,
    pricingConfig,
    uniqueKitchenCount
  );
  const displayedSubtotal = quote?.subtotal ?? localSubtotal;
  const displayedDeliveryFee = quote?.deliveryFee ?? fallbackDeliveryFee;
  const displayedTotal = quote?.totalAmount ?? localSubtotal + fallbackDeliveryFee;

  const sameKitchenPairings = suggestSameKitchenPairings({
    cartItems: items,
    meals,
    kitchens,
  });
  const savingsHint = analyzeCartSavings({
    subtotal: displayedSubtotal,
    promoCodes,
    appliedPromo,
  });

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-white/[0.08] bg-[#141210] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="h-5 w-5 text-amber-400" />
            <h2 id="cart-drawer-title" className="font-display text-lg font-extrabold text-white">
              Your Basket
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 text-stone-300 hover:text-white cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Empty Cart State */}
        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-white/10 bg-[#1B1815]">
              <ShoppingBag className="h-7 w-7 text-amber-400" />
            </div>
            <h3 className="mt-4 font-display text-lg font-bold text-white">Your cart is empty</h3>
            <p className="mt-1.5 text-sm text-stone-400">
              Add meals from The Spot Kitchen, King&apos;ang&apos;i Hotel, Campus Bite Central, Furaha, and 8 more Egerton favourites.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-2.5 text-sm font-bold text-[#12100E] cursor-pointer"
            >
              Browse Menus
            </button>
          </div>
        ) : (
          <form onSubmit={handleCheckout} className="flex flex-1 flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
              {/* Itemized List */}
              <div className="space-y-3">
                {items.map((item) => (
                  <div
                    key={item.key}
                    className="flex gap-3 rounded-2xl border border-white/[0.08] bg-[#1B1815] p-3"
                  >
                    <img
                      src={item.meal.image_url}
                      alt={item.meal.name}
                      referrerPolicy="no-referrer"
                      className="h-16 w-16 rounded-xl object-cover shrink-0 bg-[#25211D]"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-white truncate">{item.meal.name}</h3>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.key)}
                          aria-label={`Remove ${item.meal.name}`}
                          className="text-stone-500 hover:text-red-400 cursor-pointer p-0.5"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <p className="text-[11px] text-stone-400 truncate">
                        {item.kitchenName} · {item.sizeLabel}
                        {item.addonLabels.length > 0 ? ` · ${item.addonLabels.join(', ')}` : ''}
                      </p>
                      <div className="mt-2 flex items-center justify-between">
                        <span className="text-sm font-bold text-amber-400 tabular-nums">
                          KSh {item.unitPrice * item.quantity}
                        </span>
                        <div className="flex items-center gap-1.5 rounded-lg bg-[#12100E] px-1.5 py-0.5 border border-white/10">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.key, -1)}
                            aria-label="Decrease item quantity"
                            className="p-1 text-stone-300 hover:text-white cursor-pointer"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-5 text-center text-xs font-bold text-white tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.key, 1)}
                            aria-label="Increase item quantity"
                            className="p-1 text-stone-300 hover:text-white cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {(quote?.kitchenCount ?? uniqueKitchenCount) > 1 && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                  <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
                  <span>
                    Items come from {quote?.kitchenCount ?? uniqueKitchenCount} different hotels, so dispatch applies per hotel pickup stop.
                  </span>
                </div>
              )}

              {/* Smart Same-Kitchen Pairings (Zero Extra Delivery Fee) */}
              {onQuickAdd && sameKitchenPairings.length > 0 && (
                <div className="space-y-2 border-t border-white/[0.08] pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-200">
                      <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                      <span>Complete Your Meal</span>
                    </span>
                    <span className="text-[11px] font-medium text-emerald-400">
                      +KSh 0 extra delivery
                    </span>
                  </div>
                  <div className="space-y-2">
                    {sameKitchenPairings.map((pairing) => (
                      <div
                        key={pairing.meal.id}
                        className="flex items-center justify-between gap-2.5 rounded-xl border border-white/[0.08] bg-[#1B1815] p-2.5"
                      >
                        <img
                          src={pairing.meal.image_url}
                          alt={pairing.meal.name}
                          referrerPolicy="no-referrer"
                          className="h-10 w-10 rounded-lg object-cover shrink-0 bg-[#25211D]"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-white truncate">{pairing.meal.name}</p>
                          <p className="text-[11px] text-stone-400 truncate">
                            {pairing.kitchenName} · KSh {pairing.price}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onQuickAdd(pairing.meal)}
                          className="min-h-[34px] rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 text-xs font-bold text-amber-300 hover:bg-amber-500 hover:text-[#12100E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          + Add
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Promo Code */}
              <div>
                <label htmlFor="promo-code-input" className="block text-xs font-medium text-stone-300">
                  Promo or Friend Referral Code
                </label>
                <div className="mt-1.5 flex gap-2">
                  <div className="relative flex-1">
                    <Tag className="absolute left-3 top-2.5 h-4 w-4 text-stone-500" />
                    <input
                      id="promo-code-input"
                      type="text"
                      value={promoInput}
                      onChange={(e) => {
                        setPromoInput(e.target.value.toUpperCase());
                        if (promoError) setPromoError(null);
                      }}
                      placeholder="Enter promo or referral code"
                      className="w-full rounded-xl border border-white/10 bg-[#1B1815] pl-9 pr-3 py-2 text-xs text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyPromo}
                    className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 text-xs font-bold text-amber-300 hover:bg-amber-500/20 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Apply
                  </button>
                </div>
                {savingsHint && !promoError && !quoteError && (
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-[11px]">
                    <span className="text-emerald-300 font-medium">{savingsHint.label}</span>
                    {savingsHint.kind === 'READY' && (
                      <button
                        type="button"
                        onClick={() => {
                          setQuoteError(null);
                          setPromoError(null);
                          setPromoInput(savingsHint.code);
                          setAppliedPromo(savingsHint.code);
                        }}
                        className="rounded-md bg-emerald-500 px-2.5 py-1 font-bold text-[#12100E] hover:brightness-105 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Apply {savingsHint.code}
                      </button>
                    )}
                  </div>
                )}
                {(promoError || quoteError) && (
                  <p className="mt-1 text-xs text-amber-400">{promoError || quoteError}</p>
                )}
                {quote?.appliedPromoCode && (
                  <p className="mt-1 inline-flex items-center gap-1 text-xs text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Applied {quote.appliedPromoCode} (-KSh {quote.discountAmount})
                  </p>
                )}
              </div>

              {/* Egerton Hostel / Zone Delivery Details */}
              <div className="space-y-3 border-t border-white/[0.08] pt-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">Egerton Delivery Drop-off</h3>
                  <span className="text-[11px] font-semibold text-amber-400">
                    {deliveryZone === 'Tatton'
                      ? `Tatton: KSh ${pricingConfig.tattonFee}`
                      : deliveryZone === OUTSIDE_CAMPUS_ZONE
                        ? `KSh ${pricingConfig.offCampusPerKmRate}/km`
                        : `Standard: KSh ${pricingConfig.njokerioAheroStandardFee}`}
                  </span>
                </div>

                {savedLocations.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {savedLocations.map((loc) => (
                      <button
                        key={loc.id}
                        type="button"
                        onClick={() => applySavedSpot(loc)}
                        className="rounded-lg border border-white/10 bg-[#1B1815] px-2.5 py-1 text-[11px] font-medium text-stone-300 hover:border-amber-500/50 cursor-pointer"
                      >
                        {loc.label}
                      </button>
                    ))}
                  </div>
                )}

                <div>
                  <label htmlFor="checkout-zone" className="block text-xs font-medium text-stone-300">
                    Hostel or Delivery Zone
                  </label>
                  <select
                    id="checkout-zone"
                    value={deliveryZone}
                    onChange={(e) => setDeliveryZone(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#1B1815] px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
                  >
                    <optgroup
                      label={`Egerton Hostels (Njokerio/Ahero KSh ${pricingConfig.njokerioAheroStandardFee} · Tatton KSh ${pricingConfig.tattonFee})`}
                    >
                      {EGERTON_HOSTELS.map((h) => (
                        <option key={h} value={h}>
                          {h}{' '}
                          {h === 'Tatton'
                            ? `(KSh ${pricingConfig.tattonFee})`
                            : `(KSh ${pricingConfig.njokerioAheroStandardFee})`}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Campus & Surrounding Gates">
                      <option value={INSIDE_CAMPUS_ZONE}>
                        {INSIDE_CAMPUS_ZONE} (KSh {pricingConfig.insideCampusFee})
                      </option>
                      <option value="Njokerio">Njokerio Gate / Rentals</option>
                      <option value="Ahero">Ahero Gate / Rentals</option>
                      <option value={OUTSIDE_CAMPUS_ZONE}>
                        {OUTSIDE_CAMPUS_ZONE} (KSh {pricingConfig.offCampusPerKmRate}/km)
                      </option>
                    </optgroup>
                  </select>
                </div>

                {hostelSelected ? (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="checkout-block" className="block text-xs font-medium text-stone-300">
                        Block (Manual)
                      </label>
                      <input
                        id="checkout-block"
                        type="text"
                        required
                        value={block}
                        onChange={(e) => setBlock(e.target.value)}
                        placeholder="e.g., Block B"
                        className="mt-1 w-full rounded-xl border border-white/10 bg-[#1B1815] px-3 py-2 text-sm text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="checkout-room" className="block text-xs font-medium text-stone-300">
                        Room (Manual)
                      </label>
                      <input
                        id="checkout-room"
                        type="text"
                        required
                        value={room}
                        onChange={(e) => setRoom(e.target.value)}
                        placeholder="e.g., Room 14"
                        className="mt-1 w-full rounded-xl border border-white/10 bg-[#1B1815] px-3 py-2 text-sm text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div>
                      <label htmlFor="checkout-landmark" className="block text-xs font-medium text-stone-300">
                        Exact Building / Room / Landmark
                      </label>
                      <input
                        id="checkout-landmark"
                        type="text"
                        required
                        value={customLandmark}
                        onChange={(e) => setCustomLandmark(e.target.value)}
                        placeholder="e.g., Engineering Block Room 4 or Apartment Name"
                        className="mt-1 w-full rounded-xl border border-white/10 bg-[#1B1815] px-3.5 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                    {needsDistance && (
                      <div>
                        <label htmlFor="checkout-km" className="block text-xs font-medium text-stone-300">
                          Estimated Distance (KM) — Rate: KSh {pricingConfig.offCampusPerKmRate}/km
                        </label>
                        <input
                          id="checkout-km"
                          type="number"
                          min={1}
                          max={100}
                          required
                          value={distanceKm}
                          onChange={(e) => setDistanceKm(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-white/10 bg-[#1B1815] px-3.5 py-2 text-sm text-white tabular-nums focus:border-amber-500 focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label htmlFor="checkout-phone" className="block text-xs font-medium text-stone-300">
                    M-Pesa / Contact Phone
                  </label>
                  <input
                    id="checkout-phone"
                    type="tel"
                    required
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="0712 345 678"
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#1B1815] px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <span className="block text-xs font-medium text-stone-300">Payment Method</span>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('MPESA')}
                      className={`min-h-[40px] rounded-xl border text-xs font-semibold cursor-pointer ${
                        paymentMethod === 'MPESA'
                          ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                          : 'border-white/10 bg-[#1B1815] text-stone-300'
                      }`}
                    >
                      M-Pesa Express
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('CASH_ON_DELIVERY')}
                      className={`min-h-[40px] rounded-xl border text-xs font-semibold cursor-pointer ${
                        paymentMethod === 'CASH_ON_DELIVERY'
                          ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                          : 'border-white/10 bg-[#1B1815] text-stone-300'
                      }`}
                    >
                      Cash on Delivery
                    </button>
                  </div>
                </div>

                <VerifiedPaymentAlert audience="client" compact />
              </div>
            </div>

            {/* Footer Totals & Submit */}
            <div className="border-t border-white/[0.08] bg-[#181614] p-5 space-y-3">
              <div className="space-y-1.5 text-xs tabular-nums">
                <div className="flex justify-between text-stone-400">
                  <span>Subtotal (server-verified)</span>
                  <span className="text-stone-200">KSh {displayedSubtotal}</span>
                </div>
                <div className="flex justify-between text-stone-400">
                  <span>Delivery ({quote?.deliveryRuleLabel ?? deliveryZone})</span>
                  <span className="text-stone-200">KSh {displayedDeliveryFee}</span>
                </div>
                {(quote?.discountAmount ?? 0) > 0 && (
                  <div className="flex justify-between text-emerald-400">
                    <span>Promo Discount</span>
                    <span>-KSh {quote?.discountAmount}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-white/[0.08] pt-2 text-base font-extrabold text-white">
                  <span>Total Payable</span>
                  <span className="text-amber-400">
                    KSh {displayedTotal}
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-stone-400">
                +5 reward points enter Pending review only after delivery is confirmed.
              </p>

              {submitError && (
                <p role="alert" className="text-xs font-medium text-red-300">
                  {submitError}
                </p>
              )}

              <button
                type={user ? 'submit' : 'button'}
                onClick={!user ? onRequireAuth : undefined}
                disabled={submitting}
                className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-sm font-extrabold text-[#12100E] shadow-lg shadow-amber-500/20 hover:brightness-105 disabled:opacity-50 cursor-pointer"
              >
                {submitting
                  ? 'Placing Order...'
                  : user
                    ? `Place Order · KSh ${displayedTotal}`
                    : 'Sign In to Checkout'}
              </button>

              {onStartGroupOrder && (
                <button
                  type="button"
                  onClick={onStartGroupOrder}
                  className="flex w-full min-h-[40px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#12100E] text-xs font-bold text-stone-200 hover:border-amber-500/45 hover:text-amber-300 transition-colors cursor-pointer"
                >
                  <Users className="h-3.5 w-3.5 text-amber-400" />
                  <span>Turn into Shareable Group Order &amp; Split Bill</span>
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
