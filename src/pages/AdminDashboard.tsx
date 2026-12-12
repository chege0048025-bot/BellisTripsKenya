import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Bell,
  CheckCircle2,
  ChefHat,
  CreditCard,
  Download,
  Edit3,
  FileSearch,
  Gift,
  LayoutDashboard,
  MessageSquare,
  Package,
  Radio,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Star,
  Store,
  Tag,
  Trash2,
  TrendingUp,
  Truck,
  Users,
  Utensils,
  X,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { AdminAnalyticsTab } from '../components/AdminAnalyticsTab';
import { AdminRiderManagement } from '../components/AdminRiderManagement';
import { HotelBrandCover } from '../components/HotelBrandCover';
import { TopRidersLeaderboard } from '../components/TopRidersLeaderboard';
import { VerifiedPaymentAlert } from '../components/VerifiedPaymentAlert';
import type {
  AccountType,
  AuthUser,
  Kitchen,
  Meal,
  OrderRecord,
  PromoCode,
  PromotionBanner,
  RewardTransaction,
  RiderProfile,
  SupportTicket,
  TopRiderLeaderboardEntry,
  UserRole,
} from '../types/bellis';

interface AdminDashboardProps {
  user: AuthUser;
  permissions: string[];
  meals: Meal[];
  kitchens: Kitchen[];
  wsConnected?: boolean;
  realtimeRefreshTick?: number;
  onRefreshCatalog: () => void;
}

type AdminSection =
  | 'overview'
  | 'analytics'
  | 'orders'
  | 'customers'
  | 'kitchens'
  | 'meals'
  | 'errands'
  | 'shop_pickups'
  | 'riders'
  | 'payments'
  | 'rewards'
  | 'referrals'
  | 'promotions'
  | 'announcements'
  | 'reviews'
  | 'reports'
  | 'staff'
  | 'audit_logs'
  | 'settings';

interface AdminOverviewData {
  stats: {
    totalOrders: number;
    pendingOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    totalSales: number;
    pendingPayments: number;
    activeCustomers: number;
    pendingRewardApprovals: number;
    pointsIssued: number;
  };
  popularMeals: Array<{ id: string; name: string; base_price: number; rating: number; review_count: number }>;
  activeKitchens: Array<{ id: string; name: string; campus_area: string; rating: number; is_open: number }>;
  topRiders?: TopRiderLeaderboardEntry[];
}

interface AdminCustomerRow {
  id: string;
  email: string;
  name: string;
  phone: string;
  campus_location: string;
  role: UserRole;
  account_type: AccountType;
  referral_code: string;
  created_at: string;
  orderCount: number;
  wallet: {
    availablePoints: number;
    pendingPoints: number;
    lifetimeEarned: number;
    pointsRedeemed: number;
  };
}

interface StaffUserRow {
  id: string;
  email: string;
  name: string;
  phone: string;
  role: UserRole;
  created_at: string;
}

interface AuditLogRow {
  id: string;
  actor_id: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  details: Record<string, unknown>;
  suspicious_flag: boolean;
  created_at: string;
}

interface SettingRow {
  key: string;
  value: string;
  updated_at: string;
}

interface AdminReviewRow {
  id: string;
  user_name: string;
  kitchen_name: string | null;
  meal_name: string | null;
  rating: number;
  comment: string;
  created_at: string;
}

interface SecuritySummaryData {
  activeSessions: number;
  staffSessionsCount: number;
  customerSessionsCount: number;
  suspiciousLast24h: number;
  activeLockoutsCount: number;
  realtime: { connectedClients: number; staffClients: number };
}

const ORDER_STATUSES = [
  'ORDER_RECEIVED',
  'AWAITING_CONFIRMATION',
  'CONFIRMED',
  'PREPARING',
  'READY_FOR_PICKUP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
];

const VALID_NEXT_STATUS_MAP: Record<string, string[]> = {
  ORDER_RECEIVED: ['AWAITING_CONFIRMATION', 'CONFIRMED', 'CANCELLED'],
  AWAITING_CONFIRMATION: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'CANCELLED'],
  READY_FOR_PICKUP: ['OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
};

