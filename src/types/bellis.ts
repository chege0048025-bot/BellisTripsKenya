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

export const DEFAULT_CAMPUS_ZONES = [
  ...EGERTON_HOSTELS,
  INSIDE_CAMPUS_ZONE,
  'Njokerio',
  'Ahero',
  OUTSIDE_CAMPUS_ZONE,
];

export interface PricingConfig {
  insideCampusFee: number;
  njokerioAheroStandardFee: number;
  tattonFee: number;
  offCampusPerKmRate: number;
}

export type AppTab =
  | 'home'
  | 'food'
  | 'kitchen'
  | 'group'
  | 'planner'
  | 'errands'
  | 'orders'
  | 'rewards'
  | 'payments'
  | 'favourites'
  | 'help'
  | 'riders'
  | 'rider_dashboard'
  | 'notifications'
  | 'profile'
  | 'admin';

export type UserRole =
  | 'customer'
  | 'rider'
  | 'support_staff'
  | 'kitchen_manager'
  | 'order_manager'
  | 'admin'
  | 'super_admin';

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

export interface TopRiderLeaderboardEntry {
  id: string;
  rider_code: string;
  preferred_name: string;
  campus_zone: string;
  transport_mode: string;
  weekly_deliveries: number;
  completed_deliveries: number;
  rating_avg: number;
  rating_count: number;
  punctuality_rate: number;
  is_online?: boolean;
}

export interface WalletSummary {
  availablePoints: number;
  pendingPoints: number;
  lifetimeEarned: number;
  pointsRedeemed: number;
}

export interface Kitchen {
  id: string;
  name: string;
  slug: string;
  campus_area: string;
  location_detail: string;
  cover_image: string;
  opening_hours: string;
  is_open: boolean;
  est_delivery_min: number;
  est_delivery_max: number;
  delivery_fee: number;
  rating: number;
  review_count: number;
  description: string;
  categories: string[];
}

export interface MealSize {
  label: string;
  delta: number;
}

export interface MealAddon {
  id: string;
  label: string;
  price: number;
}

export interface Meal {
  id: string;
  kitchen_id: string;
  name: string;
  category: string;
  description: string;
  base_price: number;
  image_url: string;
  is_available: boolean;
  is_featured: boolean;
  is_popular: boolean;
  is_bestseller: boolean;
  is_student_deal: boolean;
  deal_price: number | null;
  prep_time_label: string;
  rating: number;
  review_count: number;
  sizes: MealSize[];
  addons: MealAddon[];
}

export interface Review {
  id: string;
  meal_id: string | null;
  kitchen_id: string;
  user_id: string;
  user_name: string;
  rating: number;
  comment: string;
  created_at: string;
}

export interface PromoCode {
  code: string;
  discount_type: 'percent' | 'fixed';
  discount_value: number;
  min_order: number;
  is_active: number;
  description: string;
}

export interface PromotionBanner {
  id: string;
  title: string;
  subtitle: string;
  badge_text: string;
  promo_code: string | null;
  cta_label: string;
  image_url: string;
  is_active: number;
}

export interface CartItem {
  key: string;
  meal: Meal;
  kitchenName: string;
  quantity: number;
  sizeLabel: string;
  addonIds: string[];
  addonLabels: string[];
  unitPrice: number;
}

