/**
 * store.js - ES6 Proxy Reactive State & In-Memory i18n Engine
 * Hard rule: Target DOM update latency < 1ms on Intel Core i5-5200U.
 * No full-view re-renders. Only granular property subscribers.
 */

// In-Memory Dictionaries for fa, en, ar (Held in RAM from boot)
export const DICTIONARIES = {
  fa: {
    // Brand & Header
    pharmacyWordmark: 'داروخانه',
    pharmacyTitle: 'داروخانه دکتر موحد',
    pharmacySubtitle: 'داروخانه هوشمند شبانه‌روزی',
    pharmacySupportLabel: 'پشتیبانی شبانه‌روزی:',
    pharmacySupportPhone: '۰۲۱-۸۸۲۲۳۳۴۴',
    pharmacyDesc: 'کیوسک وندینگ هوشمند داروخانه با کنترل دمای پایدار و تحویل مکانیزه محصولات سلامت',
    infoModalTitle: 'اطلاعات داروخانه دکتر موحد',
    close: 'بستن',
    onlineStatus: 'آماده به کار',
    offlineStatus: 'آفلاین',

    // Home View
    bannerTitle: 'ویدیوهای آموزشی و سلامت',
    bannerCta: 'مشاهده ویدیوهای آموزشی',
    bestSellersTitle: 'پرفروش‌ترین محصولات',
    viewAll: 'مشاهده همه',
    categoriesTitle: 'دسته‌بندی‌ها',
    categorySexualHealth: 'سلامت جنسی',
    categoryWomensHealth: 'سلامت بانوان',
    categoryCompounded: 'پک‌های ترکیبی',
    categoryAll: 'همه محصولات',

    // Catalog View
    back: 'بازگشت',
    breadcrumbSexualHealth: 'صفحه اصلی / سلامت جنسی',
    breadcrumbWomensHealth: 'صفحه اصلی / سلامت بانوان',
    breadcrumbCompounded: 'صفحه اصلی / پک‌های ترکیبی',
    breadcrumbAll: 'صفحه اصلی / همه محصولات',
    pageIndicator: 'صفحه ۱ از ۲',
    pageOf: 'صفحه {page} از {total}',
    outOfStock: 'ناموجود',
    buy: 'خرید',
    currencyUnit: 'تومان',

    // Payment View
    swipeCardTitle: 'لطفاً کارت را بکشید',
    amountLabel: 'مبلغ:',
    secondsUnit: 'ثانیه',
    cancel: 'انصراف',
    orderSummaryLabel: 'سفارش شما',
    payTotalLabel: 'مبلغ قابل پرداخت',
    payTimerTitle: 'زمان باقی‌مانده برای پرداخت',
    payTimerHint: 'با پایان زمان، پرداخت لغو و به لیست محصولات برمی‌گردید.',
    cancelPayment: 'انصراف از پرداخت',
    paymentPrompt: 'کارتخوان در زیر صفحه نمایش قرار دارد',
    paymentTimeout: 'زمان پرداخت به پایان رسید',
    paymentFailed: 'پرداخت ناموفق بود. لطفاً دوباره تلاش کنید.',
    retry: 'تلاش مجدد',

    // Success / Dispense View
    smartPharmacy: 'داروخانه هوشمند',
    thankYouTitle: 'از خرید شما متشکریم',
    takeProductInstruction: 'لطفاً خرید خود را از محفظه پایین بردارید',
    receiptPrinting: 'رسید شما در حال چاپ است...',

    // Products (10 Kiosk Items)
    prod_mylady_pad: 'نوار بهداشتی مای‌لیدی (My Lady)',
    prod_pantyliner: 'پد روزانه پنتی‌لاینر (Pantyliner)',
    prod_menstrual_cup: 'کاپ قاعدگی (Menstrual Cup)',
    prod_emotion_gel: 'ژل احساس ایموشن (Emotion Gel)',
    prod_delay_spray: 'اسپری تأخیری (Delay Spray)',
    prod_kodex_12x: 'کاندوم کدکس ۱۲ عددی (Kodex 12x)',
    prod_kodex_3x: 'کاندوم کدکس ۳ عددی (Kodex 3x)',
    prod_pack_intimate: 'پک صمیمی (Emotion Gel + Kodex 3x)',
    prod_pack_feminine: 'پک مراقبت بانوان (My Lady Pad + Pantyliner)',
    prod_pack_extended: 'پک دوام رابطه (Delay Spray + Kodex 12x)'
  },

  en: {
    // Brand & Header
    pharmacyWordmark: 'Pharmacy',
    pharmacyTitle: 'Dr. Movahed Pharmacy',
    pharmacySubtitle: '24/7 Smart Vending Pharmacy',
    pharmacySupportLabel: '24/7 Support Helpline:',
    pharmacySupportPhone: '+98 21 88223344',
    pharmacyDesc: 'Smart automated 24/7 pharmacy kiosk with climate control & robotic dispensing',
    infoModalTitle: 'About Dr. Movahed Pharmacy',
    close: 'Close',
    onlineStatus: 'Online',
    offlineStatus: 'Offline',

    // Home View
    bannerTitle: 'Educational & Health Videos',
    bannerCta: 'Watch Educational Videos',
    bestSellersTitle: 'Best-Selling Products',
    viewAll: 'View All',
    categoriesTitle: 'Categories',
    categorySexualHealth: 'Sexual Health',
    categoryWomensHealth: "Women's Health",
    categoryCompounded: 'Compound Packs',
    categoryAll: 'All Products',

    // Catalog View
    back: 'Back',
    breadcrumbSexualHealth: 'Home / Sexual Health',
    breadcrumbWomensHealth: "Home / Women's Health",
    breadcrumbCompounded: 'Home / Compound Packs',
    breadcrumbAll: 'Home / All Products',
    pageIndicator: 'Page 1 of 2',
    pageOf: 'Page {page} of {total}',
    outOfStock: 'Out of Stock',
    buy: 'Buy',
    currencyUnit: 'Toman',

    // Payment View
    swipeCardTitle: 'Please Swipe Your Card',
    amountLabel: 'Amount:',
    secondsUnit: 'sec',
    cancel: 'Cancel',
    orderSummaryLabel: 'Your order',
    payTotalLabel: 'Total to pay',
    payTimerTitle: 'Time left to pay',
    payTimerHint: 'Payment is cancelled when time runs out.',
    cancelPayment: 'Cancel payment',
    paymentPrompt: 'POS terminal is located below the screen',
    paymentTimeout: 'Payment time has expired',
    paymentFailed: 'Payment was unsuccessful. Please try again.',
    retry: 'Retry',

    // Success / Dispense View
    smartPharmacy: 'Smart Pharmacy',
    thankYouTitle: 'Thank You For Your Purchase',
    takeProductInstruction: 'Please collect your items from the lower compartment',
    receiptPrinting: 'Your receipt is being printed...',

    // Products (10 Kiosk Items)
    prod_mylady_pad: 'My Lady Pad',
    prod_pantyliner: 'Pantyliner',
    prod_menstrual_cup: 'Menstrual Cup',
    prod_emotion_gel: 'Emotion Gel',
    prod_delay_spray: 'Delay Spray',
    prod_kodex_12x: 'Kodex 12x',
    prod_kodex_3x: 'Kodex 3x',
    prod_pack_intimate: 'Intimate Pleasure Pack (Emotion Gel + Kodex 3x)',
    prod_pack_feminine: 'Daily Feminine Care Pack (My Lady Pad + Pantyliner)',
    prod_pack_extended: 'Extended Pleasure Pack (Delay Spray + Kodex 12x)'
  },

  ar: {
    // Brand & Header
    pharmacyWordmark: 'صيدلية',
    pharmacyTitle: 'صيدلية دكتور موحد',
    pharmacySubtitle: 'صيدلية آلية ذكية على مدار الساعة',
    pharmacySupportLabel: 'الدعم الفني على مدار الساعة:',
    pharmacySupportPhone: '۰۲۱-۸۸۲۲۳۳۴۴',
    pharmacyDesc: 'كشك الصيدلية الآلية الذكية على مدار الساعة مع تحكم في الحرارة وتوصيل آلي',
    infoModalTitle: 'حول صيدلية دكتور موحد',
    close: 'إغلاق',
    onlineStatus: 'متصل',
    offlineStatus: 'غير متصل',

    // Home View
    bannerTitle: 'فيديوهات تعليمية وصحية',
    bannerCta: 'مشاهدة الفيديوهات التعليمية',
    bestSellersTitle: 'المنتجات الأكثر مبيعاً',
    viewAll: 'عرض الكل',
    categoriesTitle: 'التصنيفات',
    categorySexualHealth: 'الصحة الجنسية',
    categoryWomensHealth: 'صحة المرأة',
    categoryCompounded: 'الباقات المركبة',
    categoryAll: 'جميع المنتجات',

    // Catalog View
    back: 'رجوع',
    breadcrumbSexualHealth: 'الرئيسية / الصحة الجنسية',
    breadcrumbWomensHealth: 'الرئيسية / صحة المرأة',
    breadcrumbCompounded: 'الرئيسية / الباقات المركبة',
    breadcrumbAll: 'الرئيسية / جميع المنتجات',
    pageIndicator: 'صفحة ١ من ٢',
    pageOf: 'صفحة {page} من {total}',
    outOfStock: 'غير متوفر',
    buy: 'شراء',
    currencyUnit: 'تومان',

    // Payment View
    swipeCardTitle: 'يرجى تمرير البطاقة',
    amountLabel: 'المبلغ:',
    secondsUnit: 'ثانية',
    cancel: 'إلغاء',
    orderSummaryLabel: 'طلبك',
    payTotalLabel: 'المبلغ المستحق',
    payTimerTitle: 'الوقت المتبقي للدفع',
    payTimerHint: 'يُلغى الدفع عند انتهاء الوقت.',
    cancelPayment: 'إلغاء الدفع',
    paymentPrompt: 'جهاز الدفع يقع أسفل الشاشة',
    paymentTimeout: 'انتهت مهلة الدفع',
    paymentFailed: 'فشلت عملية الدفع. يرجى المحاولة مرة أخرى.',
    retry: 'إعادة المحاولة',

    // Success / Dispense View
    smartPharmacy: 'صيدلية ذكية',
    thankYouTitle: 'شكراً لشرائكم',
    takeProductInstruction: 'يرجى أخذ مشترياتكم من المقصورة السفلية',
    receiptPrinting: 'جاري طباعة الإيصال...',

    // Products (10 Kiosk Items)
    prod_mylady_pad: 'فوط صحية ماي ليدي (My Lady)',
    prod_pantyliner: 'فوط يومية (Pantyliner)',
    prod_menstrual_cup: 'كأس الحيض (Menstrual Cup)',
    prod_emotion_gel: 'جل إيموشن (Emotion Gel)',
    prod_delay_spray: 'بخاخ مؤخر (Delay Spray)',
    prod_kodex_12x: 'واقي ذكري كودكس ١٢ قطعة (Kodex 12x)',
    prod_kodex_3x: 'واقي ذكري كودكس ٣ قطع (Kodex 3x)',
    prod_pack_intimate: 'باقة المتعة الحميمة (Emotion Gel + Kodex 3x)',
    prod_pack_feminine: 'باقة العناية اليومية (My Lady Pad + Pantyliner)',
    prod_pack_extended: 'باقة الأداء المتكامل (Delay Spray + Kodex 12x)'
  }
};

