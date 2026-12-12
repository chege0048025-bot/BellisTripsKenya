import React, { useEffect, useState } from 'react';
import { ArrowRight, Calendar, CheckCircle2, Info, MapPin, Package, Pill, ShoppingBag, Store, Truck } from 'lucide-react';
import { apiRequest } from '../api/client';
import { VerifiedPaymentAlert } from '../components/VerifiedPaymentAlert';
import {
  EGERTON_HOSTELS,
  INSIDE_CAMPUS_ZONE,
  OUTSIDE_CAMPUS_ZONE,
} from '../types/bellis';
import type { AuthUser, OrderRecord, PricingConfig } from '../types/bellis';

interface ErrandsPageProps {
  user: AuthUser | null;
  campusLocation: string;
  pricingConfig: PricingConfig;
  orders?: OrderRecord[];
  onOrderCreated: (order: OrderRecord) => void;
  onNavigateToOrders?: () => void;
  onRequireAuth: () => void;
}

const ERRAND_TYPES = [
  { id: 'parcel', label: 'Send / Collect Parcel', icon: Package, desc: 'Hostel, lecture hall, or gate parcel handoff' },
  { id: 'campus_errand', label: 'Inside Campus Errand', icon: MapPin, desc: 'Notes, keys, printing, or office runs inside campus' },
  { id: 'chemist', label: 'Chemist Pickup', icon: Pill, desc: 'OTC essentials & Njokerio / Ahero chemist pickup' },
  { id: 'custom', label: 'Custom Dispatch', icon: Calendar, desc: 'Scheduled drop-offs around Egerton or off-campus' },
];

const PICKUP_STORES = [
  { id: 'supermarket', label: 'Supermarket / Mini-Mart', icon: ShoppingBag, desc: 'Groceries, snacks & toiletries from Njokerio or Ahero' },
  { id: 'kiosk', label: 'Campus Kiosk / Vendor', icon: Store, desc: 'Airtime, stationery, gas refill & hostel essentials' },
];

const PICKUP_ZONES = ['Inside Campus', 'Njokerio', 'Ahero', 'Outside Campus'] as const;

const DESTINATION_OPTIONS = [
  ...EGERTON_HOSTELS,
  INSIDE_CAMPUS_ZONE,
  'Njokerio',
  'Ahero',
  OUTSIDE_CAMPUS_ZONE,
];

function isHostel(zone: string): boolean {
  return (EGERTON_HOSTELS as readonly string[]).includes(zone);
}

function previewErrandFee(
  pickupZone: string,
  deliveryZone: string,
  distanceKm: number,
  pricing: PricingConfig
): { fee: number; ruleLabel: string; isPerKm: boolean } {
  const isOutsideOrigin = pickupZone === 'Outside Campus';
  const isOutsideDest = deliveryZone === OUTSIDE_CAMPUS_ZONE;
  if (isOutsideOrigin || isOutsideDest) {
    const km = Math.max(1, Math.min(100, distanceKm || 1));
    return {
      fee: Math.round(km * pricing.offCampusPerKmRate),
      ruleLabel: `Outside-school delivery · ${km} km × KSh ${pricing.offCampusPerKmRate}/km`,
      isPerKm: true,
    };
  }
  const insideOrigin = pickupZone === 'Inside Campus';
  const insideDest = deliveryZone === INSIDE_CAMPUS_ZONE || isHostel(deliveryZone);
  if (insideOrigin && insideDest) {
    return {
      fee: pricing.insideCampusFee,
      ruleLabel: `Inside Egerton Campus flat rate (KSh ${pricing.insideCampusFee} ONLY)`,
      isPerKm: false,
    };
  }
  if (deliveryZone === 'Tatton') {
    return {
      fee: pricing.tattonFee,
      ruleLabel: `${pickupZone} → Tatton Hostels (KSh ${pricing.tattonFee} ONLY due to distance)`,
      isPerKm: false,
    };
  }
  return {
    fee: pricing.njokerioAheroStandardFee,
    ruleLabel: `${pickupZone} → ${deliveryZone} (KSh ${pricing.njokerioAheroStandardFee} standard rate)`,
    isPerKm: false,
  };
}