export interface OrderRecord {
  id: string;
  order_number: string;
  user_id: string;
  kitchen_id: string | null;
  order_type: 'food' | 'errand' | 'shop_pickup';
  items: Array<{
    mealId: string;
    mealName: string;
    kitchenName: string;
    imageUrl: string;
    quantity: number;
    sizeLabel: string;
    addonLabels: string[];
    unitPrice: number;
    lineTotal: number;
  }>;
  errand_details: {
    serviceKind: string;
    pickupZone?: string;
    pickupLocation: string;
    deliveryZone?: string;
    distanceKm?: number | null;
    feeRule?: string;
    itemDescription: string;
    estimatedItemCost: number;
    instructions: string;
    scheduledTime: string;
  } | null;
  delivery_location: string;
  contact_phone: string;
  payment_method: string;
  payment_status: string;
  promo_code: string | null;
  subtotal: number;
  delivery_fee: number;
  discount_amount: number;
  total_amount: number;
  status: string;
  status_history: Array<{ status: string; timestamp: string; note?: string }>;
  created_at: string;
  updated_at: string;
  customer_name?: string;
  customer_email?: string;
  delivery_otp_plain?: string | null;
  delivery_assignment_status?: string | null;
  has_rated_rider?: boolean;
  assigned_rider?: {
    id: string;
    rider_code: string;
    preferred_name: string;
    phone: string;
    transport_mode: string;
    rating_avg: number;
    profile_photo_url?: string;
  } | null;
}

export interface RewardTransaction {
  id: string;
  transaction_id: string;
  customer_id: string;
  order_id: string | null;
  order_number?: string | null;
  referred_user_id: string | null;
  points: number;
  transaction_type: 'ORDER_EARN' | 'REFERRAL_EARN' | 'REDEEM' | 'REVERSAL';
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVERSED';
  created_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  reviewer_name?: string | null;
  rejection_reason: string | null;
  notes: string | null;
  customer_name?: string;
  customer_email?: string;
  order_amount?: number;
  order_payment_status?: string;
  order_status?: string;
  customer_tx_count?: number;
}

export interface NotificationItem {
  id: string;
  user_id: string | null;
  category: 'ORDER' | 'REWARDS' | 'PROMOTIONS' | 'ERRANDS' | 'ACCOUNT' | 'RIDER';
  title: string;
  message: string;
  link_tab: string | null;
  link_ref_id: string | null;
  is_read: boolean;
  created_at: string;
}

export interface SavedLocation {
  id: string;
  user_id: string;
  label: string;
  campus_zone: string;
  details: string;
  is_default: number;
}

export interface SupportTicket {
  id: string;
  user_id: string;
  order_number: string | null;
  subject: string;
  message: string;
  status: string;
  created_at: string;
  customer_name?: string;
  customer_email?: string;
}

export interface MealPlanSlot {
  id: string;
  day_of_week: number; // 0 = Mon .. 6 = Sun
  slot_type: 'LUNCH' | 'DINNER';
  meal_id: string;
  size_label: string;
  quantity: number;
  preferred_time: string;
  delivery_zone: string;
  block: string;
  room: string;
  notes: string;
  meal_name?: string;
  meal_base_price?: number;
  meal_is_student_deal?: number | boolean;
  meal_deal_price?: number | null;
  meal_image_url?: string;
  meal_category?: string;
  kitchen_id?: string;
  kitchen_name?: string;
}

export interface RedeemTier {
  id: string;
  points: number;
  kshValue: number;
  minOrder: number;
  label: string;
}

export interface RedeemedVoucher {
  code: string;
  discount_value: number;
  min_order: number;
  is_active: number;
  notes: string;
  created_at: string;
}

export type GroupSplitMode = 'ITEMIZED' | 'EQUAL';

export type GroupOrderStatus = 'OPEN' | 'LOCKED' | 'ORDERED' | 'CANCELLED';

export interface GroupOrderParticipantSummary {
  participantKey: string;
  participantName: string;
  participantColor: string;
  isHost: boolean;
  itemCount: number;
  itemsSubtotal: number;
  deliveryShare: number;
  amountDue: number;
  hasPaidSplit: boolean;
}

export interface GroupOrderItem {
  id: string;
  participantKey: string;
  participantName: string;
  participantColor: string;
  mealId: string;
  mealName: string;
  kitchenId: string;
  kitchenName: string;
  imageUrl: string;
  sizeLabel: string;
  addonIds: string[];
  addonLabels: string[];
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  hasPaidSplit: boolean;
}