// Subscribers registry: property -> Set of callbacks
const subscribers = new Map();
const globalSubscribers = new Set();

// Raw initial reactive state
const rawState = {
  // Navigation & View
  currentView: 'home',
  previousView: null,

  // Language & Direction
  lang: 'fa',
  dir: 'rtl',

  // Active Category & Product
  selectedCategory: 'sexual_health',
  selectedProduct: null,
  cart: [],
  allProducts: [],

  // Fallback Best Sellers (overwritten live from GET /api/products)
  bestSellers: [
    {
      id: 1,
      nameKey: 'prod_mylady_pad',
      name_fa: 'نوار بهداشتی مای‌لیدی (My Lady)',
      name_en: 'My Lady Pad',
      name_ar: 'فوط صحية ماي ليدي (My Lady)',
      price: 85000,
      slotId: 1,
      stock: 60,
      img: 'assets/products-webp/my_lady_pad.webp'
    },
    {
      id: 4,
      nameKey: 'prod_emotion_gel',
      name_fa: 'ژل احساس ایموشن (Emotion Gel)',
      name_en: 'Emotion Gel',
      name_ar: 'جل إيموشن (Emotion Gel)',
      price: 115000,
      slotId: 7,
      stock: 40,
      img: 'assets/products-webp/emotion_gel.webp'
    },
    {
      id: 6,
      nameKey: 'prod_kodex_12x',
      name_fa: 'کاندوم کدکس ۱۲ عددی (Kodex 12x)',
      name_en: 'Kodex 12x',
      name_ar: 'واقي ذكري كودكس ١٢ قطعة (Kodex 12x)',
      price: 145000,
      slotId: 11,
      stock: 60,
      img: 'assets/products-webp/kodex_12x.webp'
    }
  ],

  // Seeded Categories for Home Screen
  categories: [
    { id: 'sexual_health', nameKey: 'categorySexualHealth' },
    { id: 'womens_health', nameKey: 'categoryWomensHealth' },
    { id: 'compounded', nameKey: 'categoryCompounded' }
  ],

  // Fallback Catalog Products (overwritten live from GET /api/products)
  catalogProducts: {
    womens_health: [
      {
        id: 1,
        nameKey: 'prod_mylady_pad',
        name_fa: 'نوار بهداشتی مای‌لیدی (My Lady)',
        name_en: 'My Lady Pad',
        name_ar: 'فوط صحية ماي ليدي (My Lady)',
        price: 85000,
        slotId: 1,
        stock: 60,
        img: 'assets/products-webp/my_lady_pad.webp'
      },
      {
        id: 2,
        nameKey: 'prod_pantyliner',
        name_fa: 'پد روزانه پنتی‌لاینر (Pantyliner)',
        name_en: 'Pantyliner',
        name_ar: 'فوط يومية (Pantyliner)',
        price: 65000,
        slotId: 4,
        stock: 40,
        img: 'assets/products-webp/pantyliner.webp'
      },
      {
        id: 3,
        nameKey: 'prod_menstrual_cup',
        name_fa: 'کاپ قاعدگی (Menstrual Cup)',
        name_en: 'Menstrual Cup',
        name_ar: 'كأس الحيض (Menstrual Cup)',
        price: 290000,
        slotId: 6,
        stock: 30,
        img: 'assets/products-webp/menstrual_cup.webp'
      }
    ],
    sexual_health: [
      {
        id: 4,
        nameKey: 'prod_emotion_gel',
        name_fa: 'ژل احساس ایموشن (Emotion Gel)',
        name_en: 'Emotion Gel',
        name_ar: 'جل إيموشن (Emotion Gel)',
        price: 115000,
        slotId: 7,
        stock: 40,
        img: 'assets/products-webp/emotion_gel.webp'
      },
      {
        id: 5,
        nameKey: 'prod_delay_spray',
        name_fa: 'اسپری تأخیری (Delay Spray)',
        name_en: 'Delay Spray',
        name_ar: 'بخاخ مؤخر (Delay Spray)',
        price: 165000,
        slotId: 9,
        stock: 40,
        img: 'assets/products-webp/delay_spray.webp'
      },
      {
        id: 6,
        nameKey: 'prod_kodex_12x',
        name_fa: 'کاندوم کدکس ۱۲ عددی (Kodex 12x)',
        name_en: 'Kodex 12x',
        name_ar: 'واقي ذكري كودكس ١٢ قطعة (Kodex 12x)',
        price: 145000,
        slotId: 11,
        stock: 60,
        img: 'assets/products-webp/kodex_12x.webp'
      },
      {
        id: 7,
        nameKey: 'prod_kodex_3x',
        name_fa: 'کاندوم کدکس ۳ عددی (Kodex 3x)',
        name_en: 'Kodex 3x',
        name_ar: 'واقي ذكري كودكس ٣ قطع (Kodex 3x)',
        price: 55000,
        slotId: 14,
        stock: 40,
        img: 'assets/products-webp/kodex_3x.webp'
      }
    ],
    compounded: [
      {
        id: 8,
        nameKey: 'prod_pack_intimate',
        name_fa: 'پک صمیمی (Emotion Gel + Kodex 3x)',
        name_en: 'Intimate Pleasure Pack (Emotion Gel + Kodex 3x)',
        name_ar: 'باقة المتعة الحميمة (Emotion Gel + Kodex 3x)',
        price: 155000,
        slotId: 17,
        stock: 10,
        img: 'assets/products-webp/emotion_gel.webp',
        img2: 'assets/products-webp/kodex_3x.webp'
      },
      {
        id: 9,
        nameKey: 'prod_pack_feminine',
        name_fa: 'پک مراقبت بانوان (My Lady Pad + Pantyliner)',
        name_en: 'Daily Feminine Care Pack (My Lady Pad + Pantyliner)',
        name_ar: 'باقة العناية اليومية (My Lady Pad + Pantyliner)',
        price: 135000,
        slotId: 18,
        stock: 10,
        img: 'assets/products-webp/my_lady_pad.webp',
        img2: 'assets/products-webp/pantyliner.webp'
      },
      {
        id: 10,
        nameKey: 'prod_pack_extended',
        name_fa: 'پک دوام رابطه (Delay Spray + Kodex 12x)',
        name_en: 'Extended Pleasure Pack (Delay Spray + Kodex 12x)',
        name_ar: 'باقة الأداء المتكامل (Delay Spray + Kodex 12x)',
        price: 285000,
        slotId: 19,
        stock: 10,
        img: 'assets/products-webp/delay_spray.webp',
        img2: 'assets/products-webp/kodex_12x.webp'
      }
    ]
  },

  // UI Interactive States
  videoOverlayOpen: false,
  paymentError: false,

  // Payment Transaction Data
  payment: {
    amount: 125000,
    items: [],
    countdown: 59,
    status: 'idle',
    orderId: null
  },

  // Hardware State from socketClient
  hardware: {
    isConnected: false,
    slotStatus: {},
    lastDispensedSlot: null,
    dropSensorConfirmed: false
  },

  // Idle Timer
  idleCountdown: 60
};

