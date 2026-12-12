import { useCallback, useEffect, useRef, useState } from 'react';
import { Phone, RefreshCw, WifiOff } from 'lucide-react';
import { apiRequest, setAuthToken, setCookieSessionActive } from './api/client';
import {
  clearOfflineUserCaches,
  loadOfflineCatalog,
  loadOfflineMealPlan,
  loadOfflineOrders,
  saveOfflineCatalog,
  saveOfflineMealPlan,
  saveOfflineOrders,
} from './api/offlineStore';
import { AppSplashScreen } from './components/AppSplashScreen';
import { AuthModal } from './components/AuthModal';
import { BottomNav } from './components/BottomNav';
import { CartCheckoutDrawer } from './components/CartCheckoutDrawer';
import { ConfettiBurst } from './components/ConfettiBurst';
import { HomeCatalogSkeleton } from './components/LoadingSkeletons';
import { InstalledNotificationsModal } from './components/InstalledNotificationsModal';
import { LiveNotificationStack, type LiveAlertBanner } from './components/LiveNotificationStack';
import { MealDetailSheet } from './components/MealDetailSheet';
import { TopHeader } from './components/TopHeader';
import { WebPushPermissionBanner } from './components/WebPushPermissionBanner';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useRealtimeEvents } from './hooks/useRealtimeEvents';
import { AdminDashboard } from './pages/AdminDashboard';
import { ErrandsPage } from './pages/ErrandsPage';
import { FoodPage } from './pages/FoodPage';
import { GroupOrderPage } from './pages/GroupOrderPage';
import { FavouritesPage } from './pages/FavouritesPage';
import { HelpPage } from './pages/HelpPage';
import { HomePage } from './pages/HomePage';
import { KitchenDetailPage } from './pages/KitchenDetailPage';
import { MealPlannerPage } from './pages/MealPlannerPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { OrdersPage } from './pages/OrdersPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { ProfilePage } from './pages/ProfilePage';
import { RewardsPage } from './pages/RewardsPage';
import { RiderDashboardPage } from './pages/RiderDashboardPage';
import { RiderRecruitmentPage } from './pages/RiderRecruitmentPage';
import { DEFAULT_CAMPUS_ZONES } from './types/bellis';
import type {
  AppTab,
  AuthUser,
  CartItem,
  GroupOrderDetail,
  Kitchen,
  Meal,
  MealPlanSlot,
  NotificationItem,
  OrderRecord,
  PricingConfig,
  PromoCode,
  PromotionBanner,
  Review,
  SavedLocation,
  WalletSummary,
} from './types/bellis';

const DEFAULT_WALLET: WalletSummary = {
  availablePoints: 0,
  pendingPoints: 0,
  lifetimeEarned: 0,
  pointsRedeemed: 0,
};

