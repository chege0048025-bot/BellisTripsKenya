export type UserRole =
  | 'customer'
  | 'rider'
  | 'support_staff'
  | 'kitchen_manager'
  | 'order_manager'
  | 'admin'
  | 'super_admin';

export type OrderType = 'food' | 'errand' | 'shop_pickup';

export type OrderStatus =
  | 'ORDER_RECEIVED'
  | 'AWAITING_CONFIRMATION'
  | 'CONFIRMED'
  | 'PREPARING'
  | 'READY_FOR_PICKUP'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export type PaymentStatus = 'PENDING' | 'PAID' | 'COD_DUE' | 'FAILED' | 'REFUNDED';

export type RewardStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVERSED';

export type RewardType = 'ORDER_EARN' | 'REFERRAL_EARN' | 'REDEEM' | 'REVERSAL';

export type NotificationCategory = 'ORDER' | 'REWARDS' | 'PROMOTIONS' | 'ERRANDS' | 'ACCOUNT' | 'RIDER';

export type AdminPermission =
  | 'view_overview'
  | 'manage_orders'
  | 'manage_kitchens'
  | 'manage_meals'
  | 'approve_rewards'
  | 'reverse_rewards'
  | 'manage_promotions'
  | 'send_announcements'
  | 'manage_support'
  | 'view_audit_logs'
  | 'manage_staff'
  | 'manage_settings'
  | 'manage_riders';

export const PRIMARY_ADMIN_EMAIL = 'simonkaranjac@gmail.com';

export type GroupSplitMode = 'ITEMIZED' | 'EQUAL';

export type GroupOrderStatus = 'OPEN' | 'LOCKED' | 'ORDERED' | 'CANCELLED';

export type RiderApplicationStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'INFO_REQUIRED'
  | 'INTERVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'WITHDRAWN';

export type RiderAccountStatus = 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';

export type RiderDeliveryStatus =
  | 'OFFERED'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'TIMED_OUT'
  | 'ARRIVED_PICKUP'
  | 'PICKED_UP'
  | 'ON_THE_WAY'
  | 'DELIVERED'
  | 'CANCELLED';

export type RiderDocumentType =
  | 'PROFILE_PHOTO'
  | 'NATIONAL_ID'
  | 'DRIVING_LICENCE'
  | 'STUDENT_ID'
  | 'SUPPORTING_DOC';

export type RiderEarningStatus = 'PENDING' | 'APPROVED' | 'PAID' | 'REVERSED';

export type RiderIncidentCategory =
  | 'WARNING'
  | 'COMPLAINT'
  | 'INCIDENT'
  | 'PERFORMANCE_REVIEW'
  | 'SUSPENSION'
  | 'DEACTIVATION'
  | 'REACTIVATION';

export const ORDER_REWARD_POINTS = 5;
export const REFERRAL_REWARD_POINTS = 15;

export const ROLE_PERMISSIONS: Record<UserRole, AdminPermission[]> = {
  customer: [],
  rider: [],
  support_staff: ['view_overview', 'manage_support'],
  kitchen_manager: ['view_overview', 'manage_kitchens', 'manage_meals', 'manage_orders'],
  order_manager: ['view_overview', 'manage_orders', 'manage_support', 'manage_riders'],
  admin: [
    'view_overview',
    'manage_orders',
    'manage_kitchens',
    'manage_meals',
    'approve_rewards',
    'reverse_rewards',
    'manage_promotions',
    'send_announcements',
    'manage_support',
    'view_audit_logs',
    'manage_riders',
  ],
  super_admin: [
    'view_overview',
    'manage_orders',
    'manage_kitchens',
    'manage_meals',
    'approve_rewards',
    'reverse_rewards',
    'manage_promotions',
    'send_announcements',
    'manage_support',
    'view_audit_logs',
    'manage_staff',
    'manage_settings',
    'manage_riders',
  ],
};

// Official Egerton University Hostels (Main Names — Block & Room entered manually by client)
export const EGERTON_HOSTELS = [
  'Hollywood',
  'Buruburu',
  'Mama Ngina',
  'Taifa',
  'Uganda',
  'OldHall',
  'Riverview',
  'Barret',
  'CBD',
  'Maringo',
  'Ruwenzori',
  'Thornton',
  'Tatton',
] as const;

export const INSIDE_CAMPUS_ZONE = 'Inside Campus (Lecture Halls / Gates)';
export const OUTSIDE_CAMPUS_ZONE = 'Outside Campus (Off-Campus)';

export const CAMPUS_ZONES = [
  ...EGERTON_HOSTELS,
  INSIDE_CAMPUS_ZONE,
  'Njokerio',
  'Ahero',
  OUTSIDE_CAMPUS_ZONE,
] as const;

export const ORIGIN_ZONES = [
  'Inside Campus',
  'Njokerio',
  'Ahero',
  'Outside Campus',
] as const;

export type OriginZone = (typeof ORIGIN_ZONES)[number];

// Authoritative Egerton Delivery Pricing Constants (KSh)
export const FEE_INSIDE_CAMPUS = 40;
export const FEE_NJOKERIO_AHERO_STANDARD = 50;
export const FEE_NJOKERIO_AHERO_TATTON = 65;
export const DEFAULT_OFF_CAMPUS_PER_KM_RATE = 40; // Placeholder configurable in Admin Settings until final per-KM table is uploaded

export const ALLOWED_SETTING_KEYS = [
  'support_phone',
  'off_campus_per_km_rate',
  'currency',
  'order_reward_points',
  'referral_reward_points',
  'rider_recruitment_open',
  'rider_review_timeline',
  'rider_base_pay_inside_campus',
  'rider_base_pay_njokerio_ahero',
  'rider_base_pay_tatton',
  'rider_off_campus_share_percent',
  'rider_offer_timeout_seconds',
  'rider_min_age',
  'rider_required_docs_note',
  'rider_eligibility_note',
  'rider_notifications_whatsapp_enabled',
  'rider_notifications_fcm_enabled',
  'rider_notifications_web_push_enabled',
] as const;

export type AccountType = 'client' | 'rider';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  phone: string;
  campus_location: string;
  role: UserRole;
  account_type?: AccountType;
  referral_code: string;
  referred_by_user_id: string | null;
  avatar_color: string;
  created_at: string;
}

export interface MealSizeOption {
  label: string;
  delta: number;
}

export interface MealAddonOption {
  id: string;
  label: string;
  price: number;
}

export interface CartOrderItemInput {
  mealId: string;
  quantity: number;
  sizeLabel?: string;
  addonIds?: string[];
}

export interface WalletSummary {
  availablePoints: number;
  pendingPoints: number;
  lifetimeEarned: number;
  pointsRedeemed: number;
}
