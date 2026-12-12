import type { MealAddonOption, MealSizeOption } from './types.ts';

export interface SeedKitchen {
  id: string;
  name: string;
  slug: string;
  campus_area: 'Njokerio' | 'Ahero';
  location_detail: string;
  cover_image: string;
  opening_hours: string;
  is_open: number;
  est_delivery_min: number;
  est_delivery_max: number;
  delivery_fee: number;
  rating: number;
  review_count: number;
  description: string;
  categories: string[];
}

export interface SeedMeal {
  id: string;
  kitchen_id: string;
  name: string;
  category:
    | 'Rice'
    | 'Ugali'
    | 'Chapati'
    | 'Fast Food'
    | 'Githeri & Mukimo'
    | 'Meat & Stews'
    | 'Breakfast & Snacks'
    | 'Drinks';
  description: string;
  base_price: number;
  image_url: string;
  is_available?: number;
  is_featured?: number;
  is_popular?: number;
  is_bestseller?: number;
  prep_time_label: string;
  rating: number;
  review_count: number;
  sizes: MealSizeOption[];
  addons: MealAddonOption[];
}

const SINGLE_SIZE: MealSizeOption[] = [{ label: 'Regular', delta: 0 }];

const ADDON_SIDE_STAPLE: MealAddonOption[] = [
  { id: 'ext_chapo', label: 'Extra Chapati', price: 20 },
  { id: 'ext_kachumbari', label: 'Fresh Kachumbari', price: 20 },
];

const ADDON_FAST_FOOD: MealAddonOption[] = [
  { id: 'ext_chilli', label: 'Sweet Chilli Sauce', price: 20 },
  { id: 'ext_cheese', label: 'Extra Cheddar Slice', price: 40 },
];

const ADDON_NONE: MealAddonOption[] = [];

function m(
  kitchen_id: string,
  slug: string,
  name: string,
  category: SeedMeal['category'],
  base_price: number,
  description: string,
  image_url: string,
  opts?: {
    popular?: boolean;
    featured?: boolean;
    bestseller?: boolean;
    prep?: string;
    sizes?: MealSizeOption[];
    addons?: MealAddonOption[];
    rating?: number;
  }
): SeedMeal {
  const defaultAddons =
    category === 'Fast Food'
      ? ADDON_FAST_FOOD
      : category === 'Drinks' || category === 'Breakfast & Snacks'
        ? ADDON_NONE
        : ADDON_SIDE_STAPLE;

  return {
    id: `${kitchen_id}_${slug}`,
    kitchen_id,
    name,
    category,
    description,
    base_price,
    image_url,
    is_available: 1,
    is_featured: opts?.featured ? 1 : 0,
    is_popular: opts?.popular ? 1 : 0,
    is_bestseller: opts?.bestseller ? 1 : 0,
    prep_time_label: opts?.prep ?? (category === 'Drinks' ? '5-10 min' : '15-25 min'),
    rating: opts?.rating ?? 4.7,
    review_count: opts?.popular ? 42 : 16,
    sizes: opts?.sizes ?? SINGLE_SIZE,
    addons: opts?.addons ?? defaultAddons,
  };
}

export const EGERTON_KITCHENS: SeedKitchen[] = [
  {
    id: 'k_spot',
    name: 'The Spot Kitchen',
    slug: 'the-spot-kitchen',
    campus_area: 'Njokerio',
    location_detail: 'Njokerio Centre · Main Strip (Delivers to all Egerton Hostels)',
    cover_image: '/images/food/hero_egerton_feast.jpg',
    opening_hours: '7:30 AM – 10:30 PM',
    is_open: 1,
    est_delivery_min: 18,
    est_delivery_max: 28,
    delivery_fee: 50,
    rating: 4.9,
    review_count: 148,
    description:
      'Complete campus dining house in Njokerio serving Rice & Ugali platters, Crispy Chicken Megaboxes, Burgers, Zege, Smocha, and chilled drinks.',
    categories: ['Rice', 'Ugali', 'Chapati', 'Fast Food', 'Meat & Stews', 'Drinks'],
  },
  {
    id: 'k_campus_bite',
    name: 'Campus Bite Central',
    slug: 'campus-bite-central',
    campus_area: 'Njokerio',
    location_detail: 'Njokerio CBD · @CampusBiteCentral',
    cover_image: '/images/food/kenyan_beef_stew_platter.jpg',
    opening_hours: '7:00 AM – 10:00 PM',
    is_open: 1,
    est_delivery_min: 15,
    est_delivery_max: 25,
    delivery_fee: 50,
    rating: 4.8,
    review_count: 112,
    description:
      'Popular Njokerio CBD student kitchen known for generous Nyama Rice, Ugali Nyama, crispy fries, samosas, and steaming Kenyan chai.',
    categories: ['Rice', 'Ugali', 'Fast Food', 'Chapati', 'Meat & Stews', 'Breakfast & Snacks'],
  },
  {
    id: 'k_kingangi',
    name: "King'ang'i Hotel",
    slug: 'kingangi-hotel',
    campus_area: 'Njokerio',
    location_detail: 'Njokerio Gate Road · Fast Student Dispatch',
    cover_image: '/images/food/crispy_chicken.jpg',
    opening_hours: '6:30 AM – 10:00 PM',
    is_open: 1,
    est_delivery_min: 16,
    est_delivery_max: 26,
    delivery_fee: 50,
    rating: 4.8,
    review_count: 134,
    description:
      'Beloved Njokerio eatery offering Regular & Large chicken platters, Mukimo Special, Githeri Special, Rolex, Fish, and traditional stews.',
    categories: ['Rice', 'Ugali', 'Githeri & Mukimo', 'Chapati', 'Meat & Stews', 'Breakfast & Snacks', 'Drinks'],
  },
  {
    id: 'k_furaha',
    name: 'Furaha Hotel',
    slug: 'furaha-hotel',
    campus_area: 'Njokerio',
    location_detail: 'Njokerio Market Lane',
    cover_image: '/images/food/githeri_mukimo.jpg',
    opening_hours: '6:30 AM – 9:30 PM',
    is_open: 1,
    est_delivery_min: 18,
    est_delivery_max: 28,
    delivery_fee: 50,
    rating: 4.7,
    review_count: 96,
    description:
      'Homestyle Njokerio kitchen featuring Chafua, Fulu, Ugali Managu, Githeri, Karanga 3 Chapo, Mala with or without sugar, and hearty ugali dishes.',
    categories: ['Ugali', 'Rice', 'Chapati', 'Githeri & Mukimo', 'Meat & Stews', 'Breakfast & Snacks', 'Drinks'],
  },
  {
    id: 'k_butchery',
    name: 'Njokerio Butchery & Tea Room',
    slug: 'njokerio-butchery-tea-room',
    campus_area: 'Njokerio',
    location_detail: 'Njokerio Stage · Fresh Nyama & Tea',
    cover_image: '/images/food/ugali_matumbo.jpg',
    opening_hours: '6:30 AM – 9:30 PM',
    is_open: 1,
    est_delivery_min: 15,
    est_delivery_max: 25,
    delivery_fee: 50,
    rating: 4.7,
    review_count: 84,
    description:
      'Fresh daily beef cuts prepared to order with Rice Nyama, Ugali Nyama, Matumbo, Omena, Ndengu, hot Chai Special, and Uji.',
    categories: ['Ugali', 'Rice', 'Meat & Stews', 'Breakfast & Snacks', 'Drinks'],
  },
  {
    id: 'k_ibsa',
    name: 'Ibsa Hotel',
    slug: 'ibsa-hotel',
    campus_area: 'Njokerio',
    location_detail: 'Njokerio Main Street · Chafua Special',
    cover_image: '/images/food/chips_zege_smocha.jpg',
    opening_hours: '7:00 AM – 10:00 PM',
    is_open: 1,
    est_delivery_min: 15,
    est_delivery_max: 25,
    delivery_fee: 50,
    rating: 4.7,
    review_count: 78,
    description:
      'Student-friendly Njokerio spot famous for Chafua Special, Rice Nyama, Ugali Managu, crispy samosas, boiled eggs with kachumbari, and tea.',
    categories: ['Ugali', 'Rice', 'Chapati', 'Meat & Stews', 'Breakfast & Snacks', 'Fast Food'],
  },
  {
    id: 'k_unibites',
    name: 'Unibites Hotel',
    slug: 'unibites-hotel',
    campus_area: 'Njokerio',
    location_detail: 'Njokerio Hostel Corridor',
    cover_image: '/images/food/kenyan_chapati_beans_rice.jpg',
    opening_hours: '7:00 AM – 10:00 PM',
    is_open: 1,
    est_delivery_min: 15,
    est_delivery_max: 24,
    delivery_fee: 50,
    rating: 4.6,
    review_count: 69,
    description:
      'Affordable everyday student dining near Egerton gate serving KSh 10 chapo & ndazi, Rice Karanga, Ugali Mix, Omena, Managu, and cold sodas.',
    categories: ['Rice', 'Ugali', 'Chapati', 'Breakfast & Snacks', 'Meat & Stews', 'Drinks'],
  },
  {
    id: 'k_horizon',
    name: 'Horizon Hotel',
    slug: 'horizon-hotel',
    campus_area: 'Njokerio',
    location_detail: 'Njokerio Annex · Quick Student Bites',
    cover_image: '/images/food/kenyan_breakfast_tea_eggs.jpg',
    opening_hours: '6:30 AM – 10:00 PM',
    is_open: 1,
    est_delivery_min: 16,
    est_delivery_max: 26,
    delivery_fee: 50,
    rating: 4.7,
    review_count: 74,
    description:
      'Clean all-day diner serving scrambled & fried eggs, KSh 10 chapati, Pilau, Chips, Rice + Omena, Ugali + Nyama, fresh milk, and tea.',
    categories: ['Rice', 'Ugali', 'Fast Food', 'Breakfast & Snacks', 'Meat & Stews', 'Drinks'],
  },
  {
    id: 'k_sunsprin',
    name: 'Sunsprin GS Hotel',
    slug: 'sunsprin-gs-hotel',
    campus_area: 'Ahero',
    location_detail: 'Ahero Gate Commercial Strip',
    cover_image: '/images/food/ugali_managu_mayai.jpg',
    opening_hours: '6:30 AM – 9:30 PM',
    is_open: 1,
    est_delivery_min: 16,
    est_delivery_max: 26,
    delivery_fee: 50,
    rating: 4.7,
    review_count: 63,
    description:
      'Trusted Ahero student restaurant offering hearty KSh 40 Githeri, Ugali Matumbo Special, 2 Chapo Ndengu, and steaming Chai Special.',
    categories: ['Ugali', 'Rice', 'Chapati', 'Githeri & Mukimo', 'Breakfast & Snacks'],
  },
  {
    id: 'k_cal',
    name: 'Cal Hotel',
    slug: 'cal-hotel',
    campus_area: 'Ahero',
    location_detail: 'Ahero Centre · Campus Link',
    cover_image: '/images/food/ugali_omena.jpg',
    opening_hours: '7:00 AM – 9:30 PM',
    is_open: 1,
    est_delivery_min: 16,
    est_delivery_max: 25,
    delivery_fee: 50,
    rating: 4.6,
    review_count: 58,
    description:
      'Straightforward Ahero kitchen focused on classic Kenyan plates: Ugali Nyama, Ugali Managu, Rice Matumbo, Ugali Omena, Chapo, and Chai.',
    categories: ['Ugali', 'Rice', 'Chapati', 'Breakfast & Snacks'],
  },
  {
    id: 'k_bizzy',
    name: 'Hotel Bizzy',
    slug: 'hotel-bizzy',
    campus_area: 'Ahero',
    location_detail: 'Ahero Trading Centre',
    cover_image: '/images/food/golden_fries_platter.jpg',
    opening_hours: '6:30 AM – 10:00 PM',
    is_open: 1,
    est_delivery_min: 17,
    est_delivery_max: 27,
    delivery_fee: 50,
    rating: 4.8,
    review_count: 91,
    description:
      'Fast Ahero hotspot famous for Bamba Chapo 2, Bamba Ugali, Chips + Soda combos, Pilau, Fried Eggs + Ugali, and hot brewed coffee.',
    categories: ['Chapati', 'Ugali', 'Rice', 'Fast Food', 'Breakfast & Snacks', 'Drinks'],
  },
  {
    id: 'k_hilton',
    name: 'Hilton Cafe',
    slug: 'hilton-cafe',
    campus_area: 'Ahero',
    location_detail: 'Ahero Junction · Late-Evening Service',
    cover_image: '/images/food/beef_pilau.jpg',
    opening_hours: '6:30 AM – 10:30 PM',
    is_open: 1,
    est_delivery_min: 16,
    est_delivery_max: 26,
    delivery_fee: 50,
    rating: 4.7,
    review_count: 82,
    description:
      'Full breakfast-to-dinner Ahero cafe serving scrambled eggs, Ndazi, Rice + Nyama, Ugali + Matumbo, Pilau, Chips, and fresh milk.',
    categories: ['Rice', 'Ugali', 'Fast Food', 'Breakfast & Snacks', 'Meat & Stews', 'Drinks'],
  },
];