function readUiPref<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeUiPref(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

const VALID_TABS: readonly AppTab[] = [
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

function getInitialGroupCode(): string | null {
  try {
    const raw = new URLSearchParams(window.location.search).get('group') || '';
    const cleaned = raw.trim().toUpperCase();
    return cleaned || null;
  } catch {
    return null;
  }
}

function getInitialTab(): AppTab {
  if (getInitialGroupCode()) return 'group';
  try {
    const raw = (new URLSearchParams(window.location.search).get('tab') || '').trim().toLowerCase();
    if ((VALID_TABS as readonly string[]).includes(raw)) {
      return raw as AppTab;
    }
  } catch {
    // Ignore URL parse error
  }
  return 'home';
}

function getOrCreateGuestKey(): string {
  const existing = readUiPref<string>('bellis_group_guest_key', '');
  if (existing && /^gst_[a-zA-Z0-9_-]{6,40}$/.test(existing)) {
    return existing;
  }
  const generated = `gst_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
  writeUiPref('bellis_group_guest_key', generated);
  return generated;
}

export default function App() {
  const [activeGroupCode, setActiveGroupCode] = useState<string | null>(() => getInitialGroupCode());
  const [activeTab, setActiveTab] = useState<AppTab>(() => getInitialTab());
  const [foodCategory, setFoodCategory] = useState('All');
  const [selectedKitchenId, setSelectedKitchenId] = useState<string | null>(null);
  const [selectedMeal, setSelectedMeal] = useState<Meal | null>(null);

  const [campusZones, setCampusZones] = useState<string[]>(DEFAULT_CAMPUS_ZONES);
  const [pricingConfig, setPricingConfig] = useState<PricingConfig>({
    insideCampusFee: 40,
    njokerioAheroStandardFee: 50,
    tattonFee: 65,
    offCampusPerKmRate: 40,
  });
  const [campusLocation, setCampusLocation] = useState<string>(() => {
    const saved = readUiPref('bellis_campus_zone', 'Hollywood');
    return DEFAULT_CAMPUS_ZONES.includes(saved) ? saved : 'Hollywood';
  });

  const [kitchens, setKitchens] = useState<Kitchen[]>([]);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [promoCodes, setPromoCodes] = useState<PromoCode[]>([]);
  const [promotions, setPromotions] = useState<PromotionBanner[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [incomingCode, setIncomingCode] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const raw = params.get('ref') || params.get('promo') || '';
      return raw.trim().toUpperCase() || null;
    } catch {
      return null;
    }
  });

  // Authenticated state (Bearer token kept in memory inside api/client.ts)
  const [user, setUser] = useState<AuthUser | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [wallet, setWallet] = useState<WalletSummary>(DEFAULT_WALLET);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [savedLocations, setSavedLocations] = useState<SavedLocation[]>([]);
  const [favouriteIds, setFavouriteIds] = useState<string[]>(() =>
    readUiPref('bellis_guest_favs', [])
  );

  // Local UI convenience state (only user actions — never fabricated history)
  const [cart, setCart] = useState<CartItem[]>([]);
  const [recentMealIds, setRecentMealIds] = useState<string[]>(() =>
    readUiPref('bellis_recent_meals', [])
  );
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    readUiPref('bellis_recent_searches', [])
  );

  const [cartOpen, setCartOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [liveAlerts, setLiveAlerts] = useState<LiveAlertBanner[]>([]);
  const [realtimeRefreshTick, setRealtimeRefreshTick] = useState(0);

  const [showSplash, setShowSplash] = useState(true);
  const [splashMinDone, setSplashMinDone] = useState(false);
  const [confettiKey, setConfettiKey] = useState(0);
  const [mealPlanSlots, setMealPlanSlots] = useState<MealPlanSlot[]>(() => loadOfflineMealPlan());
  const [mealPlanLoading, setMealPlanLoading] = useState(false);

  const [activeGroup, setActiveGroup] = useState<GroupOrderDetail | null>(null);
  const [myGroups, setMyGroups] = useState<GroupOrderDetail[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [guestKey] = useState<string>(() => getOrCreateGuestKey());
  const [guestName, setGuestName] = useState<string>(() =>
    readUiPref('bellis_group_guest_name', '')
  );

  const { isOnline } = useOnlineStatus();
  const prevOnlineRef = useRef(isOnline);
  const recentOrderBannerRef = useRef<Map<string, number>>(new Map());

  const dismissLiveAlert = useCallback((id: string) => {
    setLiveAlerts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushLiveAlert = useCallback(
    (incoming: Omit<LiveAlertBanner, 'id' | 'createdAt'> & { id?: string; createdAt?: string }) => {
      const next: LiveAlertBanner = {
        id: incoming.id ?? `alrt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        notificationId: incoming.notificationId,
        kind: incoming.kind,
        category: incoming.category,
        title: incoming.title,
        message: incoming.message,
        createdAt: incoming.createdAt ?? new Date().toISOString(),
        linkTab: incoming.linkTab ?? null,
        urgent: incoming.urgent,
      };
      setLiveAlerts((prev) => {
        if (next.notificationId && prev.some((p) => p.notificationId === next.notificationId)) {
          return prev;
        }
        if (
          next.kind === 'toast' &&
          prev[0]?.kind === 'toast' &&
          prev[0]?.title === next.title &&
          Date.now() - new Date(prev[0].createdAt).getTime() < 1500
        ) {
          return prev;
        }
        return [next, ...prev].slice(0, 6);
      });
    },
    []
  );

  const showToast = useCallback(
    (msg: string) => {
      pushLiveAlert({
        kind: 'toast',
        category: 'SYSTEM',
        title: msg,
      });
    },
    [pushLiveAlert]
  );

  const triggerConfetti = useCallback(() => {
    setConfettiKey((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const minTimer = window.setTimeout(() => setSplashMinDone(true), 650);
    const maxTimer = window.setTimeout(() => setShowSplash(false), 2400);
    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
    };
  }, []);

  useEffect(() => {
    if (splashMinDone && !catalogLoading) {
      setShowSplash(false);
    }
  }, [splashMinDone, catalogLoading]);

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const data = await apiRequest<{
        campusZones: string[];
        pricingConfig?: PricingConfig;
        kitchens: Kitchen[];
        meals: Meal[];
        promoCodes?: PromoCode[];
        promotions: PromotionBanner[];
        reviews: Review[];
      }>('/api/catalog');
      setCampusZones(data.campusZones);
      if (data.pricingConfig) setPricingConfig(data.pricingConfig);
      setKitchens(data.kitchens);
      setMeals(data.meals);
      if (Array.isArray(data.promoCodes)) setPromoCodes(data.promoCodes);
      setPromotions(data.promotions);
      setReviews(data.reviews);
      saveOfflineCatalog({
        campusZones: data.campusZones,
        pricingConfig: data.pricingConfig,
        kitchens: data.kitchens,
        meals: data.meals,
        promoCodes: data.promoCodes,
        promotions: data.promotions,
        reviews: data.reviews,
      });
    } catch (err) {
      const cached = loadOfflineCatalog();
      if (cached) {
        setCampusZones(cached.campusZones);
        if (cached.pricingConfig) setPricingConfig(cached.pricingConfig);
        setKitchens(cached.kitchens);
        setMeals(cached.meals);
        if (Array.isArray(cached.promoCodes)) setPromoCodes(cached.promoCodes);
        setPromotions(cached.promotions);
        setReviews(cached.reviews);
        setCatalogError(null);
        showToast('Offline mode: showing cached Egerton menus.');
      } else {
        setCatalogError(err instanceof Error ? err.message : 'Unable to load BellisTrips menu.');
      }
    } finally {
      setCatalogLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const loadUserData = useCallback(async () => {
    setMealPlanLoading(true);
    setGroupsLoading(true);
    try {
      const [me, ordRes, notifRes, profRes, planRes, groupRes] = await Promise.all([
        apiRequest<{ user: AuthUser; wallet: WalletSummary; permissions: string[] }>('/api/auth/me'),
        apiRequest<{ orders: OrderRecord[] }>('/api/orders'),
        apiRequest<{ notifications: NotificationItem[] }>('/api/notifications'),
        apiRequest<{ locations: SavedLocation[]; favouriteMealIds: string[] }>('/api/profile'),
        apiRequest<{ slots: MealPlanSlot[] }>('/api/meal-plans'),
        apiRequest<{ groups: GroupOrderDetail[] }>('/api/group-orders/mine').catch(() => ({ groups: [] })),
      ]);
      setCookieSessionActive(true);
      setUser(me.user);
      setWallet(me.wallet);
      setPermissions(me.permissions);
      setOrders(ordRes.orders);
      saveOfflineOrders(ordRes.orders);
      setNotifications(notifRes.notifications);
      setSavedLocations(profRes.locations);
      setFavouriteIds(profRes.favouriteMealIds);
      setMealPlanSlots(planRes.slots);
      saveOfflineMealPlan(planRes.slots);
      setMyGroups(groupRes.groups);
    } catch {
      const cachedOrders = loadOfflineOrders();
      if (cachedOrders.length > 0) {
        setOrders((prev) => (prev.length > 0 ? prev : cachedOrders));
      }
      const cachedPlans = loadOfflineMealPlan();
      if (cachedPlans.length > 0) {
        setMealPlanSlots((prev) => (prev.length > 0 ? prev : cachedPlans));
      }
    } finally {
      setMealPlanLoading(false);
      setGroupsLoading(false);
    }
  }, []);

  // Silently restore active HttpOnly session on boot so page reloads stay connected 24/7
  useEffect(() => {
    let mounted = true;
    apiRequest<{ user: AuthUser; wallet: WalletSummary; permissions: string[] }>('/api/auth/me')
      .then((me) => {
        if (!mounted) return;
        setCookieSessionActive(true);
        setUser(me.user);
        setWallet(me.wallet);
        setPermissions(me.permissions);
        void loadUserData();
      })
      .catch(() => {
        // Visitor has no active session — keep guest mode cleanly
      });
    return () => {
      mounted = false;
    };
  }, [loadUserData]);

  // Keep orders, notifications, and live menus synchronized 24/7 on focus and every 60s
  useEffect(() => {
    const syncLive = () => {
      if (!isOnline || document.visibilityState !== 'visible') return;
      void loadCatalog();
      if (user) {
        void loadUserData();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncLive();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    const intervalId = window.setInterval(syncLive, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(intervalId);
    };
  }, [isOnline, user, loadCatalog, loadUserData]);

  useEffect(() => {
    if (!activeGroupCode) {
      setActiveGroup(null);
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('group')) {
          url.searchParams.delete('group');
          window.history.replaceState({}, '', url.pathname + url.search);
        }
      } catch {
        // Ignore URL errors
      }
      return;
    }

    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('group') !== activeGroupCode) {
        url.searchParams.set('group', activeGroupCode);
        window.history.replaceState({}, '', url.pathname + url.search);
      }
    } catch {
      // Ignore URL errors
    }

    let active = true;
    apiRequest<{ group: GroupOrderDetail }>(`/api/group-orders/${encodeURIComponent(activeGroupCode)}`)
      .then((res) => {
        if (active) setActiveGroup(res.group);
      })
      .catch((err) => {
        if (active) {
          setActiveGroup(null);
          setActiveGroupCode(null);
          showToast(err instanceof Error ? err.message : 'Group order link was not found.');
        }
      });

    return () => {
      active = false;
    };
  }, [activeGroupCode, showToast]);

  useEffect(() => {
    const wasOnline = prevOnlineRef.current;
    prevOnlineRef.current = isOnline;
    if (!wasOnline && isOnline) {
      void loadCatalog();
      if (user) {
        void loadUserData();
      }
      showToast('Back online — live menus synced.');
    }
  }, [isOnline, user, loadCatalog, loadUserData, showToast]);

  useEffect(() => {
    const onExpired = () => {
      setCookieSessionActive(false);
      clearOfflineUserCaches();
      setUser(null);
      setPermissions([]);
      setWallet(DEFAULT_WALLET);
      setOrders([]);
      setNotifications([]);
      setSavedLocations([]);
      setMyGroups([]);
      setMealPlanSlots([]);
      setAuthOpen(true);
      showToast('Your session expired. Please sign in again to continue.');
    };
    window.addEventListener('bellis:session-expired', onExpired);
    return () => window.removeEventListener('bellis:session-expired', onExpired);
  }, [showToast]);

  const handleGroupStateUpdated = useCallback((group: GroupOrderDetail) => {
    setActiveGroup((prev) => (prev && prev.shareCode === group.shareCode ? group : !prev ? group : prev));
    setMyGroups((prev) => {
      const exists = prev.some((g) => g.shareCode === group.shareCode);
      if (exists) {
        return prev.map((g) => (g.shareCode === group.shareCode ? group : g));
      }
      return [group, ...prev];
    });
  }, []);

  const { connected: wsConnected, lastEventAt } = useRealtimeEvents({
    authKey: user?.id ?? null,
    activeGroupCode,
    onNotification: useCallback(
      (notif: NotificationItem) => {
        setNotifications((prev) => {
          if (prev.some((n) => n.id === notif.id)) return prev;
          return [notif, ...prev];
        });
        if (notif.link_ref_id) {
          recentOrderBannerRef.current.set(notif.link_ref_id, Date.now());
        }
        const safeTab =
          notif.link_tab && (VALID_TABS as readonly string[]).includes(notif.link_tab)
            ? (notif.link_tab as AppTab)
            : 'notifications';
        pushLiveAlert({
          id: `ntf_live_${notif.id}`,
          notificationId: notif.id,
          kind: 'notification',
          category: notif.category,
          title: notif.title,
          message: notif.message,
          createdAt: notif.created_at,
          linkTab: safeTab,
          urgent:
            notif.category === 'ORDER' ||
            notif.category === 'ERRANDS' ||
            notif.category === 'RIDER',
        });
      },
      [pushLiveAlert]
    ),
    onOrderEvent: useCallback(
      (type, payload) => {
        setRealtimeRefreshTick((t) => t + 1);
        if (user) {
          void loadUserData();
        }
        const orderKey = payload.orderId || payload.orderNumber;
        if (orderKey) {
          const lastShown = recentOrderBannerRef.current.get(orderKey) ?? 0;
          if (Date.now() - lastShown < 3000) {
            return;
          }
          recentOrderBannerRef.current.set(orderKey, Date.now());
        }
        if (type === 'order:created' && payload.orderNumber) {
          pushLiveAlert({
            kind: 'order',
            category: payload.orderType === 'food' ? 'ORDER' : 'ERRANDS',
            title: `New ${payload.orderType === 'food' ? 'Food Order' : 'Errand Dispatch'} · ${payload.orderNumber}`,
            message: `Queued in real time for dispatch. Open Orders to monitor progress.`,
            linkTab: 'orders',
            urgent: true,
          });
        } else if (type === 'order:updated' && payload.orderNumber) {
          const detail = payload.status || payload.paymentStatus || 'Updated';
          pushLiveAlert({
            kind: 'order',
            category: payload.orderType === 'food' ? 'ORDER' : 'ERRANDS',
            title: `Live Order Update · ${payload.orderNumber}`,
            message: `Status changed to ${detail.replace(/_/g, ' ')}.`,
            linkTab: 'orders',
          });
        }
      },
      [user, loadUserData, pushLiveAlert]
    ),
    onCatalogUpdated: useCallback(() => {
      void loadCatalog();
    }, [loadCatalog]),
    onSecurityAlert: useCallback(
      (payload) => {
        setRealtimeRefreshTick((t) => t + 1);
        pushLiveAlert({
          kind: 'security',
          category: 'SECURITY',
          title: 'Admin Security Alert',
          message: `${payload.action ?? 'Flagged activity detected'} · Review audit log immediately.`,
          linkTab: 'admin',
          urgent: true,
        });
      },
      [pushLiveAlert]
    ),
    onGroupUpdated: useCallback(
      (payload) => {
        if (payload.state) {
          handleGroupStateUpdated(payload.state);
        }
        if (payload.actionLabel) {
          pushLiveAlert({
            kind: 'group',
            category: 'GROUP',
            title: 'Group Order Synced',
            message: payload.actionLabel,
            linkTab: 'group',
          });
        }
      },
      [handleGroupStateUpdated, pushLiveAlert]
    ),
    onRiderUpdated: useCallback(() => {
      setRealtimeRefreshTick((t) => t + 1);
      if (user) {
        void loadUserData();
      }
    }, [user, loadUserData]),
    onSyncRequired: useCallback(() => {
      void loadCatalog();
      if (user) {
        void loadUserData();
      }
    }, [user, loadCatalog, loadUserData]),
  });

  const handleAuthenticated = async (payload: {
    user: AuthUser;
    wallet: WalletSummary;
    permissions: string[];
    isNewRegistration?: boolean;
  }) => {
    setUser(payload.user);
    setWallet(payload.wallet);
    setPermissions(payload.permissions);
    setCampusLocation(payload.user.campus_location);
    await loadUserData();
    if (
      payload.isNewRegistration &&
      payload.user.account_type === 'rider' &&
      payload.user.role !== 'super_admin'
    ) {
      setActiveTab('riders');
      showToast('Rider account created! Complete your 8-step application to start delivering.');
      return;
    }
    showToast(`Signed in as ${payload.user.name}`);
  };

  const handleLogout = async () => {
    setCookieSessionActive(false);
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network issues during logout
    }
    clearOfflineUserCaches();
    setAuthToken(null);
    setUser(null);
    setPermissions([]);
    setWallet(DEFAULT_WALLET);
    setOrders([]);
    setNotifications([]);
    setSavedLocations([]);
    setMyGroups([]);
    setMealPlanSlots([]);
    setActiveTab('home');
    showToast('Signed out cleanly.');
  };

  const handleChangeCampus = (zone: string) => {
    setCampusLocation(zone);
    writeUiPref('bellis_campus_zone', zone);
  };

  const handleOpenMeal = (meal: Meal) => {
    setSelectedMeal(meal);
    setRecentMealIds((prev) => {
      const next = [meal.id, ...prev.filter((id) => id !== meal.id)].slice(0, 6);
      writeUiPref('bellis_recent_meals', next);
      return next;
    });
  };

  const handleRecordSearch = (q: string) => {
    setRecentSearches((prev) => {
      const next = [q, ...prev.filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(0, 6);
      writeUiPref('bellis_recent_searches', next);
      return next;
    });
  };

  const handleToggleFavourite = async (mealId: string) => {
    if (user) {
      try {
        const res = await apiRequest<{ favouriteMealIds: string[] }>('/api/favourites/toggle', {
          method: 'POST',
          body: JSON.stringify({ mealId }),
        });
        setFavouriteIds(res.favouriteMealIds);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to update favourites.');
      }
    } else {
      setFavouriteIds((prev) => {
        const next = prev.includes(mealId) ? prev.filter((id) => id !== mealId) : [...prev, mealId];
        writeUiPref('bellis_guest_favs', next);
        return next;
      });
    }
  };

  const addToCart = useCallback(
    (params: { meal: Meal; quantity: number; sizeLabel: string; addonIds: string[] }) => {
      const { meal, quantity, sizeLabel, addonIds } = params;
      const kitchen = kitchens.find((k) => k.id === meal.kitchen_id);
      const basePrice =
        meal.is_student_deal && meal.deal_price && meal.deal_price < meal.base_price
          ? meal.deal_price
          : meal.base_price;
      const sizeDelta = meal.sizes.find((s) => s.label === sizeLabel)?.delta ?? 0;
      const chosenAddons = meal.addons.filter((a) => addonIds.includes(a.id));
      const addonSum = chosenAddons.reduce((s, a) => s + a.price, 0);
      const unitPrice = basePrice + sizeDelta + addonSum;
      const key = `${meal.id}::${sizeLabel}::${[...addonIds].sort().join(',')}`;

      setCart((prev) => {
        const existing = prev.find((i) => i.key === key);
        if (existing) {
          return prev.map((i) =>
            i.key === key ? { ...i, quantity: Math.min(25, i.quantity + quantity) } : i
          );
        }
        return [
          ...prev,
          {
            key,
            meal,
            kitchenName: kitchen?.name ?? 'BellisTrips Partner',
            quantity,
            sizeLabel,
            addonIds,
            addonLabels: chosenAddons.map((a) => a.label),
            unitPrice,
          },
        ];
      });
      showToast(`Added ${quantity}x ${meal.name} to cart`);
    },
    [kitchens, showToast]
  );

  const handleQuickAdd = (meal: Meal) => {
    addToCart({
      meal,
      quantity: 1,
      sizeLabel: meal.sizes[0]?.label ?? 'Regular',
      addonIds: [],
    });
  };

  const handleReorderMeals = (order: OrderRecord) => {
    let added = 0;
    for (const item of order.items) {
      const liveMeal = meals.find((m) => m.id === item.mealId && m.is_available);
      if (liveMeal) {
        addToCart({
          meal: liveMeal,
          quantity: item.quantity,
          sizeLabel: liveMeal.sizes.some((s) => s.label === item.sizeLabel)
            ? item.sizeLabel
            : liveMeal.sizes[0]?.label ?? 'Regular',
          addonIds: [],
        });
        added += 1;
      }
    }
    if (added > 0) {
      setCartOpen(true);
    } else {
      showToast('Items from that past order are currently out of stock.');
    }
  };

  const handleOrderCreated = async (order: OrderRecord) => {
    setOrders((prev) => {
      const next = [order, ...prev];
      saveOfflineOrders(next);
      return next;
    });
    await loadUserData();
    setActiveTab('orders');
    showToast(`Order ${order.order_number} confirmed!`);
  };

  const handleSaveMealPlanSlot = async (input: {
    dayOfWeek: number;
    slotType: 'LUNCH' | 'DINNER';
    meal: Meal;
    quantity: number;
    preferredTime: string;
    deliveryZone: string;
    notes: string;
  }) => {
    if (user && isOnline) {
      const res = await apiRequest<{ slots: MealPlanSlot[] }>('/api/meal-plans/slot', {
        method: 'PUT',
        body: JSON.stringify({
          dayOfWeek: input.dayOfWeek,
          slotType: input.slotType,
          mealId: input.meal.id,
          quantity: input.quantity,
          preferredTime: input.preferredTime,
          deliveryZone: input.deliveryZone,
          notes: input.notes,
        }),
      });
      setMealPlanSlots(res.slots);
      saveOfflineMealPlan(res.slots);
      showToast(`Scheduled ${input.meal.name}`);
      return;
    }

    const kitchen = kitchens.find((k) => k.id === input.meal.kitchen_id);
    const localSlot: MealPlanSlot = {
      id: `local_${input.dayOfWeek}_${input.slotType}`,
      day_of_week: input.dayOfWeek,
      slot_type: input.slotType,
      meal_id: input.meal.id,
      size_label: input.meal.sizes[0]?.label ?? 'Regular',
      quantity: input.quantity,
      preferred_time: input.preferredTime,
      delivery_zone: input.deliveryZone,
      block: '',
      room: '',
      notes: input.notes,
      meal_name: input.meal.name,
      meal_base_price: input.meal.base_price,
      meal_is_student_deal: input.meal.is_student_deal,
      meal_deal_price: input.meal.deal_price,
      meal_image_url: input.meal.image_url,
      meal_category: input.meal.category,
      kitchen_id: input.meal.kitchen_id,
      kitchen_name: kitchen?.name,
    };
    setMealPlanSlots((prev) => {
      const filtered = prev.filter(
        (s) => !(s.day_of_week === input.dayOfWeek && s.slot_type === input.slotType)
      );
      const next = [...filtered, localSlot].sort((a, b) => a.day_of_week - b.day_of_week);
      saveOfflineMealPlan(next);
      return next;
    });
    showToast(
      user
        ? `Saved ${input.meal.name} locally (offline)`
        : `Saved ${input.meal.name} on device — sign in to sync`
    );
  };

  const handleRemoveMealPlanSlot = async (dayOfWeek: number, slotType: 'LUNCH' | 'DINNER') => {
    if (user && isOnline) {
      const res = await apiRequest<{ slots: MealPlanSlot[] }>('/api/meal-plans/slot', {
        method: 'DELETE',
        body: JSON.stringify({ dayOfWeek, slotType }),
      });
      setMealPlanSlots(res.slots);
      saveOfflineMealPlan(res.slots);
      return;
    }
    setMealPlanSlots((prev) => {
      const next = prev.filter((s) => !(s.day_of_week === dayOfWeek && s.slot_type === slotType));
      saveOfflineMealPlan(next);
      return next;
    });
  };

  const handleAddPlannedMealsToCart = (mealsToAdd: Array<{ meal: Meal; quantity: number }>) => {
    if (mealsToAdd.length === 0) return;
    for (const item of mealsToAdd) {
      addToCart({
        meal: item.meal,
        quantity: item.quantity,
        sizeLabel: item.meal.sizes[0]?.label ?? 'Regular',
        addonIds: [],
      });
    }
    setCartOpen(true);
  };

  // Derive frequently ordered meal IDs strictly from real past order history
  const freqCounts = new Map<string, number>();
  for (const ord of orders) {
    for (const item of ord.items) {
      freqCounts.set(item.mealId, (freqCounts.get(item.mealId) ?? 0) + item.quantity);
    }
  }
  const frequentMealIds = Array.from(freqCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const cartCount = cart.reduce((sum, i) => sum + i.quantity, 0);
  const selectedKitchen = kitchens.find((k) => k.id === selectedKitchenId) ?? kitchens[0];

  // Sync unread count to browser tab title and installed PWA home-screen app icon badge
  useEffect(() => {
    const baseTitle = 'BellisTrips — Food. Errands. Campus Life.';
    document.title = unreadCount > 0 ? `(${unreadCount > 9 ? '9+' : unreadCount}) ${baseTitle}` : baseTitle;

    const nav = navigator as Navigator & {
      setAppBadge?: (count?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    if (unreadCount > 0 && typeof nav.setAppBadge === 'function') {
      void nav.setAppBadge(unreadCount).catch(() => {});
    } else if (unreadCount === 0 && typeof nav.clearAppBadge === 'function') {
      void nav.clearAppBadge().catch(() => {});
    }
  }, [unreadCount]);

  // Listen to Service Worker push & notification-click navigation messages
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as
        | { type?: string; url?: string; notificationId?: string }
        | undefined;
      if (!data || typeof data.type !== 'string') return;

      if (data.type === 'BELLIS_PUSH_RECEIVED') {
        if (user) {
          void loadUserData();
        }
        return;
      }

      if (data.type === 'BELLIS_NAVIGATE_TAB' && typeof data.url === 'string') {
        try {
          const parsed = new URL(data.url, window.location.origin);
          const requestedTab = (parsed.searchParams.get('tab') || '').trim().toLowerCase();
          if ((VALID_TABS as readonly string[]).includes(requestedTab)) {
            setActiveTab(requestedTab as AppTab);
          }
        } catch {
          setActiveTab('notifications');
        }
        if (data.notificationId) {
          const ntfId = data.notificationId;
          setNotifications((prev) =>
            prev.map((n) => (n.id === ntfId ? { ...n, is_read: true } : n))
          );
          void apiRequest(`/api/notifications/${ntfId}/read`, { method: 'POST' }).catch(() => {});
        }
      }
    };

    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
  }, [user, loadUserData]);

  return (
    <div className="min-h-screen bg-[#0E0D0C] text-[#F7F5F2] flex flex-col">
      <AppSplashScreen visible={showSplash} />
      <ConfettiBurst triggerKey={confettiKey} />
      <InstalledNotificationsModal user={user} onToast={showToast} />

      <TopHeader
        user={user}
        campusLocation={campusLocation}
        campusZones={campusZones}
        onChangeCampus={handleChangeCampus}
        activeTab={activeTab}
        onNavigate={(tab) => setActiveTab(tab)}
        unreadCount={unreadCount}
        cartCount={cartCount}
        wsConnected={wsConnected}
        isOnline={isOnline}
        onOpenCart={() => setCartOpen(true)}
        onOpenAuth={() => setAuthOpen(true)}
      />

      <LiveNotificationStack
        alerts={liveAlerts}
        onDismiss={dismissLiveAlert}
        onMarkRead={(notificationId) => {
          setNotifications((prev) =>
            prev.map((n) => (n.id === notificationId ? { ...n, is_read: true } : n))
          );
          void apiRequest(`/api/notifications/${notificationId}/read`, { method: 'POST' }).catch(
            () => {}
          );
        }}
        onOpenAlert={(alert) => {
          if (alert.notificationId) {
            setNotifications((prev) =>
              prev.map((n) => (n.id === alert.notificationId ? { ...n, is_read: true } : n))
            );
            void apiRequest(`/api/notifications/${alert.notificationId}/read`, {
              method: 'POST',
            }).catch(() => {});
          }
          dismissLiveAlert(alert.id);
          if (alert.linkTab && (VALID_TABS as readonly string[]).includes(alert.linkTab)) {
            setActiveTab(alert.linkTab);
          }
        }}
      />

      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-20 left-4 z-40 inline-flex items-center gap-2 rounded-xl border border-amber-500/35 bg-[#1B1815]/95 px-3.5 py-2 text-xs font-semibold text-amber-300 shadow-lg backdrop-blur-md lg:bottom-5"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>Offline Mode · Browsing cached menus</span>
        </div>
      )}

      <main className="flex-1">
        <WebPushPermissionBanner
          user={user}
          activeTab={activeTab}
          onNavigate={setActiveTab}
          onToast={showToast}
        />
        {catalogLoading && meals.length === 0 ? (
          <HomeCatalogSkeleton />
        ) : catalogError ? (
          <div className="mx-auto max-w-xl px-4 py-16 text-center">
            <p className="text-sm text-red-300">{catalogError}</p>
            <button
              type="button"
              onClick={loadCatalog}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-[#12100E] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Connection
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'home' && (
              <HomePage
                user={user}
                campusLocation={campusLocation}
                campusZones={campusZones}
                onChangeCampus={handleChangeCampus}
                pricingConfig={pricingConfig}
                meals={meals}
                kitchens={kitchens}
                promotions={promotions}
                favouriteIds={favouriteIds}
                recentMealIds={recentMealIds}
                frequentMealIds={frequentMealIds}
                recentSearches={recentSearches}
                mealPlanSlots={mealPlanSlots}
                orders={orders}
                onRecordSearch={handleRecordSearch}
                onNavigate={setActiveTab}
                onSelectCategoryForFood={(cat) => {
                  setFoodCategory(cat);
                  setActiveTab('food');
                }}
                onOpenMeal={handleOpenMeal}
                onQuickAdd={handleQuickAdd}
                onToggleFavourite={handleToggleFavourite}
                onOpenKitchen={(kitchenId) => {
                  setSelectedKitchenId(kitchenId);
                  setActiveTab('kitchen');
                }}
              />
            )}

            {activeTab === 'food' && (
              <FoodPage
                meals={meals}
                kitchens={kitchens}
                favouriteIds={favouriteIds}
                initialCategory={foodCategory}
                onOpenMeal={handleOpenMeal}
                onQuickAdd={handleQuickAdd}
                onToggleFavourite={handleToggleFavourite}
              />
            )}

            {activeTab === 'kitchen' &&
              (selectedKitchen ? (
                <KitchenDetailPage
                  kitchen={selectedKitchen}
                  meals={meals}
                  reviews={reviews}
                  favouriteIds={favouriteIds}
                  onBack={() => setActiveTab('home')}
                  onOpenMeal={handleOpenMeal}
                  onQuickAdd={handleQuickAdd}
                  onToggleFavourite={handleToggleFavourite}
                />
              ) : (
                <div className="mx-auto max-w-xl px-4 py-16 text-center space-y-4">
                  <p className="text-sm text-stone-300">No partner kitchen is selected yet.</p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('food')}
                    className="rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-extrabold text-[#12100E] cursor-pointer"
                  >
                    Browse All Kitchens &amp; Meals
                  </button>
                </div>
              ))}

            {activeTab === 'errands' && (
              <ErrandsPage
                user={user}
                campusLocation={campusLocation}
                pricingConfig={pricingConfig}
                orders={orders}
                onOrderCreated={handleOrderCreated}
                onNavigateToOrders={() => setActiveTab('orders')}
                onRequireAuth={() => setAuthOpen(true)}
              />
            )}

            {activeTab === 'orders' && (
              <OrdersPage
                user={user}
                orders={orders}
                meals={meals}
                onRefreshOrders={loadUserData}
                onReorderMeals={handleReorderMeals}
                onRequireAuth={() => setAuthOpen(true)}
                onBrowseFood={() => setActiveTab('food')}
              />
            )}

            {activeTab === 'planner' && (
              <MealPlannerPage
                user={user}
                campusLocation={campusLocation}
                meals={meals}
                kitchens={kitchens}
                slots={mealPlanSlots}
                loading={mealPlanLoading}
                isOnline={isOnline}
                onSaveSlot={handleSaveMealPlanSlot}
                onRemoveSlot={handleRemoveMealPlanSlot}
                onAddMealsToCart={handleAddPlannedMealsToCart}
                onRequireAuth={() => setAuthOpen(true)}
              />
            )}

            {activeTab === 'rewards' && (
              <RewardsPage
                user={user}
                wallet={wallet}
                promoCodes={promoCodes}
                onWalletUpdated={setWallet}
                onRequireAuth={() => setAuthOpen(true)}
                onCelebration={triggerConfetti}
                onApplyVoucherCode={(code) => {
                  setIncomingCode(code);
                  setCartOpen(true);
                  showToast(`Voucher ${code} applied to checkout`);
                }}
              />
            )}

            {activeTab === 'payments' && (
              <PaymentsPage
                user={user}
                pricingConfig={pricingConfig}
                orders={orders}
                onNavigate={setActiveTab}
                onRequireAuth={() => setAuthOpen(true)}
              />
            )}

            {activeTab === 'favourites' && (
              <FavouritesPage
                user={user}
                meals={meals}
                kitchens={kitchens}
                favouriteIds={favouriteIds}
                onToggleFavourite={handleToggleFavourite}
                onOpenMeal={handleOpenMeal}
                onQuickAdd={handleQuickAdd}
                onNavigate={setActiveTab}
              />
            )}

            {activeTab === 'help' && (
              <HelpPage
                user={user}
                pricingConfig={pricingConfig}
                onNavigate={setActiveTab}
                onRequireAuth={() => setAuthOpen(true)}
              />
            )}

            {activeTab === 'notifications' && (
              <NotificationsPage
                user={user}
                notifications={notifications}
                wsConnected={wsConnected}
                lastEventAt={lastEventAt}
                onRefresh={loadUserData}
                onLocalTestNotification={(notif) => {
                  pushLiveAlert({
                    id: `ntf_live_${notif.id}`,
                    notificationId: notif.id,
                    kind: 'notification',
                    category: notif.category,
                    title: notif.title,
                    message: notif.message,
                    createdAt: notif.created_at,
                    linkTab: 'notifications',
                    urgent: true,
                  });
                }}
                onNavigate={setActiveTab}
                onRequireAuth={() => setAuthOpen(true)}
              />
            )}

            {activeTab === 'profile' && (
              <ProfilePage
                user={user}
                wallet={wallet}
                promoCodes={promoCodes}
                pricingConfig={pricingConfig}
                campusZones={campusZones}
                favouriteCount={favouriteIds.length}
                savedLocations={savedLocations}
                onProfileUpdated={(u) => {
                  setUser(u);
                  setCampusLocation(u.campus_location);
                }}
                onLocationsUpdated={setSavedLocations}
                onNavigate={setActiveTab}
                onApplyPromoCode={(code) => {
                  setIncomingCode(code);
                  setCartOpen(true);
                  showToast(`Code ${code} ready in checkout`);
                }}
                onCelebration={triggerConfetti}
                onLogout={handleLogout}
                onRequireAuth={() => setAuthOpen(true)}
              />
            )}

            {activeTab === 'group' && (
              <GroupOrderPage
                user={user}
                campusLocation={campusLocation}
                meals={meals}
                kitchens={kitchens}
                personalCart={cart}
                activeGroup={activeGroup}
                myGroups={myGroups}
                loading={groupsLoading}
                guestKey={guestKey}
                guestName={guestName}
                onChangeGuestName={(name) => {
                  setGuestName(name);
                  writeUiPref('bellis_group_guest_name', name);
                }}
                onSelectGroupCode={(code) => setActiveGroupCode(code)}
                onGroupUpdated={handleGroupStateUpdated}
                onGroupOrderPlaced={async (order, group) => {
                  handleGroupStateUpdated(group);
                  await handleOrderCreated(order);
                }}
                onClearPersonalCart={() => setCart([])}
                onRequireAuth={() => setAuthOpen(true)}
                onCelebration={triggerConfetti}
                onToast={showToast}
              />
            )}

            {activeTab === 'riders' && (
              <RiderRecruitmentPage
                user={user}
                campusZones={campusZones}
                refreshTick={realtimeRefreshTick}
                onRequireAuth={() => setAuthOpen(true)}
                onOpenRiderDashboard={() => setActiveTab('rider_dashboard')}
              />
            )}

            {activeTab === 'rider_dashboard' && (
              <RiderDashboardPage
                user={user}
                campusZones={campusZones}
                refreshTick={realtimeRefreshTick}
                onRequireAuth={() => setAuthOpen(true)}
                onOpenRecruitment={() => setActiveTab('riders')}
                onToast={showToast}
              />
            )}

            {activeTab === 'admin' &&
              (user &&
              user.email.trim().toLowerCase() === 'simonkaranjac@gmail.com' &&
              user.role !== 'customer' &&
              user.role !== 'rider' ? (
                <AdminDashboard
                  user={user}
                  permissions={permissions}
                  meals={meals}
                  kitchens={kitchens}
                  wsConnected={wsConnected}
                  realtimeRefreshTick={realtimeRefreshTick}
                  onRefreshCatalog={loadCatalog}
                />
              ) : (
                <div className="mx-auto max-w-xl px-4 py-16 text-center space-y-4">
                  <p className="text-sm text-stone-300">
                    Admin Console access is restricted to the authorized BellisTrips administrator account.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('home')}
                    className="rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-extrabold text-[#12100E] cursor-pointer"
                  >
                    Return to Home
                  </button>
                </div>
              ))}
          </>
        )}
      </main>

      <footer className="hidden lg:block border-t border-white/[0.06] bg-[#0B0A09] py-6">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 text-xs text-stone-400">
          <p>
            <strong className="text-white">BellisTrips</strong> — Food. Errands. Campus Life.
          </p>
          <div className="flex items-center gap-5">
            <span className="inline-flex items-center gap-1.5 text-amber-400 font-mono">
              <Phone className="h-3.5 w-3.5" />
              0748 088 655
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('riders')}
              className="hover:text-white cursor-pointer"
            >
              Become a Rider
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('payments')}
              className="hover:text-white cursor-pointer"
            >
              Payment Channels
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('rewards')}
              className="hover:text-white cursor-pointer"
            >
              Rewards Policy
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('favourites')}
              className="hover:text-white cursor-pointer"
            >
              Favourites
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('help')}
              className="hover:text-white cursor-pointer"
            >
              Help &amp; Support
            </button>
          </div>
        </div>
      </footer>

      <BottomNav
        activeTab={activeTab}
        onNavigate={setActiveTab}
        cartCount={cartCount}
        onOpenCart={() => setCartOpen(true)}
      />

      <MealDetailSheet
        meal={selectedMeal}
        kitchen={kitchens.find((k) => k.id === selectedMeal?.kitchen_id)}
        reviews={reviews}
        user={user}
        isFavourite={selectedMeal ? favouriteIds.includes(selectedMeal.id) : false}
        onClose={() => setSelectedMeal(null)}
        onToggleFavourite={handleToggleFavourite}
        onAddToCart={addToCart}
        onOpenKitchen={(kId) => {
          setSelectedKitchenId(kId);
          setActiveTab('kitchen');
        }}
        onReviewAdded={(rev) => setReviews((prev) => [rev, ...prev])}
        onRequireAuth={() => setAuthOpen(true)}
      />

      <CartCheckoutDrawer
        isOpen={cartOpen}
        items={cart}
        meals={meals}
        kitchens={kitchens}
        promoCodes={promoCodes}
        user={user}
        campusLocation={campusLocation}
        savedLocations={savedLocations}
        pricingConfig={pricingConfig}
        suggestedPromoCode={incomingCode}
        onClose={() => setCartOpen(false)}
        onQuickAdd={handleQuickAdd}
        onUpdateQty={(key, delta) =>
          setCart((prev) =>
            prev
              .map((i) => (i.key === key ? { ...i, quantity: i.quantity + delta } : i))
              .filter((i) => i.quantity > 0)
          )
        }
        onRemoveItem={(key) => setCart((prev) => prev.filter((i) => i.key !== key))}
        onClearCart={() => setCart([])}
        onOrderCreated={handleOrderCreated}
        onRequireAuth={() => setAuthOpen(true)}
        onStartGroupOrder={() => {
          setCartOpen(false);
          setActiveGroupCode(null);
          setActiveTab('group');
        }}
      />

      <AuthModal
        isOpen={authOpen}
        campusZones={campusZones}
        initialReferralCode={incomingCode}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