/**
 * Reactive Store via ES6 Proxy
 */
export const store = new Proxy(rawState, {
  get(target, prop) {
    if (prop === 'setLanguage') return setLanguage;
    if (prop === 'addToCart') return addToCart;
    if (prop === 'clearCart') return clearCart;
    if (prop === 'cartTotal') {
      if (target.payment && target.payment.amount) {
        return target.payment.amount;
      }
      if (target.cart && target.cart.length > 0) {
        return target.cart.reduce((sum, item) => sum + (item.price * (item.quantity || 1)), 0);
      }
      return 125000;
    }
    return target[prop];
  },

  set(target, prop, value) {
    const oldValue = target[prop];
    if (oldValue === value && typeof value !== 'object') {
      return true;
    }

    target[prop] = value;

    // Side-effects for core UI state
    if (prop === 'lang') {
      target.dir = (value === 'en') ? 'ltr' : 'rtl';
      if (typeof document !== 'undefined') {
        document.documentElement.lang = value;
        document.documentElement.dir = target.dir;
      }
    }

    // Micro-update: dispatch to subscribers for this specific key only (< 1ms target)
    if (subscribers.has(prop)) {
      const callbacks = subscribers.get(prop);
      for (const cb of callbacks) {
        try {
          cb(value, oldValue);
        } catch (err) {
          console.error(`[Store] Subscriber error for property "${String(prop)}":`, err);
        }
      }
    }

    // Global listeners
    for (const gcb of globalSubscribers) {
      try {
        gcb(prop, value, oldValue);
      } catch (err) {
        console.error('[Store] Global subscriber error:', err);
      }
    }

    return true;
  }
});