const QUICK_NEXT_ACTION: Record<string, { next: string; label: string }> = {
  ORDER_RECEIVED: { next: 'CONFIRMED', label: 'Confirm Order' },
  AWAITING_CONFIRMATION: { next: 'CONFIRMED', label: 'Confirm Order' },
  CONFIRMED: { next: 'PREPARING', label: 'Start Preparing' },
  PREPARING: { next: 'OUT_FOR_DELIVERY', label: 'Dispatch Rider' },
  READY_FOR_PICKUP: { next: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' },
  OUT_FOR_DELIVERY: { next: 'DELIVERED', label: 'Mark Delivered' },
};

const PAYMENT_STATUSES = ['PENDING', 'PAID', 'COD_DUE', 'FAILED', 'REFUNDED'];

const NAV_ITEMS: Array<{
  id: AdminSection;
  label: string;
  perm: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', perm: 'view_overview', icon: LayoutDashboard },
  { id: 'analytics', label: 'Visual Analytics', perm: 'view_overview', icon: TrendingUp },
  { id: 'orders', label: 'Orders', perm: 'manage_orders', icon: Package },
  { id: 'rewards', label: 'Reward Approvals', perm: 'view_overview', icon: Award },
  { id: 'referrals', label: 'Referrals', perm: 'view_overview', icon: Gift },
  { id: 'customers', label: 'Customers', perm: 'view_overview', icon: Users },
  { id: 'kitchens', label: 'Kitchens', perm: 'manage_kitchens', icon: ChefHat },
  { id: 'meals', label: 'Meals & Menu', perm: 'manage_meals', icon: Utensils },
  { id: 'errands', label: 'Errands', perm: 'manage_orders', icon: Store },
  { id: 'shop_pickups', label: 'Shop Pickups', perm: 'manage_orders', icon: ShoppingBag },
  { id: 'riders', label: 'Rider Management', perm: 'manage_riders', icon: Truck },
  { id: 'payments', label: 'Payments', perm: 'manage_orders', icon: CreditCard },
  { id: 'promotions', label: 'Promotions', perm: 'manage_promotions', icon: Tag },
  { id: 'announcements', label: 'Announcements', perm: 'send_announcements', icon: Bell },
  { id: 'reviews', label: 'Reviews & Support', perm: 'view_overview', icon: MessageSquare },
  { id: 'reports', label: 'Reports', perm: 'view_overview', icon: BarChart3 },
  { id: 'staff', label: 'Staff & RBAC', perm: 'manage_staff', icon: ShieldAlert },
  { id: 'audit_logs', label: 'Audit Logs', perm: 'view_audit_logs', icon: FileSearch },
  { id: 'settings', label: 'App Settings', perm: 'manage_settings', icon: Settings },
];

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  permissions,
  meals,
  kitchens,
  wsConnected = false,
  realtimeRefreshTick = 0,
  onRefreshCatalog,
}) => {
  const isAuthorizedAdmin = user.email.trim().toLowerCase() === 'simonkaranjac@gmail.com';
  const hasPerm = useCallback(
    (perm: string) =>
      isAuthorizedAdmin && (user.role === 'super_admin' || permissions.includes(perm)),
    [isAuthorizedAdmin, user.role, permissions]
  );

  const visibleNav = NAV_ITEMS.filter((n) => hasPerm(n.perm));
  const [section, setSection] = useState<AdminSection>(visibleNav[0]?.id ?? 'overview');
  const [notice, setNotice] = useState<{ ok: boolean; msg: string } | null>(null);

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [dispatchNotes, setDispatchNotes] = useState<Record<string, string>>({});
  const [customers, setCustomers] = useState<AdminCustomerRow[]>([]);
  const [rewardTxs, setRewardTxs] = useState<RewardTransaction[]>([]);
  const [rewardStatusFilter, setRewardStatusFilter] = useState('ALL');
  const [rewardSearch, setRewardSearch] = useState('');
  const [selectedTxIds, setSelectedTxIds] = useState<string[]>([]);
  const [inspectTx, setInspectTx] = useState<RewardTransaction | null>(null);
  const [reviewReason, setReviewReason] = useState('');

  const [promoCodes, setPromoCodes] = useState<PromoCode[]>([]);
  const [promotions, setPromotions] = useState<PromotionBanner[]>([]);
  const [reviews, setReviews] = useState<AdminReviewRow[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [staffUsers, setStaffUsers] = useState<StaffUserRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [securitySummary, setSecuritySummary] = useState<SecuritySummaryData | null>(null);
  const [settingsRows, setSettingsRows] = useState<SettingRow[]>([]);
  const [fleetRiders, setFleetRiders] = useState<RiderProfile[]>([]);

  // Orders filtering & quick dispatch state
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('ALL');
  const [orderPaymentFilter, setOrderPaymentFilter] = useState('ALL');
  const [quickRiderByOrder, setQuickRiderByOrder] = useState<Record<string, string>>({});
  const [busyQuickAssignId, setBusyQuickAssignId] = useState<string | null>(null);

  // Customers search, filter & direct alert modal state
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerTypeFilter, setCustomerTypeFilter] = useState<'ALL' | 'client' | 'applicant' | 'rider'>('ALL');
  const [notifyCustomer, setNotifyCustomer] = useState<AdminCustomerRow | null>(null);
  const [notifyTitle, setNotifyTitle] = useState('');
  const [notifyBody, setNotifyBody] = useState('');
  const [busyNotify, setBusyNotify] = useState(false);

  // Meals search/filter, edit modal & delete confirm state
  const [mealSearch, setMealSearch] = useState('');
  const [mealKitchenFilter, setMealKitchenFilter] = useState('ALL');
  const [editingMeal, setEditingMeal] = useState<Meal | null>(null);
  const [editMealForm, setEditMealForm] = useState({
    name: '',
    category: '',
    basePrice: '0',
    dealPrice: '',
    isStudentDeal: false,
    isPopular: false,
    isFeatured: false,
    prepTimeLabel: '15-25 min',
    imageUrl: '/images/food/beef_pilau.jpg',
    description: '',
  });
  const [confirmDeleteMealId, setConfirmDeleteMealId] = useState<string | null>(null);

  // Support ticket reply drafts
  const [supportReplyById, setSupportReplyById] = useState<Record<string, string>>({});

  // Forms state
  const [newMealName, setNewMealName] = useState('');
  const [newMealKitchen, setNewMealKitchen] = useState(kitchens[0]?.id ?? '');
  const [newMealCategory, setNewMealCategory] = useState('Fast Food');
  const [newMealPrice, setNewMealPrice] = useState('350');
  const [newMealImage, setNewMealImage] = useState('/images/food/beef_pilau.jpg');
  const [newMealDesc, setNewMealDesc] = useState('');

  const [newPromoCode, setNewPromoCode] = useState('');
  const [newPromoType, setNewPromoType] = useState<'percent' | 'fixed'>('percent');
  const [newPromoVal, setNewPromoVal] = useState('10');
  const [newPromoMin, setNewPromoMin] = useState('300');
  const [newPromoDesc, setNewPromoDesc] = useState('');

  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerSub, setBannerSub] = useState('');
  const [bannerBadge, setBannerBadge] = useState('Campus Special');
  const [bannerCode, setBannerCode] = useState('');
  const [bannerImage, setBannerImage] = useState('/images/food/hero_egerton_feast.jpg');

  const [announceTitle, setAnnounceTitle] = useState('');
  const [announceMsg, setAnnounceMsg] = useState('');

  const flash = (ok: boolean, msg: string) => {
    setNotice({ ok, msg });
    window.setTimeout(() => setNotice(null), 5000);
  };

  const loadSectionData = useCallback(async () => {
    try {
      if (hasPerm('view_overview')) {
        const [ov, rw, cust, rev] = await Promise.all([
          apiRequest<AdminOverviewData>('/api/admin/overview'),
          apiRequest<{ transactions: RewardTransaction[] }>(
            `/api/admin/rewards?status=${encodeURIComponent(rewardStatusFilter)}&q=${encodeURIComponent(rewardSearch)}`
          ),
          apiRequest<{ customers: AdminCustomerRow[] }>('/api/admin/customers'),
          apiRequest<{ reviews: AdminReviewRow[] }>('/api/admin/reviews'),
        ]);
        setOverview(ov);
        setRewardTxs(rw.transactions);
        setCustomers(cust.customers);
        setReviews(rev.reviews);
      }
      if (hasPerm('manage_orders')) {
        const ord = await apiRequest<{ orders: OrderRecord[] }>('/api/admin/orders');
        setOrders(ord.orders);
      }
      if (hasPerm('manage_riders')) {
        const rdr = await apiRequest<{ riders: RiderProfile[] }>('/api/admin/riders/overview');
        setFleetRiders(rdr.riders);
      }
      if (hasPerm('manage_promotions') || hasPerm('view_overview')) {
        const pr = await apiRequest<{ promotions: PromotionBanner[]; promoCodes: PromoCode[] }>(
          '/api/admin/promotions'
        );
        setPromotions(pr.promotions);
        setPromoCodes(pr.promoCodes);
      }
      if (hasPerm('manage_support')) {
        const sp = await apiRequest<{ tickets: SupportTicket[] }>('/api/admin/support');
        setTickets(sp.tickets);
      }
      if (hasPerm('manage_staff')) {
        const st = await apiRequest<{ users: StaffUserRow[] }>('/api/admin/staff');
        setStaffUsers(st.users);
      }
      if (hasPerm('view_audit_logs')) {
        const [al, sec] = await Promise.all([
          apiRequest<{ logs: AuditLogRow[] }>('/api/admin/audit-logs'),
          apiRequest<SecuritySummaryData>('/api/admin/security-summary'),
        ]);
        setAuditLogs(al.logs);
        setSecuritySummary(sec);
      }
      if (hasPerm('manage_settings') || hasPerm('view_overview')) {
        const stg = await apiRequest<{ settings: SettingRow[] }>('/api/admin/settings');
        setSettingsRows(stg.settings);
      }
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Unable to refresh admin data.');
    }
  }, [hasPerm, rewardStatusFilter, rewardSearch]);

  useEffect(() => {
    loadSectionData();
  }, [loadSectionData, realtimeRefreshTick]);

  const handleOrderStatusChange = async (orderId: string, status: string) => {
    try {
      const customNote = dispatchNotes[orderId]?.trim();
      await apiRequest(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, note: customNote || `Updated by ${user.name}` }),
      });
      setDispatchNotes((prev) => {
        if (!prev[orderId]) return prev;
        const copy = { ...prev };
        delete copy[orderId];
        return copy;
      });
      flash(true, `Order updated to ${status}.`);
      await loadSectionData();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Order update failed.');
    }
  };

  const handlePaymentStatusChange = async (orderId: string, paymentStatus: string) => {
    try {
      await apiRequest(`/api/admin/orders/${orderId}/payment`, {
        method: 'PATCH',
        body: JSON.stringify({ paymentStatus }),
      });
      flash(true, `Payment marked ${paymentStatus}.`);
      await loadSectionData();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Payment update failed.');
    }
  };

  const handleReviewReward = async (
    txId: string,
    decision: 'APPROVED' | 'REJECTED',
    reason: string
  ) => {
    try {
      await apiRequest(`/api/admin/rewards/${txId}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, reason }),
      });
      flash(true, `Reward ${txId} ${decision.toLowerCase()}.`);
      setInspectTx(null);
      setReviewReason('');
      await loadSectionData();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Reward review failed.');
    }
  };

  const handleReverseReward = async (txId: string, reason: string) => {
    try {
      await apiRequest(`/api/admin/rewards/${txId}/reverse`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      flash(true, `Reward ${txId} reversed via immutable ledger entry.`);
      setInspectTx(null);
      setReviewReason('');
      await loadSectionData();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Reward reversal failed.');
    }
  };

  const handleBulkApprove = async () => {
    if (selectedTxIds.length === 0) return;
    try {
      const res = await apiRequest<{ approved: number; skipped: string[] }>(
        '/api/admin/rewards/bulk-approve',
        {
          method: 'POST',
          body: JSON.stringify({ transactionIds: selectedTxIds }),
        }
      );
      flash(
        true,
        `Bulk approved ${res.approved} reward(s).${res.skipped.length ? ` Skipped ${res.skipped.length}.` : ''}`
      );
      setSelectedTxIds([]);
      await loadSectionData();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Bulk approve failed.');
    }
  };

  const handleToggleKitchen = async (k: Kitchen) => {
    try {
      await apiRequest(`/api/admin/kitchens/${k.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isOpen: !k.is_open }),
      });
      flash(true, `${k.name} is now ${!k.is_open ? 'OPEN' : 'CLOSED'}.`);
      onRefreshCatalog();
      await loadSectionData();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Could not update kitchen.');
    }
  };

  const handleUpdateKitchenFee = async (kitchenId: string, fee: number) => {
    try {
      await apiRequest(`/api/admin/kitchens/${kitchenId}`, {
        method: 'PATCH',
        body: JSON.stringify({ deliveryFee: fee }),
      });
      flash(true, 'Kitchen delivery fee updated.');
      onRefreshCatalog();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Fee update failed.');
    }
  };

  const handleToggleMeal = async (meal: Meal) => {
    try {
      await apiRequest(`/api/admin/meals/${meal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isAvailable: !meal.is_available }),
      });
      flash(true, `${meal.name} marked ${!meal.is_available ? 'In Stock' : 'Sold Out'}.`);
      onRefreshCatalog();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Could not update meal.');
    }
  };

  const handleQuickAssignRider = async (orderId: string) => {
    const riderId = quickRiderByOrder[orderId];
    if (!riderId) return;
    setBusyQuickAssignId(orderId);
    try {
      await apiRequest(`/api/admin/riders/orders/${orderId}/assign`, {
        method: 'POST',
        body: JSON.stringify({ riderId }),
      });
      setQuickRiderByOrder((prev) => {
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
      flash(true, 'Rider offer dispatched with 4-digit customer Delivery OTP.');
      await loadSectionData();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Unable to dispatch rider.');
    } finally {
      setBusyQuickAssignId(null);
    }
  };

  const handleCreateMeal = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/meals', {
        method: 'POST',
        body: JSON.stringify({
          kitchenId: newMealKitchen || kitchens[0]?.id,
          name: newMealName,
          category: newMealCategory,
          basePrice: Number(newMealPrice),
          imageUrl: newMealImage,
          description: newMealDesc,
        }),
      });
      setNewMealName('');
      setNewMealDesc('');
      flash(true, 'New meal added to live menu.');
      onRefreshCatalog();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Could not add meal.');
    }
  };

  const openEditMealModal = (m: Meal) => {
    setEditingMeal(m);
    setEditMealForm({
      name: m.name,
      category: m.category,
      basePrice: String(m.base_price),
      dealPrice: m.deal_price ? String(m.deal_price) : '',
      isStudentDeal: Boolean(m.is_student_deal),
      isPopular: Boolean(m.is_popular),
      isFeatured: Boolean(m.is_featured),
      prepTimeLabel: m.prep_time_label || '15-25 min',
      imageUrl: m.image_url,
      description: m.description,
    });
  };

  const handleSaveMealEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMeal) return;
    try {
      await apiRequest(`/api/admin/meals/${editingMeal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editMealForm.name,
          category: editMealForm.category,
          basePrice: Number(editMealForm.basePrice),
          dealPrice: editMealForm.isStudentDeal && editMealForm.dealPrice ? Number(editMealForm.dealPrice) : null,
          isStudentDeal: editMealForm.isStudentDeal,
          isPopular: editMealForm.isPopular,
          isFeatured: editMealForm.isFeatured,
          prepTimeLabel: editMealForm.prepTimeLabel,
          imageUrl: editMealForm.imageUrl,
          description: editMealForm.description,
        }),
      });
      flash(true, `Updated ${editMealForm.name}.`);
      setEditingMeal(null);
      onRefreshCatalog();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Could not save meal edits.');
    }
  };

  const handleDeleteMeal = async (mealId: string, mealName: string) => {
    try {
      await apiRequest(`/api/admin/meals/${mealId}`, { method: 'DELETE' });
      setConfirmDeleteMealId(null);
      flash(true, `Removed ${mealName} from catalog.`);
      onRefreshCatalog();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Could not remove meal.');
    }
  };

  const handleCreatePromoCode = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/promo-codes', {
        method: 'POST',
        body: JSON.stringify({
          code: newPromoCode,
          discountType: newPromoType,
          discountValue: Number(newPromoVal),
          minOrder: Number(newPromoMin),
          description: newPromoDesc,
        }),
      });
      setNewPromoCode('');
      setNewPromoDesc('');
      flash(true, 'Promo code saved.');
      onRefreshCatalog();
      await loadSectionData();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Promo save failed.');
    }
  };

  const handleDeletePromoCode = async (code: string) => {
    try {
      await apiRequest(`/api/admin/promo-codes/${encodeURIComponent(code)}`, { method: 'DELETE' });
      flash(true, `Promo code ${code} deleted.`);
      onRefreshCatalog();
      await loadSectionData();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Could not delete promo code.');
    }
  };

  const handleCreateBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/promotions', {
        method: 'POST',
        body: JSON.stringify({
          title: bannerTitle,
          subtitle: bannerSub,
          badgeText: bannerBadge || 'Campus Special',
          promoCode: bannerCode || null,
          imageUrl: bannerImage,
        }),
      });
      setBannerTitle('');
      setBannerSub('');
      setBannerCode('');
      flash(true, 'Promotion banner published to Home feed.');
      onRefreshCatalog();
      await loadSectionData();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Could not publish banner.');
    }
  };

  const handleToggleBanner = async (banner: PromotionBanner) => {
    try {
      await apiRequest(`/api/admin/promotions/${banner.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !banner.is_active }),
      });
      flash(true, `Banner "${banner.title}" ${!banner.is_active ? 'activated' : 'paused'}.`);
      onRefreshCatalog();
      await loadSectionData();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Banner toggle failed.');
    }
  };

  const handleDeleteBanner = async (bannerId: string) => {
    try {
      await apiRequest(`/api/admin/promotions/${bannerId}`, { method: 'DELETE' });
      flash(true, 'Promotion banner deleted.');
      onRefreshCatalog();
      await loadSectionData();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Banner delete failed.');
    }
  };

  const handleSendDirectAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifyCustomer) return;
    setBusyNotify(true);
    try {
      await apiRequest(`/api/admin/customers/${notifyCustomer.id}/notify`, {
        method: 'POST',
        body: JSON.stringify({ title: notifyTitle, message: notifyBody }),
      });
      flash(true, `Alert sent directly to ${notifyCustomer.name}.`);
      setNotifyCustomer(null);
      setNotifyTitle('');
      setNotifyBody('');
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Direct alert failed.');
    } finally {
      setBusyNotify(false);
    }
  };

  const handleSupportUpdate = async (ticket: SupportTicket, nextStatus: 'OPEN' | 'RESOLVED') => {
    const adminReply = (supportReplyById[ticket.id] ?? '').trim();
    try {
      await apiRequest(`/api/admin/support/${ticket.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, adminReply: adminReply || undefined }),
      });
      setSupportReplyById((prev) => {
        const next = { ...prev };
        delete next[ticket.id];
        return next;
      });
      flash(
        true,
        adminReply
          ? `Reply sent to ${ticket.customer_name || 'customer'} (${nextStatus}).`
          : `Ticket marked ${nextStatus}.`
      );
      await loadSectionData();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Support update failed.');
    }
  };

  const exportCsvFile = (filename: string, headers: string[], rows: Array<Array<string | number>>) => {
    const escapeCell = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({ title: announceTitle, message: announceMsg, category: 'PROMOTIONS' }),
      });
      setAnnounceTitle('');
      setAnnounceMsg('');
      flash(true, 'Announcement broadcast sent to customer notification centres.');
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Broadcast failed.');
    }
  };

  const handleRoleUpdate = async (userId: string, role: UserRole) => {
    try {
      await apiRequest(`/api/admin/staff/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      flash(true, `Updated user role to ${role}.`);
      await loadSectionData();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Role update failed.');
    }
  };

  const handleSettingSave = async (key: string, value: string) => {
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({ key, value }),
      });
      flash(true, `Saved setting: ${key}`);
      await loadSectionData();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Failed to save setting.');
    }
  };

  const handleRevokeUserSessions = async (userId: string, userName: string) => {
    try {
      const res = await apiRequest<{ revokedCount: number }>('/api/admin/sessions/revoke-user', {
        method: 'POST',
        body: JSON.stringify({ userId }),
      });
      flash(true, `Revoked ${res.revokedCount} active session(s) for ${userName}.`);
      await loadSectionData();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Session revocation failed.');
    }
  };

  const handleRevokeAllOtherStaff = async () => {
    try {
      const res = await apiRequest<{ revokedCount: number }>('/api/admin/sessions/revoke-all-staff', {
        method: 'POST',
      });
      flash(true, `Signed out ${res.revokedCount} other staff session(s).`);
      await loadSectionData();
    } catch (err) {
      flash(false, err instanceof Error ? err.message : 'Staff session revocation failed.');
    }
  };

  const activeFleetRiders = fleetRiders.filter((r) => r.account_status === 'ACTIVE');
  const mealImageChoices = Array.from(
    new Set([
      '/images/food/beef_pilau.jpg',
      '/images/food/hero_egerton_feast.jpg',
      ...meals.map((m) => m.image_url).filter((u) => u.startsWith('/images/')),
    ])
  );
  const errandOrders = orders.filter((o) => o.order_type === 'errand');
  const pickupOrders = orders.filter((o) => o.order_type === 'shop_pickup');
  const referralTxs = rewardTxs.filter((tx) => tx.transaction_type === 'REFERRAL_EARN');

  if (!isAuthorizedAdmin) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-3xl border border-red-500/30 bg-[#181614] p-8">
          <ShieldAlert className="mx-auto h-10 w-10 text-red-400" />
          <h1 className="mt-4 font-display text-xl font-bold text-white">Restricted Access</h1>
          <p className="mt-2 text-sm text-stone-400">
            Operations console access is strictly limited to the authorized administrator account.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-amber-400">
            BellisTrips Operations · Role: {user.role}
          </p>
          <h1 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
            Admin Control Console
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${
              wsConnected
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-white/10 bg-[#181614] text-stone-400'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            <span>{wsConnected ? 'Live Stream' : 'Connecting'}</span>
          </span>

          <button
            type="button"
            onClick={loadSectionData}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#181614] px-3.5 py-2 text-xs font-semibold text-stone-200 hover:border-amber-500/40 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5 text-amber-400" />
            Sync Live Data
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={`mt-4 flex items-center justify-between rounded-2xl border px-4 py-3 text-xs font-semibold ${
            notice.ok
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              : 'border-red-500/30 bg-red-500/10 text-red-200'
          }`}
        >
          <span>{notice.msg}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Mobile horizontal selector */}
      <div className="mt-4 flex gap-2 overflow-x-auto pb-2 lg:hidden no-scrollbar">
        {visibleNav.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id)}
            className={`min-h-[36px] rounded-xl px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              section === item.id
                ? 'bg-amber-500 text-[#12100E]'
                : 'border border-white/10 bg-[#181614] text-stone-300'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Main Split: Sidebar + Active View */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <aside className="hidden lg:block lg:col-span-3">
          <nav aria-label="Admin sections" className="space-y-1 rounded-3xl border border-white/[0.08] bg-[#161412] p-3">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-[#12100E]'
                      : 'text-stone-300 hover:bg-[#211D19] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'rewards' && (overview?.stats.pendingRewardApprovals ?? 0) > 0 && (
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                        active ? 'bg-[#12100E] text-amber-400' : 'bg-amber-500 text-[#12100E]'
                      }`}
                    >
                      {overview?.stats.pendingRewardApprovals}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        <main className="lg:col-span-9 space-y-6">
          {/* 1. OVERVIEW */}
          {section === 'overview' && overview && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: 'Total Orders', val: overview.stats.totalOrders },
                  { label: 'Active Orders', val: overview.stats.pendingOrders },
                  { label: 'Delivered Orders', val: overview.stats.completedOrders },
                  { label: 'Sales Revenue', val: `KSh ${overview.stats.totalSales}` },
                  { label: 'Pending Payments', val: `KSh ${overview.stats.pendingPayments}` },
                  { label: 'Active Customers', val: overview.stats.activeCustomers },
                  { label: 'Pending Reward Reviews', val: overview.stats.pendingRewardApprovals },
                  { label: 'Approved Points Issued', val: overview.stats.pointsIssued },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-2xl border border-white/[0.08] bg-[#181614] p-4"
                  >
                    <p className="text-[11px] font-medium text-stone-400">{kpi.label}</p>
                    <p className="mt-1.5 font-display text-2xl font-extrabold text-white tabular-nums">
                      {kpi.val}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5">
                  <h2 className="font-display text-base font-extrabold text-white">Top Rated Meals</h2>
                  <div className="mt-3 space-y-2.5 text-xs">
                    {overview.popularMeals.map((m) => (
                      <div key={m.id} className="flex items-center justify-between border-b border-white/[0.05] pb-2">
                        <span className="font-semibold text-stone-200">{m.name}</span>
                        <span className="text-amber-400 tabular-nums">
                          KSh {m.base_price} · ★ {m.rating.toFixed(1)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5">
                  <h2 className="font-display text-base font-extrabold text-white">Kitchen Health</h2>
                  <div className="mt-3 space-y-2.5 text-xs">
                    {overview.activeKitchens.map((k) => (
                      <div key={k.id} className="flex items-center justify-between border-b border-white/[0.05] pb-2">
                        <div>
                          <p className="font-semibold text-white">{k.name}</p>
                          <p className="text-[11px] text-stone-400">{k.campus_area}</p>
                        </div>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                            k.is_open ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'
                          }`}
                        >
                          {k.is_open ? 'OPEN' : 'CLOSED'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <TopRidersLeaderboard
                riders={overview.topRiders ?? []}
                variant="admin"
                onOpenRiderManagement={
                  hasPerm('manage_riders') ? () => setSection('riders') : undefined
                }
              />
            </div>
          )}

          {/* 1B. REAL-TIME VISUAL ANALYTICS */}
          {section === 'analytics' && (
            <AdminAnalyticsTab
              realtimeRefreshTick={realtimeRefreshTick}
              wsConnected={wsConnected}
            />
          )}

          {/* 2. ORDERS (and 7/8/9 Errands/Shop Pickups/Payments) */}
          {(section === 'orders' ||
            section === 'errands' ||
            section === 'shop_pickups' ||
            section === 'payments') &&
            (() => {
              const baseQueue =
                section === 'errands'
                  ? errandOrders
                  : section === 'shop_pickups'
                    ? pickupOrders
                    : orders;
              const filteredQueue = baseQueue.filter((o) => {
                if (orderStatusFilter !== 'ALL' && o.status !== orderStatusFilter) return false;
                if (orderPaymentFilter !== 'ALL' && o.payment_status !== orderPaymentFilter) return false;
                if (orderSearch.trim()) {
                  const q = orderSearch.trim().toLowerCase();
                  const hay = `${o.order_number} ${o.customer_name ?? ''} ${o.customer_email ?? ''} ${o.delivery_location} ${o.contact_phone}`.toLowerCase();
                  if (!hay.includes(q)) return false;
                }
                return true;
              });

              const settledPaidTotal = orders
                .filter((o) => o.status !== 'CANCELLED' && o.payment_status === 'PAID')
                .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);
              const pendingMpesaTotal = orders
                .filter((o) => o.status !== 'CANCELLED' && o.payment_status === 'PENDING')
                .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);
              const codDueTotal = orders
                .filter((o) => o.status !== 'CANCELLED' && o.payment_status === 'COD_DUE')
                .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);

              return (
                <section className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-lg font-extrabold text-white">
                        {section === 'errands'
                          ? 'Errands & Campus Dispatch Queue'
                          : section === 'shop_pickups'
                            ? 'Shop & Supermarket Pickups'
                            : section === 'payments'
                              ? 'Payment Settlement & Verification Ledger'
                              : 'All Live & Completed Orders'}
                      </h2>
                      <p className="text-xs text-stone-400">
                        {section === 'payments'
                          ? 'Reconcile M-Pesa Paybill 247247 / Equity Bank 290404 transfers and Cash on Delivery receipts.'
                          : 'Advancing an order to DELIVERED triggers +5 pending reward points automatically.'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        exportCsvFile(
                          `bellistrips-${section}.csv`,
                          ['Order #', 'Type', 'Customer', 'Phone', 'Destination', 'Total KSh', 'Payment Method', 'Payment Status', 'Order Status'],
                          filteredQueue.map((o) => [
                            o.order_number,
                            o.order_type,
                            o.customer_name ?? '',
                            o.contact_phone,
                            o.delivery_location,
                            o.total_amount,
                            o.payment_method,
                            o.payment_status,
                            o.status,
                          ])
                        )
                      }
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#12100E] px-3 text-xs font-bold text-stone-200 hover:border-amber-500/40 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5 text-amber-400" />
                      Export CSV ({filteredQueue.length})
                    </button>
                  </div>

                  {section === 'payments' && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs tabular-nums">
                        <div className="rounded-2xl border border-white/[0.08] bg-[#12100E] p-4">
                          <p className="text-stone-400">Verified Paid Settled</p>
                          <p className="mt-1 font-mono text-xl font-extrabold text-emerald-400">
                            KSh {settledPaidTotal.toLocaleString('en-KE')}
                          </p>
                        </div>
                        <div className="rounded-2xl border border-white/[0.08] bg-[#12100E] p-4">
                          <p className="text-stone-400">Awaiting M-Pesa / Bank Confirm</p>
                          <p className="mt-1 font-mono text-xl font-extrabold text-amber-300">
                            KSh {pendingMpesaTotal.toLocaleString('en-KE')}
                          </p>
                        </div>
                        <div className="rounded-2xl border border-white/[0.08] bg-[#12100E] p-4">
                          <p className="text-stone-400">Cash on Delivery Receivables</p>
                          <p className="mt-1 font-mono text-xl font-extrabold text-white">
                            KSh {codDueTotal.toLocaleString('en-KE')}
                          </p>
                        </div>
                      </div>

                      <VerifiedPaymentAlert audience="rider" compact />
                    </div>
                  )}

                  {/* Orders Filter Toolbar */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-stone-500" />
                      <input
                        type="search"
                        value={orderSearch}
                        onChange={(e) => setOrderSearch(e.target.value)}
                        placeholder="Search order #, customer, phone, destination..."
                        className="w-full min-h-[36px] rounded-xl border border-white/10 bg-[#12100E] pl-8 pr-3 text-xs text-white focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                    <select
                      value={orderStatusFilter}
                      onChange={(e) => setOrderStatusFilter(e.target.value)}
                      className="min-h-[36px] rounded-xl border border-white/10 bg-[#12100E] px-3 text-xs text-white"
                    >
                      <option value="ALL">All Statuses</option>
                      {ORDER_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    <select
                      value={orderPaymentFilter}
                      onChange={(e) => setOrderPaymentFilter(e.target.value)}
                      className="min-h-[36px] rounded-xl border border-white/10 bg-[#12100E] px-3 text-xs text-white"
                    >
                      <option value="ALL">All Payments</option>
                      {PAYMENT_STATUSES.map((ps) => (
                        <option key={ps} value={ps}>
                          {ps}
                        </option>
                      ))}
                    </select>
                  </div>

                  {filteredQueue.length === 0 ? (
                    <p className="py-6 text-center text-xs text-stone-400">
                      No orders match these filters yet.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {filteredQueue.map((o) => (
                        <div
                          key={o.id}
                          className="rounded-2xl border border-white/[0.08] bg-[#12100E] p-4 space-y-3 text-xs"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono font-bold text-amber-400">{o.order_number}</span>
                                <span className="text-white font-semibold">{o.customer_name}</span>
                                <span className="text-stone-500">({o.customer_email})</span>
                              </div>
                              <p className="mt-0.5 text-stone-400">
                                {o.order_type.toUpperCase()} · {o.delivery_location} · {o.contact_phone}
                              </p>
                              {o.errand_details && (
                                <div className="mt-2 space-y-1 rounded-xl border border-white/[0.06] bg-[#171411] p-2.5 text-[11px] text-stone-300">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-bold text-amber-300">
                                      {o.errand_details.pickupZone ? `${o.errand_details.pickupZone} · ` : ''}
                                      {o.errand_details.pickupLocation}
                                    </span>
                                    <span className="text-stone-500">→</span>
                                    <span className="font-semibold text-white">{o.delivery_location}</span>
                                    {o.errand_details.feeRule && (
                                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-300">
                                        {o.errand_details.feeRule}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-stone-200">{o.errand_details.itemDescription}</p>
                                  <p className="text-stone-400">
                                    Window: {o.errand_details.scheduledTime}
                                    {o.errand_details.distanceKm ? ` · ${o.errand_details.distanceKm} km` : ''}
                                    {o.errand_details.estimatedItemCost > 0
                                      ? ` · Est. Goods KSh ${o.errand_details.estimatedItemCost}`
                                      : ''}
                                    {o.errand_details.instructions ? ` · Note: ${o.errand_details.instructions}` : ''}
                                  </p>
                                </div>
                              )}
                            </div>

                            <div className="text-right tabular-nums">
                              <p className="text-base font-extrabold text-white">KSh {o.total_amount}</p>
                              <p className="text-stone-400">
                                {o.payment_method} · <strong className="text-amber-300">{o.payment_status}</strong>
                              </p>
                              <p className="text-[11px] text-stone-500">Delivery KSh {o.delivery_fee}</p>
                              {o.assigned_rider ? (
                                <p className="mt-1 text-[11px] font-semibold text-emerald-300">
                                  Rider: {o.assigned_rider.preferred_name} ({o.assigned_rider.rider_code}) ·{' '}
                                  {o.delivery_assignment_status ?? 'ASSIGNED'}
                                </p>
                              ) : (
                                hasPerm('manage_riders') &&
                                o.status !== 'DELIVERED' &&
                                o.status !== 'CANCELLED' && (
                                  <div className="mt-1.5 flex flex-wrap items-center justify-end gap-1.5">
                                    {activeFleetRiders.length > 0 ? (
                                      <>
                                        <select
                                          value={quickRiderByOrder[o.id] ?? ''}
                                          onChange={(e) =>
                                            setQuickRiderByOrder((prev) => ({
                                              ...prev,
                                              [o.id]: e.target.value,
                                            }))
                                          }
                                          className="min-h-[28px] max-w-[180px] rounded-md border border-white/15 bg-[#181614] px-2 text-[11px] text-white"
                                        >
                                          <option value="">Assign rider...</option>
                                          {activeFleetRiders.map((r) => (
                                            <option key={r.id} value={r.id}>
                                              {r.preferred_name} ({r.is_online ? 'ONLINE' : 'OFFLINE'})
                                            </option>
                                          ))}
                                        </select>
                                        <button
                                          type="button"
                                          disabled={!quickRiderByOrder[o.id] || busyQuickAssignId === o.id}
                                          onClick={() => handleQuickAssignRider(o.id)}
                                          className="inline-flex min-h-[28px] items-center gap-1 rounded-md bg-amber-500 px-2.5 text-[11px] font-extrabold text-[#12100E] disabled:opacity-45 cursor-pointer"
                                        >
                                          <Truck className="h-3 w-3" />
                                          {busyQuickAssignId === o.id ? '...' : 'Dispatch'}
                                        </button>
                                      </>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setSection('riders')}
                                        className="inline-flex items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-300 hover:bg-amber-500/25 cursor-pointer"
                                      >
                                        <Truck className="h-3 w-3" />
                                        Open Rider Hub
                                      </button>
                                    )}
                                  </div>
                                )
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="text-stone-400">
                                Order Status:{' '}
                                <select
                                  value={o.status}
                                  onChange={(e) => handleOrderStatusChange(o.id, e.target.value)}
                                  className="ml-1 rounded-lg border border-white/10 bg-[#181614] px-2.5 py-1.5 text-xs text-white"
                                >
                                  {ORDER_STATUSES.map((st) => {
                                    const allowed =
                                      st === o.status ||
                                      (VALID_NEXT_STATUS_MAP[o.status] ?? []).includes(st);
                                    return (
                                      <option key={st} value={st} disabled={!allowed}>
                                        {st}
                                      </option>
                                    );
                                  })}
                                </select>
                              </label>

                              <label className="text-stone-400">
                                Payment:{' '}
                                <select
                                  value={o.payment_status}
                                  onChange={(e) => handlePaymentStatusChange(o.id, e.target.value)}
                                  className="ml-1 rounded-lg border border-white/10 bg-[#181614] px-2.5 py-1.5 text-xs text-white"
                                >
                                  {PAYMENT_STATUSES.map((ps) => (
                                    <option key={ps} value={ps}>
                                      {ps}
                                    </option>
                                  ))}
                                </select>
                              </label>

                              <input
                                type="text"
                                value={dispatchNotes[o.id] ?? ''}
                                onChange={(e) =>
                                  setDispatchNotes((prev) => ({ ...prev, [o.id]: e.target.value }))
                                }
                                placeholder="Optional rider dispatch note..."
                                className="w-48 rounded-lg border border-white/10 bg-[#181614] px-2.5 py-1.5 text-xs text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                              />
                            </div>

                            {QUICK_NEXT_ACTION[o.status] && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleOrderStatusChange(o.id, QUICK_NEXT_ACTION[o.status].next)
                                }
                                className={`rounded-lg px-3 py-1.5 text-[11px] font-extrabold text-[#12100E] cursor-pointer ${
                                  QUICK_NEXT_ACTION[o.status].next === 'DELIVERED'
                                    ? 'bg-emerald-500'
                                    : 'bg-amber-500'
                                }`}
                              >
                                {QUICK_NEXT_ACTION[o.status].label}
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })()}

          {/* 3. REWARD APPROVALS & 4. REFERRAL MANAGEMENT */}
          {(section === 'rewards' || section === 'referrals') && (
            <section className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-extrabold text-white">
                    {section === 'referrals' ? 'Referral Bonus Verification' : 'Reward Approvals & Ledger'}
                  </h2>
                  <p className="text-xs text-stone-400">
                    Inspect customer orders, verify paid &amp; delivered status, approve/reject pending points, or reverse approved transactions.
                  </p>
                </div>

                {selectedTxIds.length > 0 && hasPerm('approve_rewards') && (
                  <button
                    type="button"
                    onClick={handleBulkApprove}
                    className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-[#12100E] cursor-pointer"
                  >
                    Bulk Approve ({selectedTxIds.length})
                  </button>
                )}
              </div>

              {/* Filter & Search Bar */}
              <div className="flex flex-wrap items-center gap-2">
                {(['ALL', 'PENDING', 'APPROVED', 'REJECTED', 'REVERSED'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setRewardStatusFilter(st)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      rewardStatusFilter === st
                        ? 'bg-amber-500 text-[#12100E]'
                        : 'border border-white/10 bg-[#12100E] text-stone-300'
                    }`}
                  >
                    {st}
                  </button>
                ))}
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-stone-500" />
                  <input
                    type="search"
                    value={rewardSearch}
                    onChange={(e) => setRewardSearch(e.target.value)}
                    placeholder="Search customer, email, or order #"
                    className="w-full rounded-lg border border-white/10 bg-[#12100E] pl-8 pr-3 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              {(section === 'referrals' ? referralTxs : rewardTxs).length === 0 ? (
                <p className="py-8 text-center text-xs text-stone-400">
                  No reward transactions match this filter yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[740px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.08] text-stone-400">
                        <th className="py-2 pr-2">Select</th>
                        <th className="py-2 pr-3">Customer</th>
                        <th className="py-2 pr-3">Type</th>
                        <th className="py-2 pr-3">Order</th>
                        <th className="py-2 pr-3">Pts</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06] tabular-nums">
                      {(section === 'referrals' ? referralTxs : rewardTxs).map((tx) => (
                        <tr key={tx.id} className="text-stone-200">
                          <td className="py-3 pr-2">
                            {tx.status === 'PENDING' && (
                              <input
                                type="checkbox"
                                checked={selectedTxIds.includes(tx.transaction_id)}
                                onChange={(e) =>
                                  setSelectedTxIds((prev) =>
                                    e.target.checked
                                      ? [...prev, tx.transaction_id]
                                      : prev.filter((id) => id !== tx.transaction_id)
                                  )
                                }
                                className="h-4 w-4 accent-amber-500"
                              />
                            )}
                          </td>
                          <td className="py-3 pr-3">
                            <p className="font-semibold text-white">{tx.customer_name}</p>
                            <p className="text-[11px] text-stone-500">{tx.customer_email}</p>
                          </td>
                          <td className="py-3 pr-3">{tx.transaction_type}</td>
                          <td className="py-3 pr-3">
                            <p className="font-mono text-amber-300">{tx.order_number ?? 'Referral'}</p>
                            {tx.order_status && (
                              <p className="text-[11px] text-stone-400">
                                {tx.order_status} · {tx.order_payment_status}
                              </p>
                            )}
                          </td>
                          <td className="py-3 pr-3 font-extrabold text-amber-400">
                            {tx.points > 0 ? `+${tx.points}` : tx.points}
                          </td>
                          <td className="py-3 pr-3">
                            <span
                              className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                tx.status === 'APPROVED'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : tx.status === 'PENDING'
                                    ? 'bg-amber-500/15 text-amber-300'
                                    : 'bg-red-500/15 text-red-300'
                              }`}
                            >
                              {tx.status}
                            </span>
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setInspectTx(tx);
                                  setReviewReason('');
                                }}
                                className="rounded-lg border border-white/15 px-2.5 py-1 text-[11px] font-semibold text-stone-200 hover:border-amber-500/40 cursor-pointer"
                              >
                                Inspect
                              </button>
                              {tx.status === 'PENDING' && hasPerm('approve_rewards') && (
                                <button
                                  type="button"
                                  onClick={() => handleReviewReward(tx.transaction_id, 'APPROVED', 'Verified')}
                                  className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-extrabold text-[#12100E] cursor-pointer"
                                >
                                  Approve
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Inspect Reward Modal */}
              {inspectTx && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
                  <div className="w-full max-w-lg rounded-3xl border border-white/15 bg-[#181614] p-6 space-y-4">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-mono text-xs text-amber-400">{inspectTx.transaction_id}</p>
                        <h3 className="font-display text-xl font-extrabold text-white">
                          Inspect Reward Transaction
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setInspectTx(null)}
                        className="rounded-lg p-1.5 text-stone-400 hover:text-white cursor-pointer"
                      >
                        <X className="h-5 w-5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-[#12100E] p-4 text-xs">
                      <div>
                        <p className="text-stone-400">Customer</p>
                        <p className="font-bold text-white">{inspectTx.customer_name}</p>
                        <p className="text-stone-400">{inspectTx.customer_email}</p>
                      </div>
                      <div>
                        <p className="text-stone-400">Points &amp; Type</p>
                        <p className="font-bold text-amber-400">
                          {inspectTx.points > 0 ? `+${inspectTx.points}` : inspectTx.points} ({inspectTx.transaction_type})
                        </p>
                        <p className="text-stone-400">Customer total tx: {inspectTx.customer_tx_count ?? 1}</p>
                      </div>
                      <div>
                        <p className="text-stone-400">Linked Order</p>
                        <p className="font-mono text-white">{inspectTx.order_number ?? 'N/A'}</p>
                        <p className="text-stone-400">Amount: KSh {inspectTx.order_amount ?? 0}</p>
                      </div>
                      <div>
                        <p className="text-stone-400">Verification Status</p>
                        <p className="text-white">Order: {inspectTx.order_status ?? 'N/A'}</p>
                        <p className="text-white">Payment: {inspectTx.order_payment_status ?? 'N/A'}</p>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="tx-review-reason" className="block text-xs font-medium text-stone-300">
                        Decision Reason / Audit Note (Required for Reject or Reverse)
                      </label>
                      <input
                        id="tx-review-reason"
                        type="text"
                        value={reviewReason}
                        onChange={(e) => setReviewReason(e.target.value)}
                        placeholder="e.g., Verified M-Pesa delivery OR Duplicate/refunded order"
                        className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap justify-end gap-2">
                      {inspectTx.status === 'PENDING' && hasPerm('approve_rewards') && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleReviewReward(inspectTx.transaction_id, 'REJECTED', reviewReason)
                            }
                            className="inline-flex items-center gap-1 rounded-xl border border-red-500/40 bg-red-500/15 px-4 py-2 text-xs font-bold text-red-300 cursor-pointer"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleReviewReward(
                                inspectTx.transaction_id,
                                'APPROVED',
                                reviewReason || 'Admin inspected and verified'
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-[#12100E] cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve Points
                          </button>
                        </>
                      )}

                      {inspectTx.status === 'APPROVED' &&
                        inspectTx.points > 0 &&
                        hasPerm('reverse_rewards') && (
                          <button
                            type="button"
                            onClick={() => handleReverseReward(inspectTx.transaction_id, reviewReason)}
                            className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs font-bold text-amber-300 cursor-pointer"
                          >
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Issue Reversal Entry
                          </button>
                        )}
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* 5. CUSTOMERS & ACCOUNTS */}
          {section === 'customers' &&
            (() => {
              const filteredCustomers = customers.filter((c) => {
                if (customerTypeFilter === 'rider' && c.role !== 'rider') return false;
                if (customerTypeFilter === 'applicant' && (c.role === 'rider' || c.account_type !== 'rider'))
                  return false;
                if (customerTypeFilter === 'client' && (c.role === 'rider' || c.account_type === 'rider'))
                  return false;
                if (customerSearch.trim()) {
                  const q = customerSearch.trim().toLowerCase();
                  const hay = `${c.name} ${c.email} ${c.phone} ${c.campus_location} ${c.referral_code}`.toLowerCase();
                  if (!hay.includes(q)) return false;
                }
                return true;
              });

              return (
                <section className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="font-display text-lg font-extrabold text-white">
                      Registered Accounts &amp; Wallets ({filteredCustomers.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() =>
                        exportCsvFile(
                          'bellistrips-accounts.csv',
                          ['Name', 'Email', 'Phone', 'Role', 'Account Type', 'Campus Zone', 'Orders', 'Available Pts', 'Pending Pts', 'Referral Code'],
                          filteredCustomers.map((c) => [
                            c.name,
                            c.email,
                            c.phone,
                            c.role,
                            c.account_type,
                            c.campus_location,
                            c.orderCount,
                            c.wallet.availablePoints,
                            c.wallet.pendingPoints,
                            c.referral_code,
                          ])
                        )
                      }
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#12100E] px-3 text-xs font-bold text-stone-200 hover:border-amber-500/40 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5 text-amber-400" />
                      Export CSV
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-stone-500" />
                      <input
                        type="search"
                        value={customerSearch}
                        onChange={(e) => setCustomerSearch(e.target.value)}
                        placeholder="Search name, email, phone, zone, referral code..."
                        className="w-full min-h-[36px] rounded-xl border border-white/10 bg-[#12100E] pl-8 pr-3 text-xs text-white focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                    <select
                      value={customerTypeFilter}
                      onChange={(e) =>
                        setCustomerTypeFilter(e.target.value as typeof customerTypeFilter)
                      }
                      className="min-h-[36px] rounded-xl border border-white/10 bg-[#12100E] px-3 text-xs text-white"
                    >
                      <option value="ALL">All Account Types</option>
                      <option value="client">Clients Only</option>
                      <option value="applicant">Rider Applicants</option>
                      <option value="rider">Approved Riders</option>
                    </select>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[820px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-stone-400">
                          <th className="py-2 pr-3">Account Holder</th>
                          <th className="py-2 pr-3">Account Type</th>
                          <th className="py-2 pr-3">Campus Zone</th>
                          <th className="py-2 pr-3">Orders</th>
                          <th className="py-2 pr-3">Available Pts</th>
                          <th className="py-2 pr-3">Pending Pts</th>
                          <th className="py-2 pr-3">Referral Code</th>
                          <th className="py-2 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05] tabular-nums">
                        {filteredCustomers.map((c) => {
                          const typeLabel =
                            c.role === 'rider'
                              ? 'Approved Rider'
                              : c.account_type === 'rider'
                                ? 'Rider Applicant'
                                : 'Client';
                          const typeStyle =
                            c.role === 'rider'
                              ? 'text-emerald-400'
                              : c.account_type === 'rider'
                                ? 'text-amber-300'
                                : 'text-stone-300';
                          return (
                            <tr key={c.id} className="text-stone-200">
                              <td className="py-3 pr-3">
                                <p className="font-semibold text-white">{c.name}</p>
                                <p className="text-[11px] text-stone-500">
                                  {c.email} · {c.phone}
                                </p>
                              </td>
                              <td className={`py-3 pr-3 font-semibold ${typeStyle}`}>{typeLabel}</td>
                              <td className="py-3 pr-3">{c.campus_location}</td>
                              <td className="py-3 pr-3">{c.orderCount}</td>
                              <td className="py-3 pr-3 font-bold text-emerald-400">
                                {c.wallet.availablePoints}
                              </td>
                              <td className="py-3 pr-3 font-bold text-amber-400">
                                {c.wallet.pendingPoints}
                              </td>
                              <td className="py-3 pr-3 font-mono text-stone-300">{c.referral_code}</td>
                              <td className="py-3 text-right">
                                {hasPerm('send_announcements') && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setNotifyCustomer(c);
                                      setNotifyTitle('');
                                      setNotifyBody('');
                                    }}
                                    className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 text-[11px] font-bold text-amber-300 hover:bg-amber-500/20 cursor-pointer whitespace-nowrap"
                                  >
                                    <Send className="h-3 w-3" />
                                    Message
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {notifyCustomer && (
                    <div
                      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
                      role="dialog"
                      aria-modal="true"
                      aria-label={`Message ${notifyCustomer.name}`}
                    >
                      <form
                        onSubmit={handleSendDirectAlert}
                        className="w-full max-w-md rounded-3xl border border-white/15 bg-[#181614] p-6 space-y-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-mono text-xs text-amber-400">Direct Account Alert</p>
                            <h3 className="font-display text-lg font-extrabold text-white">
                              Message {notifyCustomer.name}
                            </h3>
                            <p className="text-xs text-stone-400">{notifyCustomer.email}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setNotifyCustomer(null)}
                            className="rounded-lg p-1.5 text-stone-400 hover:text-white cursor-pointer"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>

                        <input
                          type="text"
                          required
                          value={notifyTitle}
                          onChange={(e) => setNotifyTitle(e.target.value)}
                          placeholder="Alert title (e.g., Payment Verified)"
                          className="w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                        />
                        <textarea
                          rows={3}
                          required
                          value={notifyBody}
                          onChange={(e) => setNotifyBody(e.target.value)}
                          placeholder="Message sent directly to their BellisTrips Notifications Centre..."
                          className="w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setNotifyCustomer(null)}
                            className="min-h-[38px] rounded-xl border border-white/10 px-4 text-xs text-stone-300 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={busyNotify}
                            className="min-h-[38px] rounded-xl bg-amber-500 px-5 text-xs font-extrabold text-[#12100E] cursor-pointer disabled:opacity-50"
                          >
                            {busyNotify ? 'Sending...' : 'Send Direct Alert'}
                          </button>
                        </div>
                      </form>
                    </div>
                  )}
                </section>
              );
            })()}

          {/* 6. KITCHENS */}
          {section === 'kitchens' && (
            <section className="space-y-4">
              {kitchens.map((k) => (
                <div
                  key={k.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#181614] p-4"
                >
                  <div className="flex items-center gap-3.5">
                    <HotelBrandCover
                      kitchen={k}
                      meals={meals}
                      variant="compact"
                      showStatusBadge={false}
                    />
                    <div>
                      <h3 className="font-bold text-white text-sm">{k.name}</h3>
                      <p className="text-xs text-stone-400">
                        {k.campus_area} · {k.opening_hours}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-xs">
                    <label className="text-stone-300">
                      Delivery KSh:{' '}
                      <input
                        type="number"
                        defaultValue={k.delivery_fee}
                        onBlur={(e) => handleUpdateKitchenFee(k.id, Number(e.target.value))}
                        className="ml-1 w-20 rounded-lg border border-white/10 bg-[#0E0D0C] px-2 py-1 text-white tabular-nums"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => handleToggleKitchen(k)}
                      className={`rounded-xl px-3.5 py-2 font-bold cursor-pointer ${
                        k.is_open
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : 'bg-red-500/15 text-red-300 border border-red-500/30'
                      }`}
                    >
                      {k.is_open ? 'Open (Click to Close)' : 'Closed (Click to Open)'}
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* 7. MEALS & MENU */}
          {section === 'meals' &&
            (() => {
              const filteredMeals = meals.filter((m) => {
                if (mealKitchenFilter !== 'ALL' && m.kitchen_id !== mealKitchenFilter) return false;
                if (mealSearch.trim()) {
                  const q = mealSearch.trim().toLowerCase();
                  const hay = `${m.name} ${m.category} ${m.description}`.toLowerCase();
                  if (!hay.includes(q)) return false;
                }
                return true;
              });

              return (
                <section className="space-y-6">
                  <form
                    onSubmit={handleCreateMeal}
                    className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-3"
                  >
                    <h2 className="font-display text-base font-extrabold text-white">Add New Menu Item</h2>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                      <input
                        type="text"
                        required
                        value={newMealName}
                        onChange={(e) => setNewMealName(e.target.value)}
                        placeholder="Meal name"
                        className="rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white"
                      />
                      <select
                        value={newMealKitchen || kitchens[0]?.id || ''}
                        onChange={(e) => setNewMealKitchen(e.target.value)}
                        className="rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white"
                      >
                        {kitchens.map((k) => (
                          <option key={k.id} value={k.id}>
                            {k.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={newMealCategory}
                        onChange={(e) => setNewMealCategory(e.target.value)}
                        placeholder="Category"
                        className="rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white"
                      />
                      <input
                        type="number"
                        required
                        min={10}
                        max={50000}
                        value={newMealPrice}
                        onChange={(e) => setNewMealPrice(e.target.value)}
                        placeholder="Price KSh"
                        className="rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white tabular-nums"
                      />
                      <select
                        value={newMealImage}
                        onChange={(e) => setNewMealImage(e.target.value)}
                        className="rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white"
                      >
                        {mealImageChoices.map((img) => (
                          <option key={img} value={img}>
                            {img.replace('/images/food/', '')}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={newMealDesc}
                        onChange={(e) => setNewMealDesc(e.target.value)}
                        placeholder="Short appetizing description"
                        className="flex-1 min-w-[200px] rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white"
                      />
                      <button
                        type="submit"
                        className="rounded-xl bg-amber-500 px-5 py-2 text-xs font-extrabold text-[#12100E] cursor-pointer"
                      >
                        Add Meal
                      </button>
                    </div>
                  </form>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-stone-500" />
                      <input
                        type="search"
                        value={mealSearch}
                        onChange={(e) => setMealSearch(e.target.value)}
                        placeholder="Filter meals by name or category..."
                        className="w-full min-h-[38px] rounded-xl border border-white/10 bg-[#181614] pl-8 pr-3 text-xs text-white"
                      />
                    </div>
                    <select
                      value={mealKitchenFilter}
                      onChange={(e) => setMealKitchenFilter(e.target.value)}
                      className="min-h-[38px] rounded-xl border border-white/10 bg-[#181614] px-3 text-xs text-white"
                    >
                      <option value="ALL">All Kitchens ({meals.length})</option>
                      {kitchens.map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {filteredMeals.map((m) => (
                      <div
                        key={m.id}
                        className="flex flex-col gap-2.5 rounded-2xl border border-white/[0.08] bg-[#181614] p-3.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={m.image_url}
                              alt={m.name}
                              referrerPolicy="no-referrer"
                              className="h-12 w-12 rounded-xl object-cover shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="font-bold text-white truncate">{m.name}</p>
                              <p className="text-stone-400 tabular-nums">
                                KSh {m.base_price}
                                {m.is_student_deal && m.deal_price ? ` (Deal KSh ${m.deal_price})` : ''} · {m.category}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleToggleMeal(m)}
                              className={`rounded-lg px-2.5 py-1.5 font-bold cursor-pointer ${
                                m.is_available
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-red-500/15 text-red-300'
                              }`}
                            >
                              {m.is_available ? 'In Stock' : 'Sold Out'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditMealModal(m)}
                              className="rounded-lg border border-white/10 bg-[#12100E] p-1.5 text-stone-300 hover:border-amber-500/40 hover:text-amber-300 cursor-pointer"
                              title="Edit meal"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDeleteMealId(confirmDeleteMealId === m.id ? null : m.id)
                              }
                              className="rounded-lg border border-white/10 bg-[#12100E] p-1.5 text-stone-400 hover:border-red-500/40 hover:text-red-300 cursor-pointer"
                              title="Delete meal"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {confirmDeleteMealId === m.id && (
                          <div className="flex items-center justify-between gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2">
                            <span className="text-[11px] font-semibold text-red-200">
                              Delete {m.name} permanently?
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMealId(null)}
                                className="rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-stone-300 cursor-pointer"
                              >
                                Keep
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteMeal(m.id, m.name)}
                                className="rounded-lg bg-red-500 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {editingMeal && (
                    <div
                      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
                      role="dialog"
                      aria-modal="true"
                      aria-label={`Edit ${editingMeal.name}`}
                    >
                      <form
                        onSubmit={handleSaveMealEdit}
                        className="w-full max-w-lg rounded-3xl border border-white/15 bg-[#181614] p-6 space-y-4 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <h3 className="font-display text-lg font-extrabold text-white">
                            Edit Meal: {editingMeal.name}
                          </h3>
                          <button
                            type="button"
                            onClick={() => setEditingMeal(null)}
                            className="rounded-lg p-1.5 text-stone-400 hover:text-white cursor-pointer"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            required
                            value={editMealForm.name}
                            onChange={(e) =>
                              setEditMealForm((p) => ({ ...p, name: e.target.value }))
                            }
                            placeholder="Meal name"
                            className="rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-white"
                          />
                          <input
                            type="text"
                            required
                            value={editMealForm.category}
                            onChange={(e) =>
                              setEditMealForm((p) => ({ ...p, category: e.target.value }))
                            }
                            placeholder="Category"
                            className="rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-white"
                          />
                          <input
                            type="number"
                            required
                            min={10}
                            value={editMealForm.basePrice}
                            onChange={(e) =>
                              setEditMealForm((p) => ({ ...p, basePrice: e.target.value }))
                            }
                            placeholder="Base price KSh"
                            className="rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-white tabular-nums"
                          />
                          <input
                            type="text"
                            value={editMealForm.prepTimeLabel}
                            onChange={(e) =>
                              setEditMealForm((p) => ({ ...p, prepTimeLabel: e.target.value }))
                            }
                            placeholder="Prep time (e.g. 15-25 min)"
                            className="rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-white"
                          />
                        </div>

                        <select
                          value={editMealForm.imageUrl}
                          onChange={(e) =>
                            setEditMealForm((p) => ({ ...p, imageUrl: e.target.value }))
                          }
                          className="w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-white"
                        >
                          {mealImageChoices.map((img) => (
                            <option key={img} value={img}>
                              {img.replace('/images/food/', '')}
                            </option>
                          ))}
                        </select>

                        <textarea
                          rows={2}
                          value={editMealForm.description}
                          onChange={(e) =>
                            setEditMealForm((p) => ({ ...p, description: e.target.value }))
                          }
                          placeholder="Description"
                          className="w-full rounded-xl border border-white/10 bg-[#0E0D0C] p-3 text-white"
                        />

                        <div className="flex flex-wrap items-center gap-4">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer text-stone-300">
                            <input
                              type="checkbox"
                              checked={editMealForm.isStudentDeal}
                              onChange={(e) =>
                                setEditMealForm((p) => ({ ...p, isStudentDeal: e.target.checked }))
                              }
                              className="accent-amber-500"
                            />
                            Student Deal
                          </label>
                          {editMealForm.isStudentDeal && (
                            <input
                              type="number"
                              min={10}
                              value={editMealForm.dealPrice}
                              onChange={(e) =>
                                setEditMealForm((p) => ({ ...p, dealPrice: e.target.value }))
                              }
                              placeholder="Deal Price KSh"
                              className="w-32 rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-1.5 text-white tabular-nums"
                            />
                          )}
                          <label className="inline-flex items-center gap-1.5 cursor-pointer text-stone-300">
                            <input
                              type="checkbox"
                              checked={editMealForm.isPopular}
                              onChange={(e) =>
                                setEditMealForm((p) => ({ ...p, isPopular: e.target.checked }))
                              }
                              className="accent-amber-500"
                            />
                            Popular
                          </label>
                          <label className="inline-flex items-center gap-1.5 cursor-pointer text-stone-300">
                            <input
                              type="checkbox"
                              checked={editMealForm.isFeatured}
                              onChange={(e) =>
                                setEditMealForm((p) => ({ ...p, isFeatured: e.target.checked }))
                              }
                              className="accent-amber-500"
                            />
                            Featured
                          </label>
                        </div>

                        <div className="flex justify-end gap-2 pt-2">
                          <button
                            type="button"
                            onClick={() => setEditingMeal(null)}
                            className="min-h-[38px] rounded-xl border border-white/10 px-4 text-stone-300 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="min-h-[38px] rounded-xl bg-amber-500 px-5 font-extrabold text-[#12100E] cursor-pointer"
                          >
                            Save Changes
                          </button>
                        </div>
                      </form>
                    </div>
                  )}
                </section>
              );
            })()}

          {/* 11. PROMOTIONS & PROMO CODES */}
          {section === 'promotions' && (
            <section className="space-y-6">
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <form
                  onSubmit={handleCreatePromoCode}
                  className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-3"
                >
                  <h2 className="font-display text-base font-extrabold text-white">Create / Update Promo Code</h2>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={newPromoCode}
                      onChange={(e) => setNewPromoCode(e.target.value.toUpperCase())}
                      placeholder="Code (e.g., EGERTON15)"
                      className="rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white"
                    />
                    <select
                      value={newPromoType}
                      onChange={(e) => setNewPromoType(e.target.value as 'percent' | 'fixed')}
                      className="rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white"
                    >
                      <option value="percent">% Discount</option>
                      <option value="fixed">Fixed KSh Off</option>
                    </select>
                    <input
                      type="number"
                      required
                      value={newPromoVal}
                      onChange={(e) => setNewPromoVal(e.target.value)}
                      placeholder="Value"
                      className="rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="number"
                      required
                      value={newPromoMin}
                      onChange={(e) => setNewPromoMin(e.target.value)}
                      placeholder="Min order KSh"
                      className="rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <input
                    type="text"
                    value={newPromoDesc}
                    onChange={(e) => setNewPromoDesc(e.target.value)}
                    placeholder="Description"
                    className="w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-[#12100E] cursor-pointer"
                  >
                    Save Promo Code
                  </button>
                </form>

                <form
                  onSubmit={handleCreateBanner}
                  className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-3"
                >
                  <h2 className="font-display text-base font-extrabold text-white">Add Home Promotion Banner</h2>
                  <input
                    type="text"
                    required
                    value={bannerTitle}
                    onChange={(e) => setBannerTitle(e.target.value)}
                    placeholder="Banner Headline"
                    className="w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="text"
                    required
                    value={bannerSub}
                    onChange={(e) => setBannerSub(e.target.value)}
                    placeholder="Subtitle offer details"
                    className="w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={bannerBadge}
                      onChange={(e) => setBannerBadge(e.target.value)}
                      placeholder="Badge (e.g. Campus Deal)"
                      className="rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={bannerCode}
                      onChange={(e) => setBannerCode(e.target.value.toUpperCase())}
                      placeholder="Promo code (optional)"
                      className="rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <select
                    value={bannerImage}
                    onChange={(e) => setBannerImage(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2 text-xs text-white"
                  >
                    {mealImageChoices.map((img) => (
                      <option key={img} value={img}>
                        Banner Image: {img.replace('/images/food/', '')}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-[#12100E] cursor-pointer"
                  >
                    Publish Banner
                  </button>
                </form>
              </div>

              <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-3">
                <h3 className="text-sm font-bold text-white">Promo Codes ({promoCodes.length})</h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {promoCodes.map((p) => (
                    <div
                      key={p.code}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#12100E] p-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-mono font-bold text-amber-400">{p.code}</p>
                        <p className="text-stone-400 truncate">
                          {p.description} (Min KSh {p.min_order})
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/admin/promo-codes/${p.code}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ isActive: !p.is_active }),
                            });
                            loadSectionData();
                          }}
                          className={`rounded-lg px-2.5 py-1 font-bold cursor-pointer ${
                            p.is_active ? 'bg-emerald-500/15 text-emerald-300' : 'bg-stone-700 text-stone-300'
                          }`}
                        >
                          {p.is_active ? 'Active' : 'Paused'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePromoCode(p.code)}
                          className="rounded-lg border border-white/10 p-1.5 text-stone-400 hover:border-red-500/40 hover:text-red-300 cursor-pointer"
                          title="Delete promo code"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-3">
                <h3 className="text-sm font-bold text-white">Home Showcase Banners ({promotions.length})</h3>
                {promotions.length === 0 ? (
                  <p className="text-xs text-stone-400">No promotional banners published yet.</p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {promotions.map((b) => (
                      <div
                        key={b.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-[#12100E] p-3 text-xs"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={b.image_url}
                            alt={b.title}
                            className="h-12 w-16 rounded-xl object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-white truncate">{b.title}</p>
                            <p className="text-stone-400 truncate">{b.subtitle}</p>
                            {b.promo_code && (
                              <span className="font-mono text-[10px] font-bold text-amber-400">
                                Code: {b.promo_code}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleBanner(b)}
                            className={`rounded-lg px-2.5 py-1 font-bold cursor-pointer ${
                              b.is_active
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-stone-700 text-stone-300'
                            }`}
                          >
                            {b.is_active ? 'Live' : 'Paused'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBanner(b.id)}
                            className="rounded-lg border border-white/10 p-1.5 text-stone-400 hover:border-red-500/40 hover:text-red-300 cursor-pointer"
                            title="Delete banner"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* 12. ANNOUNCEMENTS */}
          {section === 'announcements' && (
            <form
              onSubmit={handleBroadcast}
              className="rounded-3xl border border-white/[0.08] bg-[#181614] p-6 space-y-4 max-w-xl"
            >
              <h2 className="font-display text-lg font-extrabold text-white">
                Broadcast Campus Announcement
              </h2>
              <p className="text-xs text-stone-400">
                Appears in all users&apos; Notifications Centre immediately.
              </p>
              <input
                type="text"
                required
                value={announceTitle}
                onChange={(e) => setAnnounceTitle(e.target.value)}
                placeholder="Announcement headline"
                className="w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white"
              />
              <textarea
                rows={3}
                required
                value={announceMsg}
                onChange={(e) => setAnnounceMsg(e.target.value)}
                placeholder="Message to students and campus riders..."
                className="w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white"
              />
              <button
                type="submit"
                className="rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-2.5 text-xs font-extrabold text-[#12100E] cursor-pointer"
              >
                Send Broadcast
              </button>
            </form>
          )}

          {/* 13. REVIEWS & SUPPORT */}
          {section === 'reviews' && (
            <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-3">
                <h2 className="font-display text-base font-extrabold text-white">Customer Food Reviews</h2>
                {reviews.map((r) => (
                  <div key={r.id} className="rounded-xl border border-white/[0.06] bg-[#12100E] p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">{r.user_name}</span>
                      <span className="inline-flex items-center gap-1 text-amber-400 font-bold">
                        <Star className="h-3 w-3 fill-amber-400" /> {r.rating}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-500">
                      {r.meal_name ?? r.kitchen_name}
                    </p>
                    <p className="mt-1 text-stone-300">{r.comment}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-3">
                <h2 className="font-display text-base font-extrabold text-white">Support Tickets</h2>
                {tickets.length === 0 ? (
                  <p className="text-xs text-stone-400">No support tickets yet.</p>
                ) : (
                  tickets.map((t) => (
                    <div key={t.id} className="rounded-xl border border-white/[0.06] bg-[#12100E] p-3.5 text-xs space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white">{t.subject}</span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                            t.status === 'RESOLVED'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {t.status}
                        </span>
                      </div>
                      <p className="text-stone-300">{t.message}</p>
                      <p className="text-[11px] text-stone-500">
                        {t.customer_name} ({t.customer_email})
                        {t.order_number ? ` · Order ${t.order_number}` : ''}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-2.5">
                        <input
                          type="text"
                          value={supportReplyById[t.id] ?? ''}
                          onChange={(e) =>
                            setSupportReplyById((prev) => ({ ...prev, [t.id]: e.target.value }))
                          }
                          placeholder="Write reply to customer notification centre..."
                          className="flex-1 min-w-[180px] min-h-[34px] rounded-lg border border-white/10 bg-[#181614] px-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleSupportUpdate(t, t.status === 'RESOLVED' ? 'OPEN' : 'RESOLVED')}
                          className="min-h-[34px] rounded-lg bg-amber-500 px-3 text-[11px] font-extrabold text-[#12100E] cursor-pointer whitespace-nowrap"
                        >
                          {t.status === 'RESOLVED' ? 'Reopen' : 'Reply & Resolve'}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          {/* 14. REPORTS */}
          {section === 'reports' && overview && (
            <section className="rounded-3xl border border-white/[0.08] bg-[#181614] p-6 space-y-5">
              <h2 className="font-display text-lg font-extrabold text-white">Revenue &amp; Operations Analytics</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
                <div className="rounded-2xl border border-white/[0.06] bg-[#12100E] p-4">
                  <p className="text-stone-400">Completion Rate</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-emerald-400 tabular-nums">
                    {overview.stats.totalOrders > 0
                      ? `${Math.round((overview.stats.completedOrders / overview.stats.totalOrders) * 100)}%`
                      : '0%'}
                  </p>
                </div>
                <div className="rounded-2xl border border-white/[0.06] bg-[#12100E] p-4">
                  <p className="text-stone-400">Average Order Value</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-amber-400 tabular-nums">
                    KSh{' '}
                    {overview.stats.totalOrders > 0
                      ? Math.round(overview.stats.totalSales / overview.stats.totalOrders)
                      : 0}
                  </p>
                </div>
                <div className="rounded-2xl border border-white/[0.06] bg-[#12100E] p-4">
                  <p className="text-stone-400">Points Liability (Issued)</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-white tabular-nums">
                    {overview.stats.pointsIssued} pts
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* 15. STAFF & PERMISSIONS */}
          {section === 'staff' && (
            <section className="space-y-6">
              {securitySummary && (
                <div className="rounded-3xl border border-amber-500/25 bg-[#181614] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-5 w-5 text-amber-400" />
                      <div>
                        <h2 className="font-display text-base font-extrabold text-white">
                          Security &amp; Session Governance
                        </h2>
                        <p className="text-xs text-stone-400">
                          Staff sessions expire every 12 hours; failed login attempts enforce exponential lockouts.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRevokeAllOtherStaff}
                      className="rounded-xl border border-red-500/35 bg-red-500/15 px-3.5 py-2 text-xs font-bold text-red-300 hover:bg-red-500/25 cursor-pointer"
                    >
                      Sign Out All Other Staff
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                    <div className="rounded-2xl border border-white/[0.06] bg-[#12100E] p-3">
                      <p className="text-stone-400">Active Sessions</p>
                      <p className="mt-1 font-display text-xl font-extrabold text-white tabular-nums">
                        {securitySummary.activeSessions} ({securitySummary.staffSessionsCount} staff)
                      </p>
                    </div>
                    <div className="rounded-2xl border border-white/[0.06] bg-[#12100E] p-3">
                      <p className="text-stone-400">Flagged Alerts (24h)</p>
                      <p className="mt-1 font-display text-xl font-extrabold text-amber-400 tabular-nums">
                        {securitySummary.suspiciousLast24h}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-white/[0.06] bg-[#12100E] p-3">
                      <p className="text-stone-400">Active Auth Lockouts</p>
                      <p className="mt-1 font-display text-xl font-extrabold text-red-400 tabular-nums">
                        {securitySummary.activeLockoutsCount}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-white/[0.06] bg-[#12100E] p-3">
                      <p className="text-stone-400">Live WebSockets</p>
                      <p className="mt-1 font-display text-xl font-extrabold text-emerald-400 tabular-nums">
                        {securitySummary.realtime.connectedClients} ({securitySummary.realtime.staffClients} staff)
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-4">
                <h2 className="font-display text-lg font-extrabold text-white">Staff Roles &amp; Permissions</h2>
                <p className="text-xs text-stone-400">
                  Server-side RBAC restricts endpoints by role (`customer`, `support_staff`, `kitchen_manager`, `order_manager`, `admin`, `super_admin`).
                </p>
                <div className="space-y-2.5">
                  {staffUsers.map((u) => (
                    <div
                      key={u.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-[#12100E] p-3.5 text-xs"
                    >
                      <div>
                        <p className="font-bold text-white">{u.name}</p>
                        <p className="text-stone-400">{u.email}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {u.role === 'rider' ? (
                          <span className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300">
                            rider (Rider Management)
                          </span>
                        ) : (
                          <select
                            value={u.role}
                            disabled={u.id === user.id}
                            onChange={(e) => handleRoleUpdate(u.id, e.target.value as UserRole)}
                            className="rounded-lg border border-white/10 bg-[#181614] px-3 py-1.5 text-xs text-white"
                          >
                            {(
                              [
                                'customer',
                                'support_staff',
                                'kitchen_manager',
                                'order_manager',
                                'admin',
                                'super_admin',
                              ] as UserRole[]
                            ).map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRevokeUserSessions(u.id, u.name)}
                          className="rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-red-300 hover:bg-red-500/20 cursor-pointer"
                        >
                          Revoke Sessions
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* 16. AUDIT LOGS */}
          {section === 'audit_logs' && (
            <section className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg font-extrabold text-white">Security &amp; Action Audit Logs</h2>
                {securitySummary && (
                  <span className="text-xs text-stone-400 tabular-nums">
                    {securitySummary.suspiciousLast24h} flagged (24h) · {securitySummary.activeLockoutsCount} locked IP/accounts
                  </span>
                )}
              </div>
              <div className="space-y-2">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className={`rounded-2xl border p-3.5 text-xs ${
                      log.suspicious_flag
                        ? 'border-red-500/40 bg-red-500/10'
                        : 'border-white/[0.06] bg-[#12100E]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-amber-300">
                        {log.suspicious_flag ? '[FLAGGED] ' : ''}
                        {log.action}
                      </span>
                      <span className="text-[11px] text-stone-400 tabular-nums">
                        {new Date(log.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1 text-stone-300">
                      Actor: {log.actor_id} ({log.actor_role}) · Target: {log.target_type} ({log.target_id})
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-stone-400 break-all">
                      {JSON.stringify(log.details)}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 17. SETTINGS */}
          {section === 'settings' && (
            <section className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-4">
              <h2 className="font-display text-lg font-extrabold text-white">Application Settings</h2>
              <div className="space-y-3">
                {settingsRows.map((s) => (
                  <div
                    key={s.key}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-[#12100E] p-3.5 text-xs"
                  >
                    <div>
                      <p className="font-mono font-bold text-amber-300">
                        {s.key === 'off_campus_per_km_rate'
                          ? 'off_campus_per_km_rate (Per-KM off-campus rate KSh/km)'
                          : s.key}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        Updated {new Date(s.updated_at).toLocaleString()}
                      </p>
                    </div>
                    <input
                      type="text"
                      defaultValue={s.value}
                      onBlur={(e) => handleSettingSave(s.key, e.target.value)}
                      className="w-48 rounded-lg border border-white/10 bg-[#181614] px-3 py-1.5 text-xs text-white"
                    />
                  </div>
                ))}
              </div>
            </section>
          )}
          {/* 18. RIDER MANAGEMENT */}
          {section === 'riders' && (
            <AdminRiderManagement
              orders={orders}
              realtimeRefreshTick={realtimeRefreshTick}
              onRefreshOrders={loadSectionData}
            />
          )}
        </main>
      </div>
    </div>
  );
};