export interface GroupOrderDetail {
  id: string;
  shareCode: string;
  title: string;
  hostUserId: string;
  hostName: string;
  deliveryZone: string;
  block: string;
  room: string;
  splitMode: GroupSplitMode;
  status: GroupOrderStatus;
  placedOrderId: string | null;
  placedOrderNumber: string | null;
  createdAt: string;
  updatedAt: string;
  items: GroupOrderItem[];
  participants: GroupOrderParticipantSummary[];
  subtotal: number;
  deliveryFee: number;
  deliveryRuleLabel: string;
  kitchenCount: number;
  grandTotal: number;
  paidCount: number;
  settledTotal: number;
  remainingTotal: number;
}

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
export type RiderAvailabilityMode = 'OFFLINE' | 'AVAILABLE' | 'ON_DELIVERY';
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

export interface RiderSettings {
  recruitmentOpen: boolean;
  reviewTimeline: string;
  basePayInsideCampus: number;
  basePayNjokerioAhero: number;
  basePayTatton: number;
  offCampusSharePercent: number;
  offerTimeoutSeconds: number;
  minAge: number;
  requiredDocsNote: string;
  eligibilityNote: string;
  whatsappEnabled: boolean;
  fcmEnabled: boolean;
  webPushEnabled?: boolean;
}

export interface RiderAvailabilitySlot {
  day_of_week: string;
  morning: boolean;
  afternoon: boolean;
  evening: boolean;
  flexible: boolean;
}

export interface RiderDocumentItem {
  id: string;
  doc_type: RiderDocumentType;
  file_name: string;
  mime_type: string;
  file_size: number;
  verification_status: string;
  expires_at: string | null;
  uploaded_at: string;
  downloadUrl: string;
}