/**
 * Subscribe to changes on a specific store key
 * @param {string} prop - The state property name
 * @param {(newVal: any, oldVal: any) => void} callback
 * @returns {() => void} Unsubscribe function
 */
export function subscribe(prop, callback) {
  if (!subscribers.has(prop)) {
    subscribers.set(prop, new Set());
  }
  subscribers.get(prop).add(callback);
  return () => {
    const list = subscribers.get(prop);
    if (list) list.delete(callback);
  };
}

/**
 * Subscribe to all state mutations
 * @param {(prop: string, newVal: any, oldVal: any) => void} callback
 * @returns {() => void}
 */
export function subscribeAll(callback) {
  globalSubscribers.add(callback);
  return () => globalSubscribers.delete(callback);
}

/**
 * Translate a key into the active language dictionary
 * @param {string} key
 * @param {string} [overrideLang]
 * @returns {string}
 */
export function t(key, overrideLang = null) {
  const lang = overrideLang || store.lang || 'fa';
  const dict = DICTIONARIES[lang] || DICTIONARIES.fa;
  return dict[key] || DICTIONARIES.fa[key] || key;
}

/**
 * Instant in-memory language switch
 * @param {'fa'|'en'|'ar'} lang
 */
export function setLanguage(lang) {
  if (DICTIONARIES[lang]) {
    store.lang = lang;
  }
}