export const EGERTON_MEALS: SeedMeal[] = [
  // ==================== 1. THE SPOT KITCHEN (47 items) ====================
  m('k_spot', 'rice_beef', 'Rice Beef', 'Rice', 120, 'Fluffy steamed white rice served with tender slow-braised Kenyan beef stew in rich tomato gravy.', '/images/food/kenyan_beef_stew_platter.jpg', { popular: true, bestseller: true }),
  m('k_spot', 'rice_chicken', 'Rice Chicken', 'Rice', 150, 'Steamed long-grain rice paired with spiced golden chicken stew simmered with onions and bell peppers.', '/images/food/crispy_chicken.jpg', { popular: true }),
  m('k_spot', 'rice_beans', 'Rice Beans', 'Rice', 70, 'Wholesome Kenyan white rice topped with creamy spiced red kidney beans.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_spot', 'rice_ndengu', 'Rice Ndengu', 'Rice', 70, 'Steamed rice accompanied by fragrant coconut-kissed green grams (ndengu) stew.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_spot', 'rice_minji', 'Rice Minji', 'Rice', 80, 'Steamed white rice with sautéed green peas (minji) simmered in a savory tomato-coriander sauce.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_spot', 'rice_kamande', 'Rice Kamande', 'Rice', 80, 'Fluffy rice served with slow-cooked brown lentils (kamande) seasoned with garlic and cumin.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_spot', 'rice_karanga', 'Rice Karanga', 'Rice', 80, 'White rice served with traditional Kenyan pan-fried beef karanga sautéed with onions, tomatoes, and herbs.', '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_spot', 'pilau', 'Pilau', 'Rice', 100, 'Fragrant coastal-style spiced beef pilau cooked with whole cumin, cardamom, cloves, and caramelized onions.', '/images/food/beef_pilau.jpg', { popular: true, featured: true, bestseller: true }),

  m('k_spot', 'ugali_plain', 'Ugali Plain', 'Ugali', 30, 'Freshly cooked piping hot Kenyan white maize-meal ugali.', '/images/food/ugali_sukuma.jpg', { prep: '10-15 min' }),
  m('k_spot', 'ugali_sukuma', 'Ugali Sukuma Wiki', 'Ugali', 50, 'Classic steaming ugali served with sautéed collard greens (sukuma wiki) and sweet red onions.', '/images/food/ugali_sukuma.jpg'),
  m('k_spot', 'ugali_mix', 'Ugali Mix', 'Ugali', 60, 'Firm white ugali served with a generous mix of sautéed sukuma wiki and savory stew broth.', '/images/food/ugali_sukuma.jpg'),
  m('k_spot', 'ugali_managu', 'Ugali Managu', 'Ugali', 70, 'Steaming ugali paired with traditional sautéed African nightshade greens (managu) cooked in onion-cream relish.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_spot', 'ugali_omena', 'Ugali Omena', 'Ugali', 80, 'Hot white ugali served with crispy Lake Victoria fried silverfish (omena) tossed in caramelized tomato-onion relish.', '/images/food/ugali_omena.jpg', { popular: true }),
  m('k_spot', 'ugali_matumbo', 'Ugali Matumbo', 'Ugali', 100, 'Steaming ugali accompanied by tender slow-braised spiced beef tripe (matumbo) in thick gravy.', '/images/food/ugali_matumbo.jpg'),
  m('k_spot', 'ugali_mayai', 'Ugali Mayai', 'Ugali', 90, 'White ugali served with freshly pan-fried eggs and crisp tomato-onion kachumbari.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_spot', 'ugali_bamba', 'Ugali Bamba', 'Ugali', 100, 'Hearty campus favourite: hot ugali paired with Chef Spot Bamba beef & greens combo.', '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_spot', 'ugali_kuku', 'Ugali Kuku', 'Ugali', 120, 'Fresh ugali served with savory Kenyan chicken stew sautéed with peppers and coriander.', '/images/food/crispy_chicken.jpg'),
  m('k_spot', 'ugali_fish', 'Ugali Fish', 'Ugali', 150, 'Steaming white ugali served with golden deep-fried tilapia fish, greens, and kachumbari.', '/images/food/ugali_fish.jpg', { featured: true }),
  m('k_spot', 'ugali_beef_quarter', 'Ugali Beef 1/4', 'Ugali', 200, 'Generous quarter-kilo Kenyan beef cut seared and stewed with fresh herbs, served with hot ugali.', '/images/food/kenyan_beef_stew_platter.jpg', { popular: true }),

  m('k_spot', 'chapo2_beans', 'Chapo (2) + Beans', 'Chapati', 70, 'Two soft, flaky golden-brown chapatis served with rich spiced kidney beans stew.', '/images/food/chapati_stew.jpg'),
  m('k_spot', 'chapo2_ndengu', 'Chapo (2) + Ndengu', 'Chapati', 70, 'Two layered pan-grilled chapatis paired with thick coconut-spiced green grams (ndengu).', '/images/food/chapati_stew.jpg'),
  m('k_spot', 'chapo2_minji', 'Chapo (2) + Minji', 'Chapati', 80, 'Two warm flaky chapatis served with tender sautéed green peas (minji) stew.', '/images/food/chapati_stew.jpg'),
  m('k_spot', 'chapo2_kamande', 'Chapo (2) + Kamande', 'Chapati', 80, 'Two soft Kenyan chapatis served with protein-rich braised brown lentils (kamande).', '/images/food/chapati_stew.jpg'),
  m('k_spot', 'chapo1_matumbo', 'Chapo (1) + Matumbo', 'Chapati', 90, 'One freshly rolled chapati served with deeply seasoned braised matumbo stew.', '/images/food/ugali_matumbo.jpg'),
  m('k_spot', 'chapo1_beef', 'Chapo (1) + Beef', 'Chapati', 100, 'One soft layered chapati served alongside tender Kenyan beef stew.', '/images/food/kenyan_beef_stew_platter.jpg'),

  m('k_spot', 'chips', 'Chips', 'Fast Food', 100, 'Golden crispy thick-cut potato fries lightly dusted with sea salt and tomato sauce.', '/images/food/golden_fries_platter.jpg'),
  m('k_spot', 'chips_zege', 'Chips Zege', 'Fast Food', 150, 'Iconic Kenyan chips mayai: golden fries folded into a fluffy seasoned egg omelette with kachumbari.', '/images/food/chips_zege_smocha.jpg', { popular: true, bestseller: true }),
  m('k_spot', 'chips_masala', 'Chips Masala', 'Fast Food', 200, 'Crispy fries wok-tossed in tangy spiced masala tomato glaze, garlic, and fresh dhania.', '/images/food/golden_fries_platter.jpg', { popular: true }),
  m('k_spot', 'spicy_chips', 'Spicy Chips', 'Fast Food', 150, 'Crisp potato fries tossed in fiery peri-peri & paprika dry rub.', '/images/food/golden_fries_platter.jpg'),
  m('k_spot', 'chips_kuku', 'Chips Kuku', 'Fast Food', 200, 'Crispy fried chicken pieces paired with seasoned French fries and dipping sauce.', '/images/food/crispy_chicken.jpg', { featured: true }),
  m('k_spot', 'kebab', 'Kebab', 'Fast Food', 80, 'Hand-spiced minced beef skewer coated and golden-fried to crisp perfection.', '/images/food/chips_zege_smocha.jpg'),
  m('k_spot', 'smocha', 'Smocha', 'Fast Food', 60, 'Campus street classic: warm flaky chapati rolled around a juicy smokie, kachumbari, and sauce.', '/images/food/chips_zege_smocha.jpg', { popular: true }),
  m('k_spot', 'smokie', 'Smokie', 'Fast Food', 40, 'Savory grilled Kenyan beef smokie served hot with fresh tomato-onion kachumbari.', '/images/food/chips_zege_smocha.jpg'),
  m('k_spot', 'sausage', 'Sausage', 'Fast Food', 50, 'Golden pan-fried beef sausage served hot with tangy chili-tomato dip.', '/images/food/chips_zege_smocha.jpg'),

  m('k_spot', 'chicken_burger_soda', 'Chicken Burger + Soda Combo', 'Fast Food', 350, 'Crispy spiced chicken fillet burger with cheddar and lettuce paired with a chilled soda.', '/images/food/gourmet_burger.jpg', { popular: true }),
  m('k_spot', 'beef_burger_soda', 'Beef Burger + Soda Combo', 'Fast Food', 350, 'Flame-seared Kenyan beef patty burger with melted cheese, pickles, and a cold soda.', '/images/food/gourmet_burger.jpg', { popular: true }),
  m('k_spot', 'crispy_2pc_soda', 'Crispy 2pc Chicken + Soda Combo', 'Fast Food', 350, 'Two crunchy golden-fried chicken pieces served with a chilled 300ml soda.', '/images/food/crispy_chicken.jpg'),
  m('k_spot', 'crispy_3pc_soda', 'Crispy 3pc Chicken + Soda Combo', 'Fast Food', 500, 'Three crispy marinated chicken pieces paired with a cold soda.', '/images/food/crispy_chicken.jpg'),
  m('k_spot', 'double_beef_soda', 'Double Beef Burger + Soda Combo', 'Fast Food', 450, 'Double seared beef patties stacked with cheese, caramelized onions, and a cold soda.', '/images/food/gourmet_burger.jpg', { featured: true }),
  m('k_spot', 'chicken_wrap_soda', 'Chicken Wrap + Soda Combo', 'Fast Food', 400, 'Tender spiced chicken strips, crisp greens, and garlic mayo wrapped in warm flatbread + soda.', '/images/food/uji_mala_rolex.jpg'),
  m('k_spot', 'wings_soda_megabox', 'Chicken Wings + Soda Megabox', 'Fast Food', 600, 'Generous party box of crispy glazed chicken wings served with a cold soda.', '/images/food/crispy_chicken.jpg'),
  m('k_spot', 'big_burger', 'Big Burger', 'Fast Food', 500, 'Jumbo gourmet burger stacked with double cheese, rich patty, crisp greens, and signature sauce.', '/images/food/gourmet_burger.jpg'),
  m('k_spot', 'small_burger', 'Small Burger', 'Fast Food', 200, 'Juicy classic single-patty student burger on a toasted sesame brioche bun.', '/images/food/gourmet_burger.jpg'),
  m('k_spot', '2pc_chicken', '2pc Crispy Chicken', 'Fast Food', 200, 'Two golden buttermilk-crunch fried chicken pieces seasoned with Spot spices.', '/images/food/crispy_chicken.jpg'),
  m('k_spot', '3pc_chicken', '3pc Crispy Chicken', 'Fast Food', 300, 'Three crunchy fried chicken cuts served hot from the fryer.', '/images/food/crispy_chicken.jpg'),
  m('k_spot', '5pc_chicken', '5pc Crispy Chicken', 'Fast Food', 500, 'Five crispy spiced chicken pieces ideal for sharing across hostel rooms.', '/images/food/crispy_chicken.jpg'),
  m('k_spot', 'megabox_wings', 'Megabox Wings', 'Fast Food', 600, 'Sharing box of crispy marinated chicken wings glazed to order.', '/images/food/crispy_chicken.jpg'),

  m('k_spot', 'nyama_plain', 'Nyama Plain', 'Meat & Stews', 90, 'Tender stewed Kenyan beef portion without starch.', '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_spot', 'matumbo_plain', 'Matumbo Plain', 'Meat & Stews', 70, 'Slow-braised spiced beef tripe portion.', '/images/food/ugali_matumbo.jpg'),
  m('k_spot', 'mayai_fry', 'Mayai Fry', 'Meat & Stews', 60, 'Two freshly pan-fried eggs seasoned with onions and coriander.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),

  m('k_spot', 'mala', 'Mala (Cultured Milk)', 'Drinks', 40, 'Chilled traditional Kenyan fermented sour milk (mursik-style creamy mala).', '/images/food/uji_mala_rolex.jpg'),
  m('k_spot', 'fresh_milk_300ml', 'Fresh Milk 300ml', 'Drinks', 60, 'Pure farm-fresh warm or chilled 300ml Kenyan whole milk.', '/images/food/uji_mala_rolex.jpg'),
  m('k_spot', 'soda_300ml', 'Soda 300ml', 'Drinks', 50, 'Chilled 300ml classic glass-bottle or PET soda.', '/images/food/chilled_drinks_sodas.jpg'),
  m('k_spot', 'soda_500ml', 'Soda 500ml', 'Drinks', 70, 'Chilled 500ml refreshing soda bottle.', '/images/food/chilled_drinks_sodas.jpg'),
  m('k_spot', 'water_500ml', 'Water 500ml', 'Drinks', 40, 'Chilled sealed 500ml purified drinking water.', '/images/food/chilled_drinks_sodas.jpg'),
  m('k_spot', 'water_1l', 'Water 1 Litre', 'Drinks', 60, '1-litre bottle of pure bottled spring water.', '/images/food/chilled_drinks_sodas.jpg'),

  m('k_spot', 'extra_chapati', 'Extra Chapati', 'Chapati', 20, 'Single hot flaky layered Kenyan chapati side.', '/images/food/chapati_stew.jpg', { prep: '5-10 min' }),
  m('k_spot', 'extra_ugali', 'Extra Ugali', 'Ugali', 20, 'Extra side portion of steaming white ugali.', '/images/food/ugali_sukuma.jpg', { prep: '5-10 min' }),
  m('k_spot', 'extra_rice', 'Extra Rice', 'Rice', 20, 'Extra side serving of steamed white rice.', '/images/food/kenyan_chapati_beans_rice.jpg', { prep: '5-10 min' }),
  m('k_spot', 'extra_chips', 'Extra Chips', 'Fast Food', 50, 'Small side portion of crisp golden potato fries.', '/images/food/golden_fries_platter.jpg', { prep: '8-12 min' }),

  // ==================== 2. NJOKERIO BUTCHERY & TEA ROOM (17 items) ====================
  m('k_butchery', 'rice_plain', 'Rice Plain', 'Rice', 40, 'Simple steaming plate of fluffy white rice.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_butchery', 'ugali_plain', 'Ugali Plain', 'Ugali', 30, 'Freshly prepared firm white ugali portion.', '/images/food/ugali_sukuma.jpg'),
  m('k_butchery', 'ugali_mix', 'Ugali Mix', 'Ugali', 70, 'White ugali served with hearty sautéed greens and savoury gravy.', '/images/food/ugali_sukuma.jpg'),
  m('k_butchery', 'ugali_omena', 'Ugali Omena', 'Ugali', 70, 'Steaming ugali paired with crispy pan-fried omena in tomato relish.', '/images/food/ugali_omena.jpg'),
  m('k_butchery', 'milk', 'Fresh Milk', 'Drinks', 40, 'Wholesome hot or chilled farm-fresh Kenyan dairy milk.', '/images/food/uji_mala_rolex.jpg'),
  m('k_butchery', 'rice_nyama', 'Rice Nyama', 'Rice', 100, 'Fresh butchery beef stew served hot over steamed long-grain rice.', '/images/food/kenyan_beef_stew_platter.jpg', { popular: true }),
  m('k_butchery', 'ugali_nyama', 'Ugali Nyama', 'Ugali', 100, 'Prime butchery beef cut slow-braised in onion-tomato gravy with steaming ugali.', '/images/food/kenyan_beef_stew_platter.jpg', { popular: true, bestseller: true }),
  m('k_butchery', 'rice_special', 'Rice Special', 'Rice', 80, 'White rice topped with house special stew and fresh greens.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_butchery', 'chai', 'Kenyan Chai', 'Breakfast & Snacks', 20, 'Hot milky Kenyan spiced tea brewed fresh with aromatic tea leaves.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_butchery', 'chai_special', 'Chai Special', 'Breakfast & Snacks', 20, 'Rich thick milk chai infused with cardamom and ginger.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_butchery', 'ugali_matumbo', 'Ugali Matumbo', 'Ugali', 80, 'Tender braised matumbo tripe stew served with steaming white ugali.', '/images/food/ugali_matumbo.jpg'),
  m('k_butchery', 'rice_matumbo', 'Rice Matumbo', 'Rice', 90, 'Rich tomato-garlic matumbo stew spooned over fluffy white rice.', '/images/food/ugali_matumbo.jpg'),
  m('k_butchery', 'ndengu', 'Ndengu (Side)', 'Meat & Stews', 20, 'Warm bowl of protein-packed green grams stew.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_butchery', 'ugali_sukuma', 'Ugali Sukuma', 'Ugali', 50, 'Steaming white ugali paired with sautéed sukuma wiki greens.', '/images/food/ugali_sukuma.jpg'),
  m('k_butchery', 'ugali_2_mayai', 'Ugali 2 Mayai', 'Ugali', 90, 'Hot white ugali served with two freshly pan-fried eggs.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_butchery', 'ugali_1_mayai', 'Ugali 1 Mayai', 'Ugali', 65, 'Hot white ugali served with one freshly fried egg and greens.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_butchery', 'uji', 'Hot Uji (Porridge)', 'Breakfast & Snacks', 20, 'Smooth traditional fermented millet and sorghum porridge.', '/images/food/uji_mala_rolex.jpg'),

  // ==================== 3. FURAHA HOTEL (42 items) ====================
  m('k_furaha', 'uji', 'Uji', 'Breakfast & Snacks', 30, 'Thick wholesome hot Kenyan sorghum-millet uji porridge.', '/images/food/uji_mala_rolex.jpg'),
  m('k_furaha', 'tea', 'Tea (Chai)', 'Breakfast & Snacks', 20, 'Classic steaming milky Kenyan breakfast tea.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_furaha', 'mala_sugar', 'Mala With Sugar', 'Drinks', 50, 'Chilled creamy fermented milk lightly sweetened with cane sugar.', '/images/food/uji_mala_rolex.jpg'),
  m('k_furaha', 'mala_no_sugar', 'Mala With No Sugar', 'Drinks', 40, 'Pure chilled tangy traditional mala without added sugar.', '/images/food/uji_mala_rolex.jpg'),

  m('k_furaha', 'chapati', 'Chapati', 'Chapati', 20, 'Soft flaky golden pan-grilled Kenyan chapati.', '/images/food/chapati_stew.jpg'),
  m('k_furaha', 'chapati_special', 'Chapati Special', 'Chapati', 80, 'Warm chapatis served with Furaha house special stew and greens.', '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_furaha', 'chapati_cabbage', 'Chapati Cabbage', 'Chapati', 80, 'Soft chapatis paired with sautéed crunchy spiced cabbage and carrots.', '/images/food/chapati_stew.jpg'),
  m('k_furaha', 'chapati2_ndengu', '2 Chapati Ndengu', 'Chapati', 60, 'Two warm chapatis served with rich simmered green grams.', '/images/food/chapati_stew.jpg'),
  m('k_furaha', 'chapati2_beans', '2 Chapati Beans', 'Chapati', 60, 'Two flaky chapatis served with slow-cooked Kenyan red beans.', '/images/food/chapati_stew.jpg'),
  m('k_furaha', 'karanga_3_chapo', 'Karanga 3 Chapo', 'Chapati', 80, 'Three golden chapatis paired with savory dry-fried Kenyan beef karanga.', '/images/food/kenyan_beef_stew_platter.jpg', { popular: true }),
  m('k_furaha', 'mandazi', 'Mandazi', 'Breakfast & Snacks', 10, 'Pillow-soft golden East African fried dough pastry.', '/images/food/mandazi.jpg'),
  m('k_furaha', 'beans', 'Beans (Side)', 'Meat & Stews', 20, 'Hearty side portion of spiced red beans.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_furaha', 'ndengu', 'Ndengu (Side)', 'Meat & Stews', 20, 'Side serving of creamy stewed green grams.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_furaha', 'githeri', 'Githeri', 'Githeri & Mukimo', 60, 'Traditional slow-simmered maize and beans stew seasoned with onions and tomatoes.', '/images/food/githeri_mukimo.jpg', { popular: true }),
  m('k_furaha', 'rice_githeri', 'Rice Githeri', 'Githeri & Mukimo', 70, 'Hearty campus combo combining steamed white rice with rich tomato githeri.', '/images/food/githeri_mukimo.jpg'),
  m('k_furaha', 'rice_plain', 'Rice Plain', 'Rice', 40, 'Steamed fluffy white long-grain rice.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_furaha', 'rice_ndengu_beans', 'Rice Ndengu / Beans', 'Rice', 60, 'Steamed white rice topped with choice of ndengu or beans stew.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_furaha', 'rice_matumbo', 'Rice Matumbo', 'Rice', 90, 'White rice paired with rich braised matumbo tripe.', '/images/food/ugali_matumbo.jpg'),
  m('k_furaha', 'rice_cabbage', 'Rice Cabbage', 'Rice', 60, 'Fluffy rice served with sweet sautéed shredded cabbage and spices.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_furaha', 'rice_beef', 'Rice Beef', 'Rice', 130, 'Steamed rice topped with tender Kenyan beef stew.', '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_furaha', 'rice_special', 'Rice Special', 'Rice', 80, 'Steamed rice garnished with savory special house sauce.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_furaha', 'pilau', 'Pilau', 'Rice', 100, 'Aromatic spiced beef pilau cooked with coastal pilau masala.', '/images/food/beef_pilau.jpg', { popular: true }),
  m('k_furaha', 'mayai_plain', 'Mayai Plain', 'Meat & Stews', 60, 'Two freshly pan-fried eggs.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_furaha', 'scramble_plain', 'Scramble Plain', 'Meat & Stews', 80, 'Fluffy scrambled eggs cooked with diced tomatoes and onions.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_furaha', 'matumbo_plain', 'Matumbo Plain', 'Meat & Stews', 70, 'Slow-cooked Kenyan matumbo tripe portion.', '/images/food/ugali_matumbo.jpg'),
  m('k_furaha', 'sukuma_sosa', 'Sukuma Sosa', 'Meat & Stews', 20, 'Quick sautéed sukuma wiki greens with tangy sauce.', '/images/food/ugali_sukuma.jpg'),
  m('k_furaha', 'omena_plain', 'Omena Plain', 'Meat & Stews', 50, 'Crispy pan-fried silverfish omena tossed with onions and tomatoes.', '/images/food/ugali_omena.jpg'),
  m('k_furaha', 'managu_plain', 'Managu Plain', 'Meat & Stews', 30, 'Traditional sautéed dark leafy managu greens.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_furaha', 'karanga', 'Karanga (Beef Dry Fry)', 'Meat & Stews', 40, 'Savory bite-sized pan-fried beef karanga portion.', '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_furaha', 'fulu', 'Fulu (Lake Fish)', 'Meat & Stews', 90, 'Crispy traditional Lake Victoria pan-fried fulu fish in onion-tomato seasoning.', '/images/food/ugali_omena.jpg'),
  m('k_furaha', 'chafua', 'Chafua', 'Chapati', 60, 'Campus staple street medley: chopped warm chapati tossed with hearty beans/stew.', '/images/food/chapati_stew.jpg', { popular: true }),

  m('k_furaha', 'ugali_managu', 'Ugali Managu', 'Ugali', 100, 'Steaming white ugali served with rich sautéed managu greens.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_furaha', 'ugali_matumbo', 'Ugali Matumbo', 'Ugali', 100, 'Hot ugali paired with tender slow-braised matumbo.', '/images/food/ugali_matumbo.jpg'),
  m('k_furaha', 'ugali_2_scramble', 'Ugali 2 Mayai Scramble', 'Ugali', 100, 'White ugali served with creamy 2-egg scramble and onions.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_furaha', 'ugali_3_dry', 'Ugali 3 Mayai Dry', 'Ugali', 120, 'Hot white ugali served with three pan-fried golden eggs.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_furaha', 'ugali_bamba', 'Ugali Bamba', 'Ugali', 130, 'Generous Furaha ugali special platter with meat and greens.', '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_furaha', 'ugali_mix', 'Ugali Mix', 'Ugali', 80, 'Steaming ugali paired with mixed vegetable and broth sides.', '/images/food/ugali_sukuma.jpg'),
  m('k_furaha', 'ugali_sosa', 'Ugali Sosa', 'Ugali', 20, 'Economy ugali serving with tangy tomato-onion sosa.', '/images/food/ugali_sukuma.jpg'),
  m('k_furaha', 'ugali_omena', 'Ugali Omena', 'Ugali', 70, 'Fresh white ugali served with crispy fried omena.', '/images/food/ugali_omena.jpg'),
  m('k_furaha', 'ugali_sukuma_cabbage', 'Ugali Sukuma / Cabbage', 'Ugali', 60, 'Steaming ugali with sautéed sukuma wiki or spiced cabbage.', '/images/food/ugali_sukuma.jpg'),
  m('k_furaha', 'ugali_beans', 'Ugali Beans', 'Ugali', 60, 'White ugali served with slow-cooked Kenyan red beans.', '/images/food/ugali_sukuma.jpg'),

  // ==================== 4. IBSA HOTEL (19 items) ====================
  m('k_ibsa', 'tea', 'Hot Chai (Tea)', 'Breakfast & Snacks', 20, 'Freshly brewed milky Kenyan spiced tea.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_ibsa', 'smokie', 'Smokie', 'Fast Food', 40, 'Grilled beef smokie served with fresh tomato-onion kachumbari.', '/images/food/chips_zege_smocha.jpg'),
  m('k_ibsa', 'boiled_eggs_kachumbari', 'Boiled Eggs with Kachumbari', 'Breakfast & Snacks', 30, 'Two warm boiled eggs sliced and topped with crisp salted kachumbari.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_ibsa', 'hot_chapati', 'Hot Chapati', 'Chapati', 20, 'Fresh off the tawa soft golden-brown layered chapati.', '/images/food/chapati_stew.jpg'),
  m('k_ibsa', 'crispy_samosa', 'Crispy Samosa', 'Breakfast & Snacks', 10, 'Crunchy hand-folded pastry filled with seasoned minced beef or lentils.', '/images/food/samosas.jpg', { popular: true }),
  m('k_ibsa', 'rice_nyama', 'Rice Nyama', 'Rice', 110, 'Fluffy steamed white rice served with savory braised Kenyan beef stew.', '/images/food/kenyan_beef_stew_platter.jpg', { popular: true }),
  m('k_ibsa', 'ugali_nyama', 'Ugali Nyama', 'Ugali', 100, 'Hot white ugali served with rich tender beef stew and greens.', '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_ibsa', 'ugali_mayai_2', 'Ugali Mayai (2 Eggs)', 'Ugali', 90, 'Steaming ugali paired with two golden pan-fried eggs.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_ibsa', 'ugali_matumbo', 'Ugali Matumbo', 'Ugali', 80, 'Hot ugali with spiced slow-braised matumbo tripe.', '/images/food/ugali_matumbo.jpg'),
  m('k_ibsa', 'ugali_managu', 'Ugali Managu', 'Ugali', 80, 'Steaming white ugali served with nutritious sautéed managu greens.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_ibsa', 'ugali_omena', 'Ugali Omena', 'Ugali', 70, 'Fresh ugali served with crispy fried silverfish omena.', '/images/food/ugali_omena.jpg'),
  m('k_ibsa', 'beef_stew', 'Beef Stew (Plain)', 'Meat & Stews', 70, 'Tender Kenyan beef stew simmered with carrots, onions, and dhania.', '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_ibsa', 'ugali_yai_1', 'Ugali Yai (1 Egg)', 'Ugali', 65, 'Hot white ugali served with one freshly fried egg.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_ibsa', 'rice_beans_ndengu', 'Rice Beans / Ndengu', 'Rice', 60, 'Steamed white rice with slow-simmered beans or ndengu stew.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_ibsa', 'ugali_sukuma_cabbage', 'Ugali Sukuma / Cabbage', 'Ugali', 50, 'White ugali served with fresh sautéed sukuma wiki or cabbage.', '/images/food/ugali_sukuma.jpg'),
  m('k_ibsa', 'rice_plain', 'Rice Plain', 'Rice', 40, 'Steamed white long-grain rice.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_ibsa', 'ugali_plain', 'Ugali Plain', 'Ugali', 40, 'Freshly cooked steaming white ugali.', '/images/food/ugali_sukuma.jpg'),
  m('k_ibsa', 'beans_ndengu', 'Beans / Ndengu (Side)', 'Meat & Stews', 20, 'Hearty side cup of cooked red beans or green grams.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_ibsa', 'chafua_special', 'Chafua Special (Offer)', 'Chapati', 60, 'Ibsa signature Special Offer Chafua: warm diced chapati mixed with spiced beans and stew.', '/images/food/chapati_stew.jpg', { popular: true, bestseller: true }),

  // ==================== 5. SUNSPRIN GS HOTEL (18 items — Ahero) ====================
  m('k_sunsprin', 'rice_plain', 'Rice Plain', 'Rice', 40, 'Steaming bowl of fluffy white Kenyan rice.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_sunsprin', 'ugali_plain', 'Ugali Plain', 'Ugali', 40, 'Freshly turned piping hot white ugali.', '/images/food/ugali_sukuma.jpg'),
  m('k_sunsprin', 'ugali_1_mayai', 'Ugali 1 Mayai', 'Ugali', 65, 'Hot ugali paired with one sunny fried egg and tomatoes.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_sunsprin', 'ugali_2_mayai', 'Ugali 2 Mayai', 'Ugali', 90, 'Hot white ugali served with two freshly fried eggs.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_sunsprin', 'rice_ndengu', 'Rice Ndengu', 'Rice', 50, 'Fluffy white rice served with creamy green grams (ndengu).', '/images/food/kenyan_chapati_beans_rice.jpg', { popular: true }),
  m('k_sunsprin', 'rice_beans', 'Rice Beans', 'Rice', 50, 'White rice paired with slow-cooked Kenyan red beans.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_sunsprin', 'ugali_sukuma', 'Ugali Sukuma', 'Ugali', 50, 'Hot white ugali served with freshly sautéed sukuma wiki.', '/images/food/ugali_sukuma.jpg'),
  m('k_sunsprin', 'ugali_cabbage', 'Ugali Cabbage', 'Ugali', 50, 'Steaming ugali paired with sweet sautéed spiced cabbage.', '/images/food/ugali_sukuma.jpg'),
  m('k_sunsprin', 'ugali_omena', 'Ugali Omena', 'Ugali', 80, 'White ugali served with crispy fried silverfish omena.', '/images/food/ugali_omena.jpg'),
  m('k_sunsprin', 'ugali_matumbo_special', 'Ugali Matumbo Special', 'Ugali', 80, 'Sunsprin special slow-braised matumbo tripe stew with hot ugali.', '/images/food/ugali_matumbo.jpg', { popular: true }),
  m('k_sunsprin', 'githeri', 'Githeri', 'Githeri & Mukimo', 40, 'Classic Kenyan slow-braised maize and beans githeri.', '/images/food/githeri_mukimo.jpg'),
  m('k_sunsprin', 'chapo2_beans', '2 Chapo Beans', 'Chapati', 60, 'Two warm flaky chapatis served with red kidney beans stew.', '/images/food/chapati_stew.jpg'),
  m('k_sunsprin', 'chapo2_ndengu', '2 Chapo Ndengu', 'Chapati', 60, 'Two warm chapatis served with green grams stew.', '/images/food/chapati_stew.jpg'),
  m('k_sunsprin', 'chapo1', '1 Chapo', 'Chapati', 20, 'Single hot pan-grilled Kenyan chapati.', '/images/food/chapati_stew.jpg'),
  m('k_sunsprin', 'mandazi', 'Mandazi', 'Breakfast & Snacks', 10, 'Golden soft Kenyan breakfast mandazi.', '/images/food/mandazi.jpg'),
  m('k_sunsprin', 'chai', 'Chai', 'Breakfast & Snacks', 20, 'Steaming cup of milky Kenyan tea.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_sunsprin', 'chai_special', 'Chai Special', 'Breakfast & Snacks', 20, 'Spiced creamy Kenyan tea brewed with cardamom and ginger.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_sunsprin', 'uji', 'Uji', 'Breakfast & Snacks', 20, 'Hot nutritious millet-sorghum uji porridge.', '/images/food/uji_mala_rolex.jpg'),

  // ==================== 6. CAL HOTEL (12 items — Ahero) ====================
  m('k_cal', 'ugali_omena', 'Ugali Omena', 'Ugali', 70, 'Fresh white ugali paired with crispy sautéed omena fish and tomatoes.', '/images/food/ugali_omena.jpg'),
  m('k_cal', 'ugali_yai_1', 'Ugali Yai (1 Egg)', 'Ugali', 65, 'Hot white ugali served with one pan-fried egg and kachumbari.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_cal', 'ugali_mayai_2', 'Ugali Mayai (2 Eggs)', 'Ugali', 90, 'Hot white ugali served with two freshly fried eggs.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_cal', 'ugali_sukuma_cabbage', 'Ugali Sukuma / Cabbage', 'Ugali', 50, 'Steaming ugali with sautéed sukuma wiki or spiced cabbage.', '/images/food/ugali_sukuma.jpg'),
  m('k_cal', 'ugali_managu', 'Ugali Managu', 'Ugali', 80, 'Steaming white ugali served with sautéed traditional managu greens.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_cal', 'ugali_nyama', 'Ugali Nyama', 'Ugali', 100, 'Freshly cooked white ugali paired with rich Kenyan beef stew.', '/images/food/kenyan_beef_stew_platter.jpg', { popular: true }),
  m('k_cal', 'ugali_matumbo', 'Ugali Matumbo', 'Ugali', 80, 'White ugali served with slow-braised spiced matumbo stew.', '/images/food/ugali_matumbo.jpg'),
  m('k_cal', 'rice_matumbo', 'Rice Matumbo', 'Rice', 100, 'Steamed long-grain rice served with braised matumbo tripe.', '/images/food/ugali_matumbo.jpg'),
  m('k_cal', 'rice_nyama', 'Rice Nyama', 'Rice', 110, 'Steamed white rice topped with tender braised beef stew.', '/images/food/kenyan_beef_stew_platter.jpg', { popular: true }),
  m('k_cal', 'rice_beans_ndengu', 'Rice Beans / Ndengu', 'Rice', 60, 'White rice served with choice of red kidney beans or ndengu stew.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_cal', 'chai', 'Chai', 'Breakfast & Snacks', 20, 'Freshly brewed hot milky Kenyan tea.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_cal', 'chapo', 'Chapo', 'Chapati', 20, 'Warm flaky layered chapati grilled to a golden finish.', '/images/food/chapati_stew.jpg'),

  // ==================== 7. UNIBITES HOTEL (23 items — Njokerio) ====================
  m('k_unibites', 'chai', 'Chai', 'Breakfast & Snacks', 20, 'Hot creamy Kenyan breakfast chai.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_unibites', 'soda_300ml', 'Soda 300ml', 'Drinks', 50, 'Chilled 300ml refreshing soda.', '/images/food/chilled_drinks_sodas.jpg'),
  m('k_unibites', 'soda_500ml', 'Soda 500ml', 'Drinks', 70, 'Chilled 500ml cold soda bottle.', '/images/food/chilled_drinks_sodas.jpg'),
  m('k_unibites', 'ndazi', 'Ndazi', 'Breakfast & Snacks', 10, 'Warm golden fried Kenyan mandazi.', '/images/food/mandazi.jpg'),
  m('k_unibites', 'chapo', 'Chapo', 'Chapati', 10, 'Budget-friendly soft layered chapati fresh off the pan.', '/images/food/chapati_stew.jpg'),
  m('k_unibites', 'samosa', 'Samosa', 'Breakfast & Snacks', 10, 'Crisp golden triangular Kenyan samosa.', '/images/food/samosas.jpg'),
  m('k_unibites', 'rice_plain', 'Rice Plain', 'Rice', 40, 'Steaming plate of plain white rice.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_unibites', 'rice_beans', 'Rice Beans', 'Rice', 60, 'White rice served with savory kidney beans stew.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_unibites', 'rice_ndengu', 'Rice Ndengu', 'Rice', 60, 'Steamed rice paired with seasoned green grams.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_unibites', 'rice_nyama', 'Rice Nyama', 'Rice', 110, 'Steamed white rice topped with tender braised beef stew.', '/images/food/kenyan_beef_stew_platter.jpg', { popular: true }),
  m('k_unibites', 'rice_mayai', 'Rice Mayai', 'Rice', 90, 'White rice served with two freshly pan-fried eggs and sauce.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_unibites', 'rice_cabbage', 'Rice Cabbage', 'Rice', 50, 'Steamed rice accompanied by spiced sautéed cabbage.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_unibites', 'rice_karanga', 'Rice Karanga', 'Rice', 80, 'White rice served with pan-fried Kenyan beef karanga.', '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_unibites', 'karanga', 'Karanga (Plain)', 'Meat & Stews', 40, 'Portion of traditional onion-tomato dry-fried beef karanga.', '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_unibites', 'ugali_nyama', 'Ugali + Nyama', 'Ugali', 110, 'Hot white ugali served with hearty Kenyan beef stew.', '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_unibites', 'ugali_plain', 'Ugali + Plain', 'Ugali', 30, 'Steaming hot white cornmeal ugali.', '/images/food/ugali_sukuma.jpg'),
  m('k_unibites', 'ugali_mix', 'Ugali + Mix', 'Ugali', 70, 'Fresh white ugali paired with mixed vegetables and stew gravy.', '/images/food/ugali_sukuma.jpg'),
  m('k_unibites', 'ugali_sukuma', 'Ugali + Sukuma', 'Ugali', 50, 'White ugali served with sautéed collard greens.', '/images/food/ugali_sukuma.jpg'),
  m('k_unibites', 'ugali_cabbage', 'Ugali + Cabbage', 'Ugali', 50, 'Hot ugali paired with sautéed shredded cabbage.', '/images/food/ugali_sukuma.jpg'),
  m('k_unibites', 'ugali_omena', 'Ugali + Omena', 'Ugali', 60, 'Steaming ugali served with crispy fried omena.', '/images/food/ugali_omena.jpg'),
  m('k_unibites', 'ugali_managu', 'Ugali + Managu', 'Ugali', 70, 'Hot ugali paired with traditional African nightshade greens (managu).', '/images/food/ugali_managu_mayai.jpg'),
  m('k_unibites', 'beans', 'Beans (Side)', 'Meat & Stews', 20, 'Warm portion of Kenyan red beans.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_unibites', 'ndengu', 'Ndengu (Side)', 'Meat & Stews', 20, 'Side cup of simmered green grams.', '/images/food/kenyan_chapati_beans_rice.jpg'),

  // ==================== 8. HORIZON HOTEL (30 items — Njokerio) ====================
  m('k_horizon', 'tea', 'Tea (Chai)', 'Breakfast & Snacks', 20, 'Steaming cup of milky Kenyan tea.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_horizon', 'uji', 'Uji', 'Breakfast & Snacks', 20, 'Hot fermented sorghum & millet porridge.', '/images/food/uji_mala_rolex.jpg'),
  m('k_horizon', 'fresh_milk', 'Fresh Milk', 'Drinks', 40, 'Chilled or steamed pure Kenyan whole milk.', '/images/food/uji_mala_rolex.jpg'),
  m('k_horizon', 'ndazi', 'Ndazi', 'Breakfast & Snacks', 10, 'Soft warm breakfast mandazi.', '/images/food/mandazi.jpg'),
  m('k_horizon', 'chapati', 'Chapati', 'Chapati', 10, 'Light flaky pan-grilled chapati.', '/images/food/chapati_stew.jpg'),
  m('k_horizon', 'samosa', 'Samosa', 'Breakfast & Snacks', 10, 'Crispy deep-fried savory samosa.', '/images/food/samosas.jpg'),
  m('k_horizon', 'fried_egg', 'Fried Egg', 'Breakfast & Snacks', 60, 'Two freshly pan-fried eggs.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_horizon', 'boiled_egg', 'Boiled Egg', 'Breakfast & Snacks', 35, 'Hard-boiled egg served with salt and kachumbari.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_horizon', 'smokie', 'Smokie', 'Fast Food', 40, 'Hot grilled smokie served with tomato kachumbari.', '/images/food/chips_zege_smocha.jpg'),
  m('k_horizon', 'scrambled_egg', 'Scrambled Egg', 'Breakfast & Snacks', 70, 'Soft seasoned scrambled eggs sautéed with onions and tomatoes.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_horizon', 'beans', 'Beans (Side)', 'Meat & Stews', 20, 'Warm bowl of Kenyan red beans.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_horizon', 'dengu', 'Dengu (Side)', 'Meat & Stews', 20, 'Simmered green grams side dish.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_horizon', 'plain_rice', 'Plain Rice', 'Rice', 40, 'Steamed long-grain white rice.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_horizon', 'plain_ugali', 'Plain Ugali', 'Ugali', 30, 'Freshly made steaming white ugali.', '/images/food/ugali_sukuma.jpg'),
  m('k_horizon', 'rice_dengu', 'Rice + Dengu', 'Rice', 60, 'Fluffy white rice served with green grams stew.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_horizon', 'rice_beans', 'Rice + Beans', 'Rice', 60, 'White rice paired with rich red kidney beans.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_horizon', 'rice_mayai', 'Rice + Mayai', 'Rice', 100, 'Steamed white rice paired with freshly fried eggs and tomato relish.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_horizon', 'rice_matumbo', 'Rice + Matumbo', 'Rice', 100, 'Fluffy rice served with braised spiced matumbo stew.', '/images/food/ugali_matumbo.jpg'),
  m('k_horizon', 'rice_cabbage', 'Rice + Cabbage', 'Rice', 60, 'White rice accompanied by sautéed spiced cabbage.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_horizon', 'rice_sukuma', 'Rice + Sukuma', 'Rice', 60, 'White rice paired with sautéed collard greens.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_horizon', 'rice_omena', 'Rice + Omena', 'Rice', 80, 'Steamed rice topped with crispy tomato-sautéed omena.', '/images/food/ugali_omena.jpg'),
  m('k_horizon', 'rice_nyama', 'Rice + Nyama', 'Rice', 120, 'White rice served with slow-simmered Kenyan beef stew.', '/images/food/kenyan_beef_stew_platter.jpg', { popular: true }),
  m('k_horizon', 'ugali_sukuma', 'Ugali + Sukuma', 'Ugali', 50, 'Hot ugali with sautéed sukuma wiki.', '/images/food/ugali_sukuma.jpg'),
  m('k_horizon', 'ugali_cabbage', 'Ugali + Cabbage', 'Ugali', 50, 'Steaming ugali with sautéed cabbage.', '/images/food/ugali_sukuma.jpg'),
  m('k_horizon', 'ugali_omena', 'Ugali + Omena', 'Ugali', 70, 'White ugali paired with crispy fried silverfish omena.', '/images/food/ugali_omena.jpg'),
  m('k_horizon', 'ugali_matumbo', 'Ugali + Matumbo', 'Ugali', 90, 'Hot white ugali served with braised spiced matumbo.', '/images/food/ugali_matumbo.jpg'),
  m('k_horizon', 'ugali_mayai', 'Ugali + Mayai', 'Ugali', 100, 'Steaming ugali with golden fried eggs and kachumbari.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_horizon', 'ugali_nyama', 'Ugali + Nyama', 'Ugali', 110, 'Fresh white ugali paired with tender Kenyan beef stew.', '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_horizon', 'pilau', 'Pilau', 'Rice', 100, 'Fragrant coastal beef pilau spiced with whole masala.', '/images/food/beef_pilau.jpg', { popular: true }),
  m('k_horizon', 'chips', 'Chips', 'Fast Food', 100, 'Crispy golden salted French fries.', '/images/food/golden_fries_platter.jpg'),

  // ==================== 9. HOTEL BIZZY (24 items — Ahero) ====================
  m('k_bizzy', 'coffee', 'Hot Coffee', 'Breakfast & Snacks', 30, 'Rich freshly brewed Kenyan highland coffee.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_bizzy', 'white_tea', 'White Tea', 'Breakfast & Snacks', 20, 'Creamy hot Kenyan milk tea.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_bizzy', 'soda', 'Chilled Soda', 'Drinks', 40, 'Cold bottled soda.', '/images/food/chilled_drinks_sodas.jpg'),
  m('k_bizzy', 'uji', 'Hot Uji', 'Breakfast & Snacks', 20, 'Warm fermented millet porridge.', '/images/food/uji_mala_rolex.jpg'),
  m('k_bizzy', 'chapati', 'Chapati', 'Chapati', 20, 'Soft flaky golden pan-grilled chapati.', '/images/food/chapati_stew.jpg'),
  m('k_bizzy', 'andazi', 'Andazi', 'Breakfast & Snacks', 10, 'Warm Kenyan fried breakfast andazi.', '/images/food/mandazi.jpg'),
  m('k_bizzy', 'boiled_egg_1', 'Boiled Egg (1)', 'Breakfast & Snacks', 25, 'Single freshly boiled farm egg.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_bizzy', 'fried_egg_2', 'Fried Eggs (2)', 'Breakfast & Snacks', 60, 'Two golden pan-fried eggs seasoned with onions.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_bizzy', 'bamba_chapo_2', 'Bamba Chapo 2', 'Chapati', 100, 'Two warm chapatis served with Bizzy Bamba signature beef-and-greens stew.', '/images/food/kenyan_beef_stew_platter.jpg', { popular: true, bestseller: true }),
  m('k_bizzy', 'bamba_ugali', 'Bamba Ugali', 'Ugali', 100, 'Steaming ugali paired with Bizzy Bamba beef & greens combo.', '/images/food/kenyan_beef_stew_platter.jpg', { popular: true }),
  m('k_bizzy', 'ugali_mix', 'Ugali Mix', 'Ugali', 70, 'White ugali served with mixed greens and rich gravy.', '/images/food/ugali_sukuma.jpg'),
  m('k_bizzy', 'ugali_matumbo', 'Ugali Matumbo', 'Ugali', 70, 'Hot white ugali served with tender braised matumbo.', '/images/food/ugali_matumbo.jpg'),
  m('k_bizzy', 'ugali_omena', 'Ugali Omena', 'Ugali', 70, 'Fresh white ugali paired with crispy fried omena.', '/images/food/ugali_omena.jpg'),
  m('k_bizzy', 'ugali_plain', 'Ugali Plain', 'Ugali', 30, 'Freshly cooked white maize-meal ugali.', '/images/food/ugali_sukuma.jpg'),
  m('k_bizzy', 'fried_eggs_ugali', 'Fried Eggs + Ugali', 'Ugali', 80, 'Steaming ugali paired with freshly pan-fried eggs.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_bizzy', 'chips_plain', 'Chips Plain', 'Fast Food', 100, 'Crispy thick-cut salted potato fries.', '/images/food/golden_fries_platter.jpg'),
  m('k_bizzy', 'chips_soda', 'Chips + Soda Combo', 'Fast Food', 140, 'Golden French fries served with a cold soda.', '/images/food/golden_fries_platter.jpg', { popular: true }),
  m('k_bizzy', 'pilau', 'Pilau', 'Rice', 100, 'Aromatic Kenyan beef pilau spiced with cumin and cloves.', '/images/food/beef_pilau.jpg'),
  m('k_bizzy', 'chapati_ndengu_2', 'Chapati Ndengu (2)', 'Chapati', 60, 'Two flaky chapatis served with thick green grams stew.', '/images/food/chapati_stew.jpg'),
  m('k_bizzy', 'chapati_beans_2', 'Chapati Beans (2)', 'Chapati', 60, 'Two flaky chapatis served with rich kidney beans stew.', '/images/food/chapati_stew.jpg'),
  m('k_bizzy', 'chapati_matumbo_2', 'Chapati Matumbo (2)', 'Chapati', 90, 'Two soft chapatis served with braised spiced matumbo stew.', '/images/food/ugali_matumbo.jpg'),
  m('k_bizzy', 'rice_beans', 'Rice Beans', 'Rice', 70, 'Fluffy white rice topped with savory red beans.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_bizzy', 'rice_matumbo', 'Rice Matumbo', 'Rice', 90, 'Steamed white rice served with tender matumbo tripe.', '/images/food/ugali_matumbo.jpg'),
  m('k_bizzy', 'ugali_mboga', 'Ugali Mboga', 'Ugali', 50, 'Steaming ugali paired with sautéed traditional green mboga.', '/images/food/ugali_sukuma.jpg'),

  // ==================== 10. HILTON CAFE (30 items — Ahero) ====================
  m('k_hilton', 'tea', 'Tea (Chai)', 'Breakfast & Snacks', 20, 'Freshly brewed milky Kenyan spiced tea.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_hilton', 'uji', 'Uji', 'Breakfast & Snacks', 20, 'Hot nutritious millet-sorghum uji.', '/images/food/uji_mala_rolex.jpg'),
  m('k_hilton', 'fresh_milk', 'Fresh Milk', 'Drinks', 40, 'Warm or chilled pure Kenyan whole milk.', '/images/food/uji_mala_rolex.jpg'),
  m('k_hilton', 'ndazi', 'Ndazi', 'Breakfast & Snacks', 10, 'Soft golden Kenyan mandazi.', '/images/food/mandazi.jpg'),
  m('k_hilton', 'chapati', 'Chapati', 'Chapati', 10, 'Warm flaky layered chapati.', '/images/food/chapati_stew.jpg'),
  m('k_hilton', 'samosa', 'Samosa', 'Breakfast & Snacks', 10, 'Crispy fried savory samosa.', '/images/food/samosas.jpg'),
  m('k_hilton', 'fried_egg', 'Fried Egg', 'Breakfast & Snacks', 60, 'Two freshly pan-fried eggs.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_hilton', 'boiled_egg', 'Boiled Egg', 'Breakfast & Snacks', 35, 'Warm boiled egg with kachumbari.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_hilton', 'smokie', 'Smokie', 'Fast Food', 40, 'Grilled beef smokie with tomato-onion kachumbari.', '/images/food/chips_zege_smocha.jpg'),
  m('k_hilton', 'scrambled_egg', 'Scrambled Egg', 'Breakfast & Snacks', 70, 'Fluffy sautéed scrambled eggs with onions and tomatoes.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_hilton', 'beans', 'Beans (Side)', 'Meat & Stews', 20, 'Rich side cup of Kenyan red beans.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_hilton', 'dengu', 'Dengu (Side)', 'Meat & Stews', 20, 'Side portion of coconut-kissed green grams.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_hilton', 'plain_rice', 'Plain Rice', 'Rice', 40, 'Fluffy steamed long-grain white rice.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_hilton', 'plain_ugali', 'Plain Ugali', 'Ugali', 30, 'Freshly cooked white maize-meal ugali.', '/images/food/ugali_sukuma.jpg'),
  m('k_hilton', 'rice_dengu', 'Rice + Dengu', 'Rice', 60, 'White rice paired with rich green grams stew.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_hilton', 'rice_beans', 'Rice + Beans', 'Rice', 60, 'Steamed rice topped with savory red beans.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_hilton', 'rice_mayai', 'Rice + Mayai', 'Rice', 100, 'Fluffy white rice served with pan-fried eggs and sauce.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_hilton', 'rice_matumbo', 'Rice + Matumbo', 'Rice', 100, 'White rice paired with braised spiced matumbo tripe.', '/images/food/ugali_matumbo.jpg'),
  m('k_hilton', 'rice_cabbage', 'Rice + Cabbage', 'Rice', 60, 'Steamed rice served with sautéed spiced cabbage.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_hilton', 'rice_sukuma', 'Rice + Sukuma', 'Rice', 60, 'White rice with fresh sautéed sukuma wiki greens.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_hilton', 'rice_omena', 'Rice + Omena', 'Rice', 80, 'Steamed rice topped with crispy tomato-sautéed omena.', '/images/food/ugali_omena.jpg'),
  m('k_hilton', 'rice_nyama', 'Rice + Nyama', 'Rice', 120, 'Steamed white rice served with tender Kenyan beef stew.', '/images/food/kenyan_beef_stew_platter.jpg', { popular: true }),
  m('k_hilton', 'ugali_sukuma', 'Ugali + Sukuma', 'Ugali', 50, 'Steaming ugali paired with sautéed sukuma wiki.', '/images/food/ugali_sukuma.jpg'),
  m('k_hilton', 'ugali_cabbage', 'Ugali + Cabbage', 'Ugali', 50, 'White ugali served with spiced sautéed cabbage.', '/images/food/ugali_sukuma.jpg'),
  m('k_hilton', 'ugali_omena', 'Ugali + Omena', 'Ugali', 70, 'Steaming white ugali served with crispy fried omena.', '/images/food/ugali_omena.jpg'),
  m('k_hilton', 'ugali_matumbo', 'Ugali + Matumbo', 'Ugali', 90, 'Hot ugali with tender slow-braised matumbo.', '/images/food/ugali_matumbo.jpg'),
  m('k_hilton', 'ugali_mayai', 'Ugali + Mayai', 'Ugali', 100, 'White ugali served with freshly pan-fried eggs and kachumbari.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_hilton', 'ugali_nyama', 'Ugali + Nyama', 'Ugali', 110, 'Steaming white ugali paired with slow-cooked Kenyan beef stew.', '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_hilton', 'pilau', 'Pilau', 'Rice', 100, 'Aromatic coastal-style spiced beef pilau.', '/images/food/beef_pilau.jpg', { popular: true }),
  m('k_hilton', 'chips', 'Chips', 'Fast Food', 100, 'Golden crispy salted potato fries.', '/images/food/golden_fries_platter.jpg'),

  // ==================== 11. CAMPUS BITE CENTRAL (16 items — Njokerio CBD) ====================
  m('k_campus_bite', 'nyama_rice', 'Nyama Rice', 'Rice', 110, 'Generous serving of steaming white rice and savory slow-cooked beef stew.', '/images/food/kenyan_beef_stew_platter.jpg', { popular: true, bestseller: true }),
  m('k_campus_bite', 'ugali_nyama', 'Ugali Nyama', 'Ugali', 100, 'Piping hot white ugali served with rich braised beef stew and sukuma.', '/images/food/kenyan_beef_stew_platter.jpg', { popular: true }),
  m('k_campus_bite', 'ugali_mayai_2', 'Ugali Mayai (2 Eggs)', 'Ugali', 90, 'Hot white ugali served with two freshly fried eggs.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_campus_bite', 'ugali_matumbo', 'Ugali Matumbo', 'Ugali', 80, 'Steaming ugali paired with spiced slow-braised matumbo.', '/images/food/ugali_matumbo.jpg'),
  m('k_campus_bite', 'beef_stew', 'Beef Stew', 'Meat & Stews', 70, 'Rich Kenyan beef stew portion simmered with fresh herbs.', '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_campus_bite', 'ugali_sukuma_cabbage', 'Ugali Sukuma / Cabbage', 'Ugali', 50, 'Steaming white ugali with sautéed sukuma wiki or cabbage.', '/images/food/ugali_sukuma.jpg'),
  m('k_campus_bite', 'ugali_plain', 'Ugali Plain', 'Ugali', 40, 'Fresh white maize-meal ugali.', '/images/food/ugali_sukuma.jpg'),
  m('k_campus_bite', 'chips_fries', 'Chips / Fries', 'Fast Food', 100, 'Crispy thick-cut golden French fries served hot.', '/images/food/golden_fries_platter.jpg', { popular: true }),
  m('k_campus_bite', 'smokies', 'Smokies', 'Fast Food', 40, 'Grilled beef smokies served with tomato-onion kachumbari.', '/images/food/chips_zege_smocha.jpg'),
  m('k_campus_bite', 'boiled_egg', 'Boiled Egg', 'Breakfast & Snacks', 30, 'Freshly boiled egg served with salt & kachumbari.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_campus_bite', 'chapati', 'Chapati', 'Chapati', 20, 'Soft flaky pan-grilled Kenyan chapati.', '/images/food/chapati_stew.jpg'),
  m('k_campus_bite', 'beans_ndengu', 'Beans / Ndengu', 'Meat & Stews', 20, 'Hearty cooked kidney beans or green grams side.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_campus_bite', 'plain_rice', 'Plain Rice', 'Rice', 40, 'Steamed long-grain white rice.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_campus_bite', 'samosas', 'Samosas', 'Breakfast & Snacks', 30, 'Pair of crisp golden spiced Kenyan samosas.', '/images/food/samosas.jpg'),
  m('k_campus_bite', 'pilau_plain', 'Pilau Plain', 'Rice', 60, 'Fragrant coastal masala spiced pilau rice.', '/images/food/beef_pilau.jpg'),
  m('k_campus_bite', 'tea', 'Tea (Chai)', 'Breakfast & Snacks', 20, 'Steaming cup of fresh Kenyan chai.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),

  // ==================== 12. KING'ANG'I HOTEL (41 items — Njokerio, dual sizes exact!) ====================
  m('k_kingangi', 'rice_beef', 'Rice Beef', 'Rice', 140, 'Generous plate of steaming white rice with slow-braised Kenyan beef stew.', '/images/food/kenyan_beef_stew_platter.jpg', { popular: true }),
  m('k_kingangi', 'rice_kuku', 'Rice Kuku', 'Rice', 100, 'Steamed white rice paired with richly spiced Kenyan chicken stew (Regular 100 / Large 140).', '/images/food/crispy_chicken.jpg', { popular: true, bestseller: true, sizes: [{ label: 'Regular', delta: 0 }, { label: 'Large', delta: 40 }] }),
  m('k_kingangi', 'rice_mayai', 'Rice Mayai', 'Rice', 100, 'Fluffy steamed rice served with freshly fried eggs and savory relish.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_kingangi', 'rice_matumbo', 'Rice Matumbo', 'Rice', 90, 'White rice paired with slow-braised spiced matumbo.', '/images/food/ugali_matumbo.jpg'),
  m('k_kingangi', 'pilau_special', 'Pilau Special', 'Rice', 100, "King'ang'i signature meat & masala spiced pilau served with kachumbari.", '/images/food/beef_pilau.jpg', { featured: true }),
  m('k_kingangi', 'pilau_plain', 'Pilau Plain', 'Rice', 80, 'Aromatic spiced rice cooked with whole pilau masala.', '/images/food/beef_pilau.jpg'),
  m('k_kingangi', 'rice_special', 'Rice Special', 'Rice', 80, 'Steamed white rice with special house stew and greens.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_kingangi', 'rice_karanga', 'Rice Karanga', 'Rice', 80, 'White rice topped with traditional Kenyan dry-fried beef karanga.', '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_kingangi', 'rice_kamande', 'Rice Kamande', 'Rice', 80, 'Steamed rice paired with seasoned brown lentils (kamande).', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_kingangi', 'rice_minji', 'Rice Minji', 'Rice', 80, 'Fluffy white rice served with savory green peas stew (minji).', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_kingangi', 'rice_cabbage', 'Rice Cabbage', 'Rice', 60, 'Steamed rice served with sautéed shredded cabbage.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_kingangi', 'rice_plain', 'Rice Plain', 'Rice', 40, 'Steamed long-grain white rice.', '/images/food/kenyan_chapati_beans_rice.jpg'),

  m('k_kingangi', 'chips_kuku', 'Chips Kuku', 'Fast Food', 200, 'Crispy fried chicken paired with thick-cut golden French fries.', '/images/food/crispy_chicken.jpg'),

  m('k_kingangi', 'ugali_kuku', 'Ugali Kuku', 'Ugali', 90, 'Fresh white ugali served with flavorful Kenyan chicken stew (Regular 90 / Large 130).', '/images/food/crispy_chicken.jpg', { sizes: [{ label: 'Regular', delta: 0 }, { label: 'Large', delta: 40 }] }),
  m('k_kingangi', 'ugali_kuku_managu', 'Ugali Kuku Managu', 'Ugali', 110, 'Steaming ugali paired with tender chicken stew and sautéed African nightshade managu (Regular 110 / Large 150).', '/images/food/ugali_managu_mayai.jpg', { popular: true, sizes: [{ label: 'Regular', delta: 0 }, { label: 'Large', delta: 40 }] }),
  m('k_kingangi', 'ugali_beef', 'Ugali Beef', 'Ugali', 130, 'Hot white ugali served with hearty slow-cooked Kenyan beef stew.', '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_kingangi', 'ugali_mayai', 'Ugali Mayai', 'Ugali', 90, 'White ugali served with freshly fried eggs.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_kingangi', 'ugali_matumbo', 'Ugali Matumbo', 'Ugali', 80, 'Steaming ugali accompanied by braised spiced matumbo.', '/images/food/ugali_matumbo.jpg'),
  m('k_kingangi', 'ugali_omena', 'Ugali Omena', 'Ugali', 80, 'Hot ugali served with crispy fried Lake Victoria omena.', '/images/food/ugali_omena.jpg'),
  m('k_kingangi', 'ugali_managu', 'Ugali Managu', 'Ugali', 70, 'Fresh white ugali paired with traditional sautéed managu greens.', '/images/food/ugali_managu_mayai.jpg'),
  m('k_kingangi', 'ugali_mix', 'Ugali Mix', 'Ugali', 60, 'Steaming white ugali served with mixed greens and gravy.', '/images/food/ugali_sukuma.jpg'),
  m('k_kingangi', 'ugali_mboga', 'Ugali Mboga', 'Ugali', 50, 'White ugali paired with sautéed garden mboga greens.', '/images/food/ugali_sukuma.jpg'),
  m('k_kingangi', 'matumbo_plain', 'Matumbo Plain', 'Meat & Stews', 60, 'Seasoned braised beef tripe portion.', '/images/food/ugali_matumbo.jpg'),
  m('k_kingangi', 'ugali_fish', 'Ugali Fish', 'Ugali', 150, 'Steaming white ugali served with crispy whole deep-fried tilapia fish.', '/images/food/ugali_fish.jpg', { featured: true }),

  m('k_kingangi', 'white_coffee', 'White Coffee', 'Breakfast & Snacks', 50, 'Smooth creamy Kenyan highland coffee brewed with hot milk.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_kingangi', 'soda', 'Soda (Small / Big)', 'Drinks', 20, 'Chilled soda (Small KSh 20 / Big KSh 40).', '/images/food/chilled_drinks_sodas.jpg', { sizes: [{ label: 'Small', delta: 0 }, { label: 'Big', delta: 20 }] }),
  m('k_kingangi', 'black_coffee', 'Black Coffee', 'Breakfast & Snacks', 30, 'Strong aromatic roasted Kenyan AA black coffee.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_kingangi', 'chai', 'Chai', 'Breakfast & Snacks', 20, 'Hot milky Kenyan tea.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_kingangi', 'bone_soup', 'Bone Soup', 'Meat & Stews', 10, 'Steaming rich slow-simmered Kenyan beef bone broth seasoned with black pepper and coriander.', '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_kingangi', 'kamande', 'Kamande (Side)', 'Meat & Stews', 40, 'Hearty stewed brown lentils portion.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_kingangi', 'minji', 'Minji (Side)', 'Meat & Stews', 40, 'Rich stewed green peas side portion.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_kingangi', 'karanga', 'Karanga (Side)', 'Meat & Stews', 40, 'Dry-fried Kenyan beef karanga portion.', '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_kingangi', 'green_beans', 'Green Beans (French Beans)', 'Meat & Stews', 30, 'Crisp sautéed Kenyan French beans with tomatoes and onions.', '/images/food/ugali_sukuma.jpg'),
  m('k_kingangi', 'chapati_chapo', 'Chapati / Chapo', 'Chapati', 20, 'Warm flaky layered chapati fresh off the griddle.', '/images/food/chapati_stew.jpg'),
  m('k_kingangi', 'ndengu', 'Ndengu (Side)', 'Meat & Stews', 20, 'Stewed Kenyan green grams side cup.', '/images/food/kenyan_chapati_beans_rice.jpg'),
  m('k_kingangi', 'special', 'House Special Sauce / Stew', 'Meat & Stews', 40, "King'ang'i rich spiced signature stew topping.", '/images/food/kenyan_beef_stew_platter.jpg'),
  m('k_kingangi', 'mukimo_special', 'Mukimo Special', 'Githeri & Mukimo', 90, 'Creamy Kikuyu green mashed potatoes with maize and greens served with beef stew.', '/images/food/githeri_mukimo.jpg', { popular: true }),
  m('k_kingangi', 'githeri_special', 'Githeri Special', 'Githeri & Mukimo', 80, 'Slow-simmered spiced maize and kidney beans cooked with potatoes, carrots, and meat.', '/images/food/githeri_mukimo.jpg'),
  m('k_kingangi', 'mukimo', 'Mukimo', 'Githeri & Mukimo', 70, 'Traditional creamy mashed potatoes blended with sweet corn and leafy greens.', '/images/food/githeri_mukimo.jpg'),
  m('k_kingangi', 'githeri', 'Githeri', 'Githeri & Mukimo', 60, 'Classic slow-cooked maize and kidney beans githeri.', '/images/food/githeri_mukimo.jpg'),
  m('k_kingangi', 'rolex', 'Rolex (Chapati Egg Roll)', 'Chapati', 80, 'Hot flaky chapati rolled tightly around a fluffy vegetable omelette and tomatoes.', '/images/food/uji_mala_rolex.jpg', { popular: true }),
  m('k_kingangi', 'fried_eggs_2', 'Fried Eggs (2)', 'Breakfast & Snacks', 60, 'Two freshly pan-fried golden eggs.', '/images/food/kenyan_breakfast_tea_eggs.jpg'),
  m('k_kingangi', 'ndazi', 'Ndazi', 'Breakfast & Snacks', 10, 'Soft warm Kenyan breakfast mandazi.', '/images/food/mandazi.jpg'),
];