export interface RiderApplication {
  id: string;
  reference_code: string;
  user_id: string;
  status: RiderApplicationStatus;
  application_step: number;
  full_legal_name: string;
  preferred_name: string;
  date_of_birth: string;
  is_under_18: boolean;
  phone: string;
  whatsapp_number: string;
  email: string;
  gender: string;
  profile_photo_url: string;
  nationality: string;
  id_document_type: string;
  id_number_masked: string;
  has_id_number: boolean;
  student_status: string;
  institution_name: string;
  campus_branch: string;
  course_programme: string;
  year_of_study: string;
  expected_grad_year: string;
  employment_status: string;
  current_availability_summary: string;
  county: string;
  town_locality: string;
  preferred_zone: string;
  nearest_landmark: string;
  operating_areas: string[];
  map_pin_lat: number | null;
  map_pin_lng: number | null;
  map_pin_label: string;
  transport_modes: string[];
  owns_transport: boolean;
  has_transport_access: boolean;
  has_driving_licence: boolean;
  previous_experience: string;
  prior_platforms: string;
  languages: string[];
  hours_per_day: number;
  unavailable_days: string[];
  weekend_available: boolean;
  holiday_available: boolean;
  flexible_acknowledged: boolean;
  q_why_bellistrips?: string;
  q_balance_schedule?: string;
  q_customer_unavailable?: string;
  q_delayed_order?: string;
  q_missing_item?: string;
  q_unhappy_customer?: string;
  q_good_service?: string;
  optional_intro?: string;
  decl_accurate: boolean;
  decl_policies: boolean;
  decl_conduct: boolean;
  decl_app_comms: boolean;
  decl_privacy: boolean;
  decl_verification: boolean;
  decl_marketing_opt_in: boolean;
  reviewer_id: string | null;
  review_notes: string;
  requested_info_details: string;
  interview_instructions: string;
  interview_scheduled_at: string | null;
  rejection_category: string;
  rejection_reason: string;
  applicant_resubmission_note: string;
  history: Array<{ status: string; timestamp: string; note?: string; actor?: string }>;
  availability: RiderAvailabilitySlot[];
  documents: RiderDocumentItem[];
  submitted_at: string | null;
  decision_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RiderProfile {
  id: string;
  rider_code: string;
  user_id: string;
  application_id: string;
  preferred_name: string;
  full_name: string;
  phone: string;
  whatsapp_number: string;
  profile_photo_url: string;
  campus_zone: string;
  transport_mode: string;
  account_status: RiderAccountStatus;
  verification_status: string;
  is_online: boolean;
  availability_mode: RiderAvailabilityMode;
  rating_avg: number;
  rating_count: number;
  completed_deliveries: number;
  accepted_assignments: number;
  declined_assignments: number;
  on_time_deliveries: number;
  total_timed_deliveries: number;
  warnings_count: number;
  suspension_reason: string;
  suspended_until: string | null;
  approved_at: string;
  completion_rate?: number;
  punctuality_rate?: number;
  acceptance_rate?: number;
  pending_ksh?: number;
  approved_ksh?: number;
  paid_ksh?: number;
  lifetime_ksh?: number;
  active_deliveries_count?: number;
}

export interface RiderDelivery {
  id: string;
  order_id: string;
  order_number: string;
  rider_id?: string;
  rider_name?: string;
  rider_code?: string;
  assignment_status: RiderDeliveryStatus;
  pickup_location: string;
  delivery_destination: string;
  distance_km: number | null;
  customer_delivery_fee: number;
  rider_earning_amount: number;
  offer_expires_at: string;
  offered_at: string;
  responded_at: string | null;
  decline_reason: string;
  arrived_pickup_at: string | null;
  picked_up_at: string | null;
  on_the_way_at: string | null;
  delivered_at: string | null;
  proof_note: string;
  timeline: Array<{ status: string; timestamp: string; note?: string }>;
  order_type?: string;
  items?: Array<{ mealName: string; quantity: number; sizeLabel: string; kitchenName: string }>;
  errand_details?: Record<string, unknown> | null;
  customer_name?: string;
  customer_phone?: string;
  payment_method?: string;
  payment_status?: string;
}

export interface RiderEarningTransaction {
  id: string;
  reference_code: string;
  rider_id: string;
  rider_name?: string;
  rider_code?: string;
  delivery_id: string | null;
  order_id: string | null;
  order_number?: string | null;
  transaction_type: 'DELIVERY_EARN' | 'BONUS' | 'ADJUSTMENT' | 'PAYOUT';
  amount_ksh: number;
  status: 'PENDING' | 'APPROVED' | 'PAID' | 'REVERSED';
  payment_method: string | null;
  payment_reference: string | null;
  notes: string;
  created_at: string;
  approved_at: string | null;
  paid_at: string | null;
}

export interface RiderIncident {
  id: string;
  rider_id: string;
  rider_name?: string;
  rider_code?: string;
  delivery_id: string | null;
  category: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  title: string;
  description: string;
  documented_reason: string;
  status: 'OPEN' | 'APPEALED' | 'RESOLVED' | 'DISMISSED';
  rider_appeal_text: string;
  appealed_at: string | null;
  resolution_notes: string;
  resolved_at: string | null;
  created_at: string;
}

export interface RiderDashboardData {
  profile: RiderProfile;
  settings: RiderSettings;
  deliveries: RiderDelivery[];
  earnings: {
    pendingKsh: number;
    approvedKsh: number;
    paidKsh: number;
    lifetimeKsh: number;
    todayKsh: number;
    weeklyKsh: number;
    monthlyKsh: number;
    todayDeliveries: number;
    transactions: RiderEarningTransaction[];
  };
  reviews: Array<{
    id: string;
    order_id: string;
    customer_name: string;
    rating: number;
    punctuality_rating: number;
    comment: string;
    created_at: string;
  }>;
  incidents: RiderIncident[];
  notifications: Array<{
    id: string;
    category: string;
    title: string;
    message: string;
    is_read: number | boolean;
    created_at: string;
  }>;
  availability: RiderAvailabilitySlot[];
}