export function syncProductsFromApi(apiProducts) {
  if (!Array.isArray(apiProducts) || apiProducts.length === 0) return;

  const normalized = apiProducts.map((p) => ({
    id: p.id,
    productId: p.id,
    product_code: p.product_code,
    name_fa: p.name_fa,
    name_en: p.name_en,
    name_ar: p.name_ar || p.name_en || p.name_fa,
    nameKey: p.nameKey || null,
    category: p.category || 'womens_health',
    indication_fa: p.indication_fa || '',
    price: Number(p.price) || 0,
    stock: Number(p.stock ?? p.total_stock ?? 0),
    slotId: p.slot_id || p.slotId || null,
    slot_id: p.slot_id || p.slotId || null,
    slot_code: p.slot_code || '',
    is_bestseller: p.is_bestseller ? 1 : 0,
    img: p.image_url || 'assets/products-webp/my_lady_pad.webp',
    img2: p.image_url_2 || ''
  }));

  const grouped = {
    womens_health: [],
    sexual_health: [],
    compounded: []
  };

  for (const item of normalized) {
    if (!grouped[item.category]) {
      grouped[item.category] = [];
    }
    grouped[item.category].push(item);
  }

  const best = normalized.filter(p => p.is_bestseller === 1).slice(0, 3);
  store.allProducts = normalized;
  store.catalogProducts = grouped;
  store.bestSellers = best.length >= 3 ? best : normalized.slice(0, 3);
}

/**
 * Add product to cart & configure payment parameters for single-item checkout
 * @param {object} product
 */
export function addToCart(product) {
  if (!product) return;
  const existingIndex = store.cart.findIndex(i => i.id === product.id);
  const updatedCart = [...store.cart];
  if (existingIndex > -1) {
    updatedCart[existingIndex] = {
      ...updatedCart[existingIndex],
      quantity: (updatedCart[existingIndex].quantity || 1) + 1
    };
  } else {
    updatedCart.push({ ...product, quantity: 1 });
  }
  store.cart = updatedCart;

  // Single-item purchase flow configuration
  store.payment = {
    amount: product.price,
    items: [{
      id: product.id,
      productId: product.id,
      nameKey: product.nameKey || null,
      name_fa: product.name_fa || null,
      price: product.price,
      slotId: product.slot_id || product.slotId
    }],
    countdown: 59,
    status: 'waiting_card',
    orderId: 'ORD-' + Math.floor(1000 + Math.random() * 9000)
  };
}

/**
 * Reset cart and payment parameters back to idle
 */
export function clearCart() {
  store.cart = [];
  store.payment = {
    amount: 0,
    items: [],
    countdown: 60,
    status: 'idle',
    orderId: null
  };
}