export const ErrandsPage: React.FC<ErrandsPageProps> = ({
  user,
  campusLocation,
  pricingConfig,
  orders = [],
  onOrderCreated,
  onNavigateToOrders,
  onRequireAuth,
}) => {
  const [mode, setMode] = useState<'errand' | 'shop_pickup'>('errand');
  const [serviceKind, setServiceKind] = useState('parcel');
  const [pickupZone, setPickupZone] = useState<string>('Inside Campus');
  const [pickupLocation, setPickupLocation] = useState('');
  const [deliveryZone, setDeliveryZone] = useState<string>(() =>
    DESTINATION_OPTIONS.includes(campusLocation) ? campusLocation : 'Hollywood'
  );
  const [block, setBlock] = useState('');
  const [room, setRoom] = useState('');
  const [customLandmark, setCustomLandmark] = useState('');
  const [distanceKm, setDistanceKm] = useState('2');

  const [itemDescription, setItemDescription] = useState('');
  const [estimatedItemCost, setEstimatedItemCost] = useState('500');
  const [contactPhone, setContactPhone] = useState(user?.phone ?? '');
  const [scheduledTime, setScheduledTime] = useState('ASAP (20-35 mins)');
  const [instructions, setInstructions] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'MPESA' | 'CASH_ON_DELIVERY'>('MPESA');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successOrder, setSuccessOrder] = useState<OrderRecord | null>(null);

  useEffect(() => {
    if (user?.phone) {
      setContactPhone((prev) => prev || user.phone);
    }
  }, [user?.phone]);

  const needsDistance = pickupZone === 'Outside Campus' || deliveryZone === OUTSIDE_CAMPUS_ZONE;
  const parsedKm = Math.max(1, Math.min(100, Number(distanceKm) || 1));

  const [serverQuote, setServerQuote] = useState<{ fee: number; ruleLabel: string } | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<{ fee: number; ruleLabel: string }>('/api/errands/quote', {
      method: 'POST',
      body: JSON.stringify({
        pickupZone,
        deliveryZone,
        distanceKm: needsDistance ? parsedKm : undefined,
      }),
    })
      .then((res) => {
        if (active) setServerQuote(res);
      })
      .catch(() => {
        // Fallback to deterministic local preview matching server pricing rules
      });
    return () => {
      active = false;
    };
  }, [pickupZone, deliveryZone, needsDistance, parsedKm]);

  const fallbackQuote = previewErrandFee(pickupZone, deliveryZone, parsedKm, pricingConfig);
  const currentFee = serverQuote?.fee ?? fallbackQuote.fee;
  const currentRuleLabel = serverQuote?.ruleLabel ?? fallbackQuote.ruleLabel;

  const options = mode === 'errand' ? ERRAND_TYPES : PICKUP_STORES;
  const estItemNum = mode === 'shop_pickup' ? Math.max(0, Number(estimatedItemCost) || 0) : 0;
  const estimatedTotal = currentFee + estItemNum;
  const hostelSelected = isHostel(deliveryZone);

  const handleModeSwitch = (nextMode: 'errand' | 'shop_pickup') => {
    setMode(nextMode);
    setServiceKind(nextMode === 'errand' ? 'parcel' : 'supermarket');
    if (nextMode === 'shop_pickup' && pickupZone === 'Inside Campus') {
      setPickupZone('Njokerio');
    }
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ order: OrderRecord }>('/api/orders/errand', {
        method: 'POST',
        body: JSON.stringify({
          orderType: mode,
          serviceKind,
          pickupZone,
          pickupLocation,
          deliveryZone,
          block: hostelSelected ? block : '',
          room: hostelSelected ? room : '',
          deliveryLocation: hostelSelected
            ? `${deliveryZone} ${block} ${room}`.trim()
            : customLandmark || deliveryZone,
          distanceKm: needsDistance ? parsedKm : undefined,
          itemDescription,
          estimatedItemCost: estItemNum,
          contactPhone: contactPhone || user.phone,
          scheduledTime,
          instructions,
          paymentMethod,
        }),
      });
      setSuccessOrder(res.order);
      setPickupLocation('');
      setItemDescription('');
      setInstructions('');
      onOrderCreated(res.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to book request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 pb-24 pt-6 sm:px-6 lg:pb-12">
      <div className="border-b border-white/[0.08] pb-5">
        <h1 className="font-display text-3xl font-extrabold text-white">
          Egerton Errands &amp; Shop Pickups
        </h1>
        <p className="mt-1 text-sm text-stone-400">
          Inside campus errands are <strong className="text-amber-400">KSh {pricingConfig.insideCampusFee} ONLY</strong> · From Njokerio &amp; Ahero:{' '}
          <strong className="text-amber-400">KSh {pricingConfig.njokerioAheroStandardFee}</strong> (Tatton Hostels{' '}
          <strong className="text-amber-400">KSh {pricingConfig.tattonFee} ONLY</strong>) · Outside-to-outside charged per KM.
        </p>
      </div>

      {/* Mode Switch */}
      <div className="mt-5 grid grid-cols-2 gap-2 rounded-2xl bg-[#181614] p-1.5 border border-white/[0.08] max-w-md">
        <button
          type="button"
          onClick={() => handleModeSwitch('errand')}
          className={`min-h-[42px] rounded-xl text-xs font-bold transition-all cursor-pointer ${
            mode === 'errand'
              ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-[#12100E]'
              : 'text-stone-300 hover:text-white'
          }`}
        >
          Errands &amp; Dispatch
        </button>
        <button
          type="button"
          onClick={() => handleModeSwitch('shop_pickup')}
          className={`min-h-[42px] rounded-xl text-xs font-bold transition-all cursor-pointer ${
            mode === 'shop_pickup'
              ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-[#12100E]'
              : 'text-stone-300 hover:text-white'
          }`}
        >
          Shop &amp; Supermarket Pickups
        </button>
      </div>

      {successOrder && (
        <div className="mt-5 flex items-center justify-between gap-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
            <div>
              <p className="font-bold">Request {successOrder.order_number} scheduled</p>
              <p className="text-xs text-emerald-300/80">
                Total charge: KSh {successOrder.total_amount} (Delivery KSh {successOrder.delivery_fee}). Track live in Orders.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Service Type Cards + Transparent Egerton Rates */}
        <div className="lg:col-span-5 space-y-3">
          <h2 className="text-sm font-bold text-stone-200">
            {mode === 'errand' ? 'Select Dispatch Service' : 'Select Store Type'}
          </h2>
          {options.map((opt) => {
            const Icon = opt.icon;
            const active = serviceKind === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setServiceKind(opt.id)}
                className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                  active
                    ? 'border-amber-500 bg-[#211D18]'
                    : 'border-white/[0.08] bg-[#181614] hover:border-white/25'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                      active ? 'bg-amber-500 text-[#12100E]' : 'bg-[#26221D] text-amber-400'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-white">{opt.label}</p>
                    <p className="text-xs text-stone-400">{opt.desc}</p>
                  </div>
                </div>
              </button>
            );
          })}

          <div className="rounded-2xl border border-amber-500/20 bg-[#151310] p-4 text-xs space-y-2">
            <p className="font-bold text-amber-400 flex items-center gap-1.5">
              <Info className="h-3.5 w-3.5" />
              Egerton Transparent Delivery Rates
            </p>
            <p className="text-stone-300">• Inside Campus → Inside Campus: <strong>KSh {pricingConfig.insideCampusFee} ONLY</strong></p>
            <p className="text-stone-300">• Njokerio / Ahero → Hostels: <strong>KSh {pricingConfig.njokerioAheroStandardFee}</strong></p>
            <p className="text-stone-300">• Njokerio / Ahero → Tatton Hostels: <strong>KSh {pricingConfig.tattonFee} ONLY</strong></p>
            <p className="text-stone-400">• Outside-to-Outside: <strong>KSh {pricingConfig.offCampusPerKmRate}/km</strong> (per-KM rate)</p>
            <div className="pt-2 border-t border-white/[0.06]">
              <p className="text-[11px] font-semibold text-stone-400 mb-1.5">Quick Route Presets:</p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setMode('errand');
                    setServiceKind('campus_errand');
                    setPickupZone('Inside Campus');
                    setPickupLocation('Library / Main Gate');
                    setDeliveryZone('Hollywood');
                  }}
                  className="rounded-lg border border-white/10 bg-[#1B1814] px-2.5 py-1 text-[11px] font-semibold text-stone-200 hover:border-amber-500/40 cursor-pointer"
                >
                  Campus → Hollywood (KSh {pricingConfig.insideCampusFee})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('shop_pickup');
                    setServiceKind('supermarket');
                    setPickupZone('Njokerio');
                    setPickupLocation('Njokerio QuickMart / Kiosk');
                    setDeliveryZone('Buruburu');
                  }}
                  className="rounded-lg border border-white/10 bg-[#1B1814] px-2.5 py-1 text-[11px] font-semibold text-stone-200 hover:border-amber-500/40 cursor-pointer"
                >
                  Njokerio → Buruburu (KSh {pricingConfig.njokerioAheroStandardFee})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPickupZone('Njokerio');
                    setDeliveryZone('Tatton');
                  }}
                  className="rounded-lg border border-white/10 bg-[#1B1814] px-2.5 py-1 text-[11px] font-semibold text-stone-200 hover:border-amber-500/40 cursor-pointer"
                >
                  Njokerio → Tatton (KSh {pricingConfig.tattonFee})
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Booking Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 space-y-4 rounded-3xl border border-white/[0.08] bg-[#181614] p-5 sm:p-6"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="errand-pickup-zone" className="block text-xs font-medium text-stone-300">
                Pickup Zone
              </label>
              <select
                id="errand-pickup-zone"
                value={pickupZone}
                onChange={(e) => setPickupZone(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
              >
                {PICKUP_ZONES.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="errand-pickup" className="block text-xs font-medium text-stone-300">
                {mode === 'errand' ? 'Exact Pickup Spot' : 'Shop / Supermarket Name'}
              </label>
              <input
                id="errand-pickup"
                type="text"
                required
                value={pickupLocation}
                onChange={(e) => setPickupLocation(e.target.value)}
                placeholder={
                  pickupZone === 'Inside Campus'
                    ? 'e.g., Library / Main Gate / FTC'
                    : 'e.g., Njokerio Stage / Ahero Centre'
                }
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-white/[0.06] bg-[#12100E] p-4">
            <div>
              <label htmlFor="errand-dest-zone" className="block text-xs font-medium text-stone-300">
                Drop-off Hostel / Zone
              </label>
              <select
                id="errand-dest-zone"
                value={deliveryZone}
                onChange={(e) => setDeliveryZone(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
              >
                <optgroup label="Egerton Hostels">
                  {EGERTON_HOSTELS.map((h) => (
                    <option key={h} value={h}>
                      {h} Hostel {h === 'Tatton' ? '(KSh 65 from Njokerio/Ahero)' : ''}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Campus & Surrounding Zones">
                  <option value={INSIDE_CAMPUS_ZONE}>{INSIDE_CAMPUS_ZONE}</option>
                  <option value="Njokerio">Njokerio</option>
                  <option value="Ahero">Ahero</option>
                  <option value={OUTSIDE_CAMPUS_ZONE}>{OUTSIDE_CAMPUS_ZONE} (Per KM)</option>
                </optgroup>
              </select>
            </div>

            {hostelSelected ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="errand-block" className="block text-xs font-medium text-stone-300">
                    Block (Fill manually)
                  </label>
                  <input
                    id="errand-block"
                    type="text"
                    required
                    value={block}
                    onChange={(e) => setBlock(e.target.value)}
                    placeholder="e.g., Block A"
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-sm text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="errand-room" className="block text-xs font-medium text-stone-300">
                    Room (Fill manually)
                  </label>
                  <input
                    id="errand-room"
                    type="text"
                    required
                    value={room}
                    onChange={(e) => setRoom(e.target.value)}
                    placeholder="e.g., Room 12"
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-sm text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label htmlFor="errand-dest-landmark" className="block text-xs font-medium text-stone-300">
                  Exact Building / Gate / Off-Campus Address
                </label>
                <input
                  id="errand-dest-landmark"
                  type="text"
                  required
                  value={customLandmark}
                  onChange={(e) => setCustomLandmark(e.target.value)}
                  placeholder="e.g., Engineering Block Room 4 or Nakuru Road landmark"
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2 text-sm text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
            )}

            {needsDistance && (
              <div>
                <label htmlFor="errand-km" className="block text-xs font-medium text-amber-300">
                  Estimated Distance (KM) · Outside-school rate KSh {pricingConfig.offCampusPerKmRate}/km
                </label>
                <input
                  id="errand-km"
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={distanceKm}
                  onChange={(e) => setDistanceKm(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2 text-sm text-white tabular-nums focus:border-amber-500 focus:outline-none"
                />
              </div>
            )}
          </div>

          <div>
            <label htmlFor="errand-desc" className="block text-xs font-medium text-stone-300">
              {mode === 'errand' ? 'Item Description & Handling Notes' : 'Shopping List (Items & Quantities)'}
            </label>
            <textarea
              id="errand-desc"
              rows={3}
              required
              value={itemDescription}
              onChange={(e) => setItemDescription(e.target.value)}
              placeholder={
                mode === 'errand'
                  ? 'e.g., Laptop bag + charger from Library desk to Hollywood Block B Room 5'
                  : 'e.g., 2x Brookside Milk 500ml, 1x Festo Bread, 1x Sugar 1kg'
              }
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {mode === 'shop_pickup' && (
              <div>
                <label htmlFor="errand-cost" className="block text-xs font-medium text-stone-300">
                  Est. Goods Cost (KSh)
                </label>
                <input
                  id="errand-cost"
                  type="number"
                  min={0}
                  max={50000}
                  value={estimatedItemCost}
                  onChange={(e) => setEstimatedItemCost(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none tabular-nums"
                />
              </div>
            )}

            <div>
              <label htmlFor="errand-phone" className="block text-xs font-medium text-stone-300">
                Contact Phone
              </label>
              <input
                id="errand-phone"
                type="tel"
                required
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="0748 088 655"
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="errand-time" className="block text-xs font-medium text-stone-300">
                Schedule Window
              </label>
              <select
                id="errand-time"
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
              >
                <option value="ASAP (20-35 mins)">ASAP (20-35 mins)</option>
                <option value="Today · 1:00 PM">Today · 1:00 PM</option>
                <option value="Today · 5:30 PM">Today · 5:30 PM</option>
                <option value="Tomorrow · 9:00 AM">Tomorrow · 9:00 AM</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="errand-instructions" className="block text-xs font-medium text-stone-300">
              Rider Instructions (Optional)
            </label>
            <input
              id="errand-instructions"
              type="text"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="e.g., Call on arrival at hostel gate"
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
            />
          </div>

          <VerifiedPaymentAlert audience="client" compact />

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#12100E] p-4">
            <div className="text-xs space-y-0.5 tabular-nums">
              <p className="text-stone-400">
                Rate: <span className="font-semibold text-stone-200">{currentRuleLabel}</span>
              </p>
              <p className="text-stone-400">
                Delivery Fee: <span className="font-semibold text-white">KSh {currentFee}</span>
                {mode === 'shop_pickup' && ` · Est. Goods Budget: KSh ${estItemNum}`}
              </p>
              <p className="text-base font-extrabold text-amber-400">
                Estimated Total: KSh {estimatedTotal}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod(paymentMethod === 'MPESA' ? 'CASH_ON_DELIVERY' : 'MPESA')}
                className="rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-stone-200 cursor-pointer"
              >
                {paymentMethod === 'MPESA' ? 'M-Pesa' : 'Cash on Delivery'}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-5 text-sm font-extrabold text-[#12100E] hover:brightness-105 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Booking...' : user ? 'Confirm Dispatch' : 'Sign In to Book'}
              </button>
            </div>
          </div>

          {error && <p className="text-xs font-medium text-red-300">{error}</p>}
        </form>
      </div>

      {/* Live Active Errands & Pickups Tracking Queue */}
      {user && (() => {
        const userErrands = orders.filter(
          (o) => o.order_type === 'errand' || o.order_type === 'shop_pickup'
        );
        if (userErrands.length === 0) return null;
        return (
          <section className="mt-8 rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Truck className="h-4.5 w-4.5 text-amber-400" />
                <h2 className="font-display text-lg font-extrabold text-white">
                  Your Errands &amp; Pickups ({userErrands.length})
                </h2>
              </div>
              {onNavigateToOrders && (
                <button
                  type="button"
                  onClick={onNavigateToOrders}
                  className="inline-flex items-center gap-1 text-xs font-bold text-amber-400 hover:underline cursor-pointer"
                >
                  <span>Track Full Timeline</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {userErrands.slice(0, 4).map((ord) => (
                <div
                  key={ord.id}
                  className="rounded-2xl border border-white/[0.06] bg-[#12100E] p-3.5 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-amber-400">{ord.order_number}</span>
                    <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                      {ord.status}
                    </span>
                  </div>
                  <p className="font-semibold text-white truncate">
                    {ord.errand_details?.pickupLocation} → {ord.delivery_location}
                  </p>
                  <p className="text-stone-400 truncate">{ord.errand_details?.itemDescription}</p>
                  <div className="flex items-center justify-between text-[11px] text-stone-400 pt-1 border-t border-white/[0.05] tabular-nums">
                    <span>Fee: KSh {ord.delivery_fee}</span>
                    <span className="font-bold text-white">Total: KSh {ord.total_amount}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })()}
    </div>
  );
};
