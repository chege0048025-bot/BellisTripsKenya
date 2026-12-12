import React, { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ChefHat,
  Clock,
  RefreshCw,
  Star,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { apiRequest } from '../api/client';

interface DailyRevenuePoint {
  date: string;
  label: string;
  grossRevenue: number;
  paidRevenue: number;
  deliveryFees: number;
  ordersCount: number;
  foodOrders: number;
  errandOrders: number;
}

interface PeakHourPoint {
  hour: number;
  hourLabel: string;
  shortLabel: string;
  ordersCount: number;
  grossRevenue: number;
  foodCount: number;
  errandCount: number;
  isPeak: boolean;
}

interface TopKitchenMetric {
  kitchenId: string;
  kitchenName: string;
  campusArea: string;
  grossRevenue: number;
  ordersCount: number;
  unitsSold: number;
  avgOrderValue: number;
  rating: number;
  isOpen: boolean;
}

interface AdminAnalyticsPayload {
  daysWindow: number;
  timezone: string;
  generatedAt: string;
  summary: {
    todayGrossRevenue: number;
    todayOrdersCount: number;
    windowGrossRevenue: number;
    windowPaidRevenue: number;
    windowOrdersCount: number;
    avgOrderValue: number;
    peakHourLabel: string;
    peakHourOrders: number;
    topKitchenName: string;
    topKitchenRevenue: number;
    completionRate: number;
    paidSharePercent: number;
  };
  dailyRevenue: DailyRevenuePoint[];
  peakHours: PeakHourPoint[];
  topKitchens: TopKitchenMetric[];
}

interface AdminAnalyticsTabProps {
  realtimeRefreshTick: number;
  wsConnected?: boolean;
}

function formatKsh(value: number): string {
  return `KSh ${Math.round(value).toLocaleString('en-KE')}`;
}

function formatCompactAxis(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(value % 1_000 === 0 ? 0 : 1)}k`;
  return String(value);
}

interface ChartTooltipProps<T> {
  active?: boolean;
  payload?: Array<{ payload?: T }>;
}

const RevenueTooltip: React.FC<ChartTooltipProps<DailyRevenuePoint>> = ({ active, payload }) => {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="rounded-xl border border-white/15 bg-[#12100E]/95 px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur-md">
      <p className="font-bold text-white">{row.label} ({row.date})</p>
      <div className="mt-1.5 space-y-1 tabular-nums">
        <p className="flex items-center justify-between gap-4 text-amber-300">
          <span>Gross Revenue</span>
          <strong className="font-mono">{formatKsh(row.grossRevenue)}</strong>
        </p>
        <p className="flex items-center justify-between gap-4 text-emerald-300">
          <span>Paid Verified</span>
          <strong className="font-mono">{formatKsh(row.paidRevenue)}</strong>
        </p>
        <p className="flex items-center justify-between gap-4 text-stone-300">
          <span>Delivery Fees</span>
          <strong className="font-mono">{formatKsh(row.deliveryFees)}</strong>
        </p>
        <p className="flex items-center justify-between gap-4 border-t border-white/10 pt-1 text-stone-400">
          <span>Orders</span>
          <strong className="font-mono text-white">
            {row.ordersCount} ({row.foodOrders} food · {row.errandOrders} errand)
          </strong>
        </p>
      </div>
    </div>
  );
};

const PeakHourTooltip: React.FC<ChartTooltipProps<PeakHourPoint>> = ({ active, payload }) => {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="rounded-xl border border-white/15 bg-[#12100E]/95 px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur-md">
      <p className="font-bold text-white">
        {row.hourLabel} EAT {row.isPeak ? '· Peak Hour' : ''}
      </p>
      <div className="mt-1.5 space-y-1 tabular-nums">
        <p className="flex items-center justify-between gap-4 text-amber-300">
          <span>Orders Volume</span>
          <strong className="font-mono">{row.ordersCount}</strong>
        </p>
        <p className="flex items-center justify-between gap-4 text-stone-300">
          <span>Gross Value</span>
          <strong className="font-mono">{formatKsh(row.grossRevenue)}</strong>
        </p>
        <p className="flex items-center justify-between gap-4 text-stone-400">
          <span>Mix</span>
          <strong className="font-mono">
            {row.foodCount} food · {row.errandCount} errand
          </strong>
        </p>
      </div>
    </div>
  );
};

const KitchenTooltip: React.FC<ChartTooltipProps<TopKitchenMetric>> = ({ active, payload }) => {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="rounded-xl border border-white/15 bg-[#12100E]/95 px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur-md">
      <p className="font-bold text-white">{row.kitchenName}</p>
      <p className="text-[11px] text-stone-400">{row.campusArea}</p>
      <div className="mt-1.5 space-y-1 tabular-nums">
        <p className="flex items-center justify-between gap-4 text-amber-300">
          <span>Gross Meal Sales</span>
          <strong className="font-mono">{formatKsh(row.grossRevenue)}</strong>
        </p>
        <p className="flex items-center justify-between gap-4 text-stone-300">
          <span>Orders / Portions</span>
          <strong className="font-mono">
            {row.ordersCount} orders · {row.unitsSold} sold
          </strong>
        </p>
        <p className="flex items-center justify-between gap-4 text-stone-400">
          <span>Avg Basket</span>
          <strong className="font-mono">{formatKsh(row.avgOrderValue)}</strong>
        </p>
      </div>
    </div>
  );
};

export const AdminAnalyticsTab: React.FC<AdminAnalyticsTabProps> = ({
  realtimeRefreshTick,
  wsConnected = false,
}) => {
  const [daysWindow, setDaysWindow] = useState<7 | 14 | 30>(14);
  const [hoursScope, setHoursScope] = useState<'active' | 'all'>('active');
  const [data, setData] = useState<AdminAnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAnalytics = useCallback(async () => {
    setError(null);
    try {
      const res = await apiRequest<AdminAnalyticsPayload>(
        `/api/admin/analytics?days=${daysWindow}`
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [daysWindow]);

  useEffect(() => {
    void fetchAnalytics();
  }, [fetchAnalytics, realtimeRefreshTick]);

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-24 animate-pulse rounded-2xl border border-white/[0.08] bg-[#181614]"
            />
          ))}
        </div>
        <div className="h-80 animate-pulse rounded-2xl border border-white/[0.08] bg-[#181614]" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="h-72 animate-pulse rounded-2xl border border-white/[0.08] bg-[#181614]" />
          <div className="h-72 animate-pulse rounded-2xl border border-white/[0.08] bg-[#181614]" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-2xl border border-red-500/30 bg-[#181614] p-6 text-center space-y-3">
        <p className="text-sm text-red-300">{error}</p>
        <button
          type="button"
          onClick={() => void fetchAnalytics()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-[#12100E] cursor-pointer whitespace-nowrap"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry Analytics
        </button>
      </div>
    );
  }

  if (!data) return null;

  const displayedHours =
    hoursScope === 'active'
      ? data.peakHours.filter((h) => h.hour >= 6 && h.hour <= 23)
      : data.peakHours;

  const topKitchenChartRows = data.topKitchens.slice(0, 8).map((k) => ({
    ...k,
    shortName: k.kitchenName.length > 18 ? `${k.kitchenName.slice(0, 17)}…` : k.kitchenName,
  }));

  const hasAnyOrders = data.summary.windowOrdersCount > 0 || data.peakHours.some((h) => h.ordersCount > 0);

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#181614] px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4.5 w-4.5 text-amber-400 shrink-0" />
            <h2 className="font-display text-lg font-extrabold text-white">
              Live Operations &amp; Revenue Telemetry
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-stone-400">
            Real-time East Africa Time ({data.timezone}) metrics · Updated{' '}
            <span className="font-mono text-stone-300 tabular-nums">
              {new Date(data.generatedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </span>
            {wsConnected ? ' · Live stream synced' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-white/10 bg-[#12100E] p-1">
            {([7, 14, 30] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDaysWindow(d)}
                className={`min-h-[30px] rounded-lg px-3 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  daysWindow === d
                    ? 'bg-amber-500 text-[#12100E]'
                    : 'text-stone-400 hover:text-white'
                }`}
              >
                {d} Days
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void fetchAnalytics()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#12100E] px-3 text-xs font-semibold text-stone-200 hover:border-amber-500/40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5 text-amber-400" />
            Refresh Charts
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-white/[0.08] bg-[#181614] p-4">
          <div className="flex items-center justify-between text-xs text-stone-400">
            <span>Today&apos;s Gross Revenue</span>
            <Wallet className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold text-white tabular-nums">
            {formatKsh(data.summary.todayGrossRevenue)}
          </p>
          <p className="mt-1 text-[11px] text-stone-400 tabular-nums">
            {data.summary.todayOrdersCount} order{data.summary.todayOrdersCount === 1 ? '' : 's'} today
          </p>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#181614] p-4">
          <div className="flex items-center justify-between text-xs text-stone-400">
            <span>{daysWindow}-Day Gross Revenue</span>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold text-emerald-400 tabular-nums">
            {formatKsh(data.summary.windowGrossRevenue)}
          </p>
          <p className="mt-1 text-[11px] text-stone-400 tabular-nums">
            {data.summary.paidSharePercent}% verified paid · Avg {formatKsh(data.summary.avgOrderValue)}
          </p>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#181614] p-4">
          <div className="flex items-center justify-between text-xs text-stone-400">
            <span>Peak Order Hour</span>
            <Clock className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-xl font-extrabold text-amber-300 tabular-nums truncate">
            {data.summary.peakHourLabel}
          </p>
          <p className="mt-1 text-[11px] text-stone-400 tabular-nums">
            {data.summary.peakHourOrders > 0
              ? `${data.summary.peakHourOrders} orders at peak window`
              : 'Waiting for first order wave'}
          </p>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#181614] p-4">
          <div className="flex items-center justify-between text-xs text-stone-400">
            <span>Top Performing Kitchen</span>
            <ChefHat className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 font-display text-lg font-extrabold text-white truncate">
            {data.summary.topKitchenName}
          </p>
          <p className="mt-1 text-[11px] text-stone-400 tabular-nums">
            {data.summary.topKitchenRevenue > 0
              ? `${formatKsh(data.summary.topKitchenRevenue)} meal sales`
              : `${data.topKitchens.length} kitchens ready`}
          </p>
        </div>
      </div>

      {/* Chart 1: Daily Gross Revenue */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#181614] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-extrabold text-white">
              Daily Gross Revenue ({daysWindow} Days)
            </h3>
            <p className="text-xs text-stone-400">
              Gross non-cancelled order value vs. verified paid settlement across food &amp; errands.
            </p>
          </div>
          <div className="flex items-center gap-4 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1.5 text-amber-300">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" />
              Gross Revenue
            </span>
            <span className="inline-flex items-center gap-1.5 text-emerald-300">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" />
              Verified Paid
            </span>
          </div>
        </div>

        {!hasAnyOrders && (
          <div className="rounded-xl border border-white/[0.06] bg-[#12100E] px-4 py-2.5 text-xs text-stone-400">
            Baseline view active — live orders placed by students and community users immediately plot here in real time.
          </div>
        )}

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <AreaChart
              data={data.dailyRevenue}
              margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient id="bellisGrossGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#F59E0B" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="bellisPaidGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10B981" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis
                dataKey="label"
                stroke="#78716C"
                tick={{ fill: '#A8A29E', fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
              />
              <YAxis
                stroke="#78716C"
                tick={{ fill: '#A8A29E', fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                tickFormatter={formatCompactAxis}
                width={46}
              />
              <Tooltip content={<RevenueTooltip />} />
              <Area
                type="monotone"
                dataKey="grossRevenue"
                name="Gross Revenue"
                stroke="#F59E0B"
                strokeWidth={2.4}
                fillOpacity={1}
                fill="url(#bellisGrossGrad)"
                activeDot={{ r: 5, fill: '#F59E0B', stroke: '#12100E', strokeWidth: 2 }}
              />
              <Area
                type="monotone"
                dataKey="paidRevenue"
                name="Paid Verified"
                stroke="#10B981"
                strokeWidth={1.8}
                strokeDasharray="4 4"
                fillOpacity={1}
                fill="url(#bellisPaidGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Chart 2 & Chart 3 Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Chart 2: Peak Order Hours */}
        <section className="lg:col-span-6 rounded-2xl border border-white/[0.08] bg-[#181614] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-extrabold text-white">
                Peak Order Hours (EAT)
              </h3>
              <p className="text-xs text-stone-400">
                Hourly campus rush distribution for dispatch staffing &amp; rider shifts.
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-white/10 bg-[#12100E] p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setHoursScope('active')}
                className={`rounded-md px-2.5 py-1 whitespace-nowrap cursor-pointer ${
                  hoursScope === 'active'
                    ? 'bg-amber-500 text-[#12100E]'
                    : 'text-stone-400 hover:text-white'
                }`}
              >
                06:00–23:00
              </button>
              <button
                type="button"
                onClick={() => setHoursScope('all')}
                className={`rounded-md px-2.5 py-1 whitespace-nowrap cursor-pointer ${
                  hoursScope === 'all'
                    ? 'bg-amber-500 text-[#12100E]'
                    : 'text-stone-400 hover:text-white'
                }`}
              >
                24h Full
              </button>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={displayedHours}
                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis
                  dataKey="shortLabel"
                  stroke="#78716C"
                  tick={{ fill: '#A8A29E', fontSize: 10 }}
                  tickLine={false}
                  axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
                />
                <YAxis
                  allowDecimals={false}
                  stroke="#78716C"
                  tick={{ fill: '#A8A29E', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip content={<PeakHourTooltip />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                <Bar dataKey="ordersCount" name="Orders" radius={[5, 5, 0, 0]} maxBarSize={24}>
                  {displayedHours.map((entry) => (
                    <Cell
                      key={`hr-${entry.hour}`}
                      fill={entry.isPeak && entry.ordersCount > 0 ? '#F59E0B' : '#57534E'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Chart 3: Top-Performing Kitchens */}
        <section className="lg:col-span-6 rounded-2xl border border-white/[0.08] bg-[#181614] p-5 space-y-4">
          <div>
            <h3 className="font-display text-base font-extrabold text-white">
              Top-Performing Kitchens (KSh)
            </h3>
            <p className="text-xs text-stone-400">
              Ranked partner kitchens by live gross meal revenue &amp; fulfilled baskets.
            </p>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={topKitchenChartRows}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 4, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" horizontal={false} />
                <XAxis
                  type="number"
                  stroke="#78716C"
                  tick={{ fill: '#A8A29E', fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
                  tickFormatter={formatCompactAxis}
                />
                <YAxis
                  type="category"
                  dataKey="shortName"
                  width={118}
                  stroke="#78716C"
                  tick={{ fill: '#E7E5E4', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip content={<KitchenTooltip />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                <Bar dataKey="grossRevenue" name="Gross Sales" radius={[0, 6, 6, 0]} maxBarSize={20}>
                  {topKitchenChartRows.map((entry, idx) => (
                    <Cell
                      key={entry.kitchenId}
                      fill={idx === 0 && entry.grossRevenue > 0 ? '#F59E0B' : idx < 3 ? '#D97706' : '#10B981'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Partner Kitchens Leaderboard Table */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#181614] overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <h3 className="font-display text-sm font-extrabold text-white">
            Kitchen Performance Breakdown ({data.topKitchens.length} Partner Hotels)
          </h3>
          <span className="text-[11px] font-mono text-stone-400 tabular-nums">
            Completion {data.summary.completionRate}%
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.06] text-[11px] uppercase tracking-wider text-stone-400">
                <th className="px-5 py-3 font-semibold">Kitchen</th>
                <th className="px-4 py-3 font-semibold">Campus Area</th>
                <th className="px-4 py-3 text-right font-semibold">Orders</th>
                <th className="px-4 py-3 text-right font-semibold">Portions</th>
                <th className="px-4 py-3 text-right font-semibold">Avg Basket</th>
                <th className="px-4 py-3 text-right font-semibold">Gross Sales</th>
                <th className="px-5 py-3 text-right font-semibold">Rating</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] tabular-nums">
              {data.topKitchens.map((k, idx) => (
                <tr key={k.kitchenId} className="hover:bg-white/[0.02]">
                  <td className="px-5 py-2.5 font-semibold text-white whitespace-nowrap">
                    <span className="mr-2 font-mono text-[11px] text-stone-500">
                      #{idx + 1}
                    </span>
                    {k.kitchenName}
                  </td>
                  <td className="px-4 py-2.5 text-stone-400 whitespace-nowrap">{k.campusArea}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-stone-200">{k.ordersCount}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-stone-300">{k.unitsSold}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-stone-300">
                    {formatKsh(k.avgOrderValue)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono font-bold text-amber-400">
                    {formatKsh(k.grossRevenue)}
                  </td>
                  <td className="px-5 py-2.5 text-right font-mono text-stone-200">
                    <span className="inline-flex items-center gap-1">
                      <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                      {k.rating.toFixed(1)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
