/**
 * Clinical Pharmacy Kiosk Database (SQLite / node:sqlite)
 * Implements: Products, Slots, Immutable Transaction Lifecycle, Cryptographic Inventory Logs, and System Errors (E001-E010).
 */

'use strict';

const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

let DatabaseSync = null;
try {
  DatabaseSync = require('node:sqlite').DatabaseSync;
} catch {
  // Graceful fallback
}

const DB_FILE_PATH = path.join(__dirname, 'pharmacy_kiosk.db');

class PharmacyDatabase {
  constructor() {
    this.db = null;
    this.memoryStore = null;
  }

  //! راه اندازی دیتابیس با سه سطح fallback 
  init(forceReset = false) {
    if (forceReset && fs.existsSync(DB_FILE_PATH)) {
      try {
        fs.unlinkSync(DB_FILE_PATH);
      } catch { }
    }

    if (DatabaseSync) {
      try {
        this.db = new DatabaseSync(DB_FILE_PATH);
        this._setupSchema();
        this._seedIfEmpty();
        return;
      } catch (err) {
        console.warn('[Database] Disk DB error, falling back to in-memory:', err.message);
        try {
          this.db = new DatabaseSync(':memory:');
          this._setupSchema();
          this._seedIfEmpty();
          return;
        } catch { }
      }
    }

    this._setupMemoryFallback();
  }

  //! ساخت جداول
  _setupSchema() {
    // Migrate legacy 1:1 schema or pre-pack-dual-image schema cleanly
    const slotsTable = this.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='slots'").get();
    const prodCols = slotsTable ? this.db.prepare("PRAGMA table_info(products)").all() : [];
    const hasImg2 = prodCols.some(c => c.name === 'image_url_2');
    if (!slotsTable || !hasImg2) {
      this.db.exec(`
        DROP TABLE IF EXISTS slots;
        DROP TABLE IF EXISTS products;
        DROP TABLE IF EXISTS categories;
        DROP TABLE IF EXISTS transactions;
        DROP TABLE IF EXISTS inventory_audit_logs;
        DROP TABLE IF EXISTS system_errors;
        DROP TABLE IF EXISTS wp_sync_logs;
      `);
    }

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS categories (
        id TEXT PRIMARY KEY,
        name_fa TEXT NOT NULL,
        name_en TEXT NOT NULL,
        name_ar TEXT NOT NULL DEFAULT '',
        icon TEXT NOT NULL,
        accent_color TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY,
        product_code TEXT UNIQUE NOT NULL,
        name_fa TEXT NOT NULL,
        name_en TEXT NOT NULL,
        name_ar TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL,
        sub_category_fa TEXT NOT NULL,
        indication_fa TEXT NOT NULL,
        ingredients_fa TEXT NOT NULL,
        price INTEGER NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        is_sensitive INTEGER NOT NULL DEFAULT 0,
        is_bestseller INTEGER NOT NULL DEFAULT 0,
        image_key TEXT NOT NULL,
        image_url TEXT NOT NULL DEFAULT '',
        image_url_2 TEXT NOT NULL DEFAULT '',
        cross_sell_id INTEGER,
        cross_sell_title_fa TEXT,
        cross_sell_reason_fa TEXT,
        wp_id INTEGER DEFAULT NULL,
        last_synced_at TEXT DEFAULT NULL
      );

      CREATE TABLE IF NOT EXISTS slots (
        slot_id INTEGER PRIMARY KEY,
        slot_code TEXT UNIQUE NOT NULL,
        product_id INTEGER NOT NULL,
        stock INTEGER NOT NULL,
        max_capacity INTEGER NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        FOREIGN KEY (product_id) REFERENCES products(id)
      );

      CREATE TABLE IF NOT EXISTS transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        trx_code TEXT UNIQUE NOT NULL,
        product_id INTEGER,
        slot_id INTEGER,
        amount INTEGER NOT NULL,
        status TEXT NOT NULL, -- CREATED, SELECTED, WAITING_PAYMENT, DISPENSED, FAILED, REFUND_PENDING, CLOSED
        payment_method TEXT,
        module TEXT NOT NULL DEFAULT 'TRX', -- TRX, PAY, DSP
        error_code TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS inventory_audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slot_id INTEGER NOT NULL,
        product_id INTEGER NOT NULL,
        old_stock INTEGER NOT NULL,
        new_stock INTEGER NOT NULL,
        delta INTEGER NOT NULL,
        changed_by TEXT NOT NULL,
        hash_signature TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS system_errors (
        code TEXT PRIMARY KEY,
        title_fa TEXT NOT NULL,
        severity TEXT NOT NULL, -- High, Medium, Low
        is_active INTEGER NOT NULL DEFAULT 0,
        description_fa TEXT NOT NULL,
        last_triggered_at TEXT,
        resolved_at TEXT
      );

      CREATE TABLE IF NOT EXISTS wp_sync_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sync_type TEXT NOT NULL, -- SCHEDULED_5MIN, MANUAL, STOCK_PUSH
        status TEXT NOT NULL, -- SUCCESS, FAILED
        products_count INTEGER DEFAULT 0,
        details TEXT,
        created_at TEXT NOT NULL
      );
    `);
  }


  _seedIfEmpty() {
    const slotCount = this.db.prepare('SELECT COUNT(*) AS cnt FROM slots').get()?.cnt || 0;
    const prodCount = this.db.prepare('SELECT COUNT(*) AS cnt FROM products').get()?.cnt || 0;
    if (slotCount === 0 || prodCount === 0) {
      this._seedData();
    }
  }

  //! داده ی اولیه
  _seedData() {
    // 3 Main Kiosk Categories matching UI
    const categories = [
      { id: 'womens_health', name_fa: 'سلامت بانوان', name_en: "Women's Health", name_ar: 'صحة المرأة', icon: 'womens_health', accent_color: '#C43D80' },
      { id: 'sexual_health', name_fa: 'سلامت جنسی', name_en: 'Sexual Health', name_ar: 'الصحة الجنسية', icon: 'sexual_health', accent_color: '#532B8C' },
      { id: 'compounded', name_fa: 'پک‌های ترکیبی', name_en: 'Compound Packs', name_ar: 'الباقات المركبة', icon: 'compounded', accent_color: '#7C4DBF' }
    ];

    const insCat = this.db.prepare('INSERT OR REPLACE INTO categories (id, name_fa, name_en, name_ar, icon, accent_color) VALUES (?, ?, ?, ?, ?, ?)');
    for (const c of categories) {
      insCat.run(c.id, c.name_fa, c.name_en, c.name_ar, c.icon, c.accent_color);
    }

    // 10 Products (7 Individual Items + 3 Compound Packs) across 19 Physical Slots (340 Total Capacity)
    const products = [
      {
        id: 1,
        product_code: 'PR-101',
        name_fa: 'نوار بهداشتی مای‌لیدی (My Lady)',
        name_en: 'My Lady Pad',
        name_ar: 'فوط صحية ماي ليدي (My Lady)',
        category: 'womens_health',
        sub_category_fa: 'سلامت بانوان',
        indication_fa: 'نوار بهداشتی نرم و ضدحساسیت مای‌لیدی با قدرت جذب بالا مناسب استفاده روزمره و شبانه',
        ingredients_fa: 'الیاف پنبه‌ای نرم، لایه جاذب سلولزی، بدون عطر',
        price: 85000,
        is_sensitive: 0,
        is_bestseller: 1,
        image_key: 'my-lady-pad',
        image_url: 'assets/products-webp/my_lady_pad.webp',
        image_url_2: '',
        cross_sell_id: 2,
        cross_sell_title_fa: 'پد روزانه پنتی‌لاینر (Pantyliner)',
        cross_sell_reason_fa: 'مکمل بهداشتی روزمره بانوان'
      },
      {
        id: 2,
        product_code: 'PR-102',
        name_fa: 'پد روزانه پنتی‌لاینر (Pantyliner)',
        name_en: 'Pantyliner',
        name_ar: 'فوط يومية (Pantyliner)',
        category: 'womens_health',
        sub_category_fa: 'سلامت بانوان',
        indication_fa: 'پد روزانه فوق نازک و تنفس‌پذیر Pantyliner برای حفظ پاکیزگی و طراوت در طول روز',
        ingredients_fa: 'روکش کتان لطیف، لایه تنفسی ضدتعریق',
        price: 65000,
        is_sensitive: 0,
        is_bestseller: 0,
        image_key: 'pantyliner',
        image_url: 'assets/products-webp/pantyliner.webp',
        image_url_2: '',
        cross_sell_id: 9,
        cross_sell_title_fa: 'پک روزانه بانوان (My Lady + Pantyliner)',
        cross_sell_reason_fa: 'هر دو محصول در یک بسته اقتصادی'
      },
      {
        id: 3,
        product_code: 'PR-103',
        name_fa: 'کاپ قاعدگی (Menstrual Cup)',
        name_en: 'Menstrual Cup',
        name_ar: 'كأس الحيض (Menstrual Cup)',
        category: 'womens_health',
        sub_category_fa: 'سلامت بانوان',
        indication_fa: 'کاپ قاعدگی Menstrual Cup ساخته شده از سیلیکون پزشکی ۱۰۰٪ ضدحساسیت',
        ingredients_fa: 'سیلیکون گرید پزشکی (Medical Grade Silicone)، فاقد BPA و لاتکس',
        price: 290000,
        is_sensitive: 0,
        is_bestseller: 0,
        image_key: 'menstrual-cup',
        image_url: 'assets/products-webp/menstrual_cup.webp',
        image_url_2: '',
        cross_sell_id: 2,
        cross_sell_title_fa: 'پد روزانه پنتی‌لاینر (Pantyliner)',
        cross_sell_reason_fa: 'اطمینان بیشتر در روزهای اول دوره'
      },
      {
        id: 4,
        product_code: 'PR-201',
        name_fa: 'ژل احساس ایموشن (Emotion Gel)',
        name_en: 'Emotion Gel',
        name_ar: 'جل إيموشن (Emotion Gel)',
        category: 'sexual_health',
        sub_category_fa: 'سلامت جنسی',
        indication_fa: 'ژل روان‌کننده Emotion Gel بر پایه آب، سازگار با لاتکس و بدون ایجاد حساسیت',
        ingredients_fa: 'آب دیونیزه، گلیسیرین دارویی، عصاره مرطوب‌کننده ملایم',
        price: 115000,
        is_sensitive: 1,
        is_bestseller: 1,
        image_key: 'emotion-gel',
        image_url: 'assets/products-webp/emotion_gel.webp',
        image_url_2: '',
        cross_sell_id: 7,
        cross_sell_title_fa: 'کاندوم کدکس ۳ عددی (Kodex 3x)',
        cross_sell_reason_fa: 'همراهی ایده‌آل برای راحتی بیشتر'
      },
      {
        id: 5,
        product_code: 'PR-202',
        name_fa: 'اسپری تأخیری (Delay Spray)',
        name_en: 'Delay Spray',
        name_ar: 'بخاخ مؤخر (Delay Spray)',
        category: 'sexual_health',
        sub_category_fa: 'سلامت جنسی',
        indication_fa: 'اسپری تأخیری Delay Spray با فرمولاسیون ملایم و استاندارد جهت بهبود کیفیت رابطه',
        ingredients_fa: 'لیدوکائین ۱۰٪ استاندارد، ویتامین E، حلال ملایم پوستی',
        price: 165000,
        is_sensitive: 1,
        is_bestseller: 0,
        image_key: 'delay-spray',
        image_url: 'assets/products-webp/delay_spray.webp',
        image_url_2: '',
        cross_sell_id: 6,
        cross_sell_title_fa: 'کاندوم کدکس ۱۲ عددی (Kodex 12x)',
        cross_sell_reason_fa: 'ترکیب کامل ایمنی و ماندگاری'
      },
      {
        id: 6,
        product_code: 'PR-203',
        name_fa: 'کاندوم کدکس ۱۲ عددی (Kodex 12x)',
        name_en: 'Kodex 12x',
        name_ar: 'واقي ذكري كودكس ١٢ قطعة (Kodex 12x)',
        category: 'sexual_health',
        sub_category_fa: 'سلامت جنسی',
        indication_fa: 'بسته اقتصادی ۱۲ عددی کاندوم Kodex لاتکس طبیعی با روان‌کننده و مخزن ایمن',
        ingredients_fa: 'لاتکس ۱۰۰٪ طبیعی تست‌شده الکترونیکی، لوبریکانت سیلیکونی',
        price: 145000,
        is_sensitive: 1,
        is_bestseller: 1,
        image_key: 'kodex-12x',
        image_url: 'assets/products-webp/kodex_12x.webp',
        image_url_2: '',
        cross_sell_id: 4,
        cross_sell_title_fa: 'ژل احساس ایموشن (Emotion Gel)',
        cross_sell_reason_fa: 'افزایش لطافت و راحتی رابطه'
      },
      {
        id: 7,
        product_code: 'PR-204',
        name_fa: 'کاندوم کدکس ۳ عددی (Kodex 3x)',
        name_en: 'Kodex 3x',
        name_ar: 'واقي ذكري كودكس ٣ قطع (Kodex 3x)',
        category: 'sexual_health',
        sub_category_fa: 'سلامت جنسی',
        indication_fa: 'بسته ۳ عددی کاندوم کلاسیک Kodex با استاندارد ایمنی و لطافت بالا',
        ingredients_fa: 'لاتکس طبیعی با کیفیت بالا، لوبریکانت پزشکی',
        price: 55000,
        is_sensitive: 1,
        is_bestseller: 0,
        image_key: 'kodex-3x',
        image_url: 'assets/products-webp/kodex_3x.webp',
        image_url_2: '',
        cross_sell_id: 4,
        cross_sell_title_fa: 'ژل احساس ایموشن (Emotion Gel)',
        cross_sell_reason_fa: 'پیشنهاد ویژه در کنار پک ۳ عددی'
      },
      {
        id: 8,
        product_code: 'PK-301',
        name_fa: 'پک صمیمی (Emotion Gel + Kodex 3x)',
        name_en: 'Intimate Pleasure Pack (Emotion Gel + Kodex 3x)',
        name_ar: 'باقة المتعة الحميمة (Emotion Gel + Kodex 3x)',
        category: 'compounded',
        sub_category_fa: 'پک‌های ترکیبی',
        indication_fa: 'شامل: ژل احساس (Emotion Gel) + کاندوم کدکس ۳ عددی (Kodex 3x)',
        ingredients_fa: 'Emotion Gel + Kodex 3x',
        price: 155000,
        is_sensitive: 1,
        is_bestseller: 0,
        image_key: 'pack-intimate',
        image_url: 'assets/products-webp/emotion_gel.webp',
        image_url_2: 'assets/products-webp/kodex_3x.webp',
        cross_sell_id: 10,
        cross_sell_title_fa: 'پک دوام رابطه (Delay Spray + Kodex 12x)',
        cross_sell_reason_fa: 'نسخه کامل‌تر با اسپری تأخیری و بسته ۱۲ عددی'
      },
      {
        id: 9,
        product_code: 'PK-302',
        name_fa: 'پک مراقبت بانوان (My Lady Pad + Pantyliner)',
        name_en: 'Daily Feminine Care Pack (My Lady Pad + Pantyliner)',
        name_ar: 'باقة العناية اليومية (My Lady Pad + Pantyliner)',
        category: 'compounded',
        sub_category_fa: 'پک‌های ترکیبی',
        indication_fa: 'مراقبت و بهداشت روزانه بانوان — شامل: نوار بهداشتی (My Lady Pad) + پد روزانه (Pantyliner)',
        ingredients_fa: 'My Lady Pad + Pantyliner',
        price: 135000,
        is_sensitive: 0,
        is_bestseller: 0,
        image_key: 'pack-feminine',
        image_url: 'assets/products-webp/my_lady_pad.webp',
        image_url_2: 'assets/products-webp/pantyliner.webp',
        cross_sell_id: 3,
        cross_sell_title_fa: 'کاپ قاعدگی (Menstrual Cup)',
        cross_sell_reason_fa: 'مکمل مراقبت بهداشتی بانوان'
      },
      {
        id: 10,
        product_code: 'PK-303',
        name_fa: 'پک دوام رابطه (Delay Spray + Kodex 12x)',
        name_en: 'Extended Pleasure Pack (Delay Spray + Kodex 12x)',
        name_ar: 'باقة الأداء المتكامل (Delay Spray + Kodex 12x)',
        category: 'compounded',
        sub_category_fa: 'پک‌های ترکیبی',
        indication_fa: 'یک پک کامل‌تر برای بهبود تجربه رابطه — شامل: اسپری تأخیری (Delay Spray) + کاندوم کدکس ۱۲ عددی (Kodex 12x)',
        ingredients_fa: 'Delay Spray + Kodex 12x',
        price: 285000,
        is_sensitive: 1,
        is_bestseller: 0,
        image_key: 'pack-extended',
        image_url: 'assets/products-webp/delay_spray.webp',
        image_url_2: 'assets/products-webp/kodex_12x.webp',
        cross_sell_id: 4,
        cross_sell_title_fa: 'ژل احساس ایموشن (Emotion Gel)',
        cross_sell_reason_fa: 'افزایش لطافت در کنار پک کامل'
      }
    ];

    const insProd = this.db.prepare(`
      INSERT INTO products (
        id, product_code, name_fa, name_en, name_ar, category, sub_category_fa,
        indication_fa, ingredients_fa, price, is_active, is_sensitive, is_bestseller,
        image_key, image_url, image_url_2, cross_sell_id, cross_sell_title_fa, cross_sell_reason_fa
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const p of products) {
      insProd.run(
        p.id, p.product_code, p.name_fa, p.name_en, p.name_ar, p.category, p.sub_category_fa,
        p.indication_fa, p.ingredients_fa, p.price, 1, p.is_sensitive || 0, p.is_bestseller || 0,
        p.image_key, p.image_url, p.image_url_2 || '', p.cross_sell_id, p.cross_sell_title_fa, p.cross_sell_reason_fa
      );
    }

    // 19 Physical Slots: 15 x 20-cap + 4 x 10-cap = 340 total capacity/stock
    // 7 items x 2 slots (14) + 3 packs x 1 slot (3) + 2 extra slots (My Lady Pad & Kodex 12x) = 19 slots
    const slots = [
      { slot_id: 1, slot_code: 'R01', product_id: 1, max_capacity: 20, stock: 20 },
      { slot_id: 2, slot_code: 'R02', product_id: 1, max_capacity: 20, stock: 20 },
      { slot_id: 3, slot_code: 'R03', product_id: 1, max_capacity: 20, stock: 20 },
      { slot_id: 4, slot_code: 'R04', product_id: 2, max_capacity: 20, stock: 20 },
      { slot_id: 5, slot_code: 'R05', product_id: 2, max_capacity: 20, stock: 20 },
      { slot_id: 6, slot_code: 'R06', product_id: 3, max_capacity: 20, stock: 20 },
      { slot_id: 7, slot_code: 'R07', product_id: 4, max_capacity: 20, stock: 20 },
      { slot_id: 8, slot_code: 'R08', product_id: 4, max_capacity: 20, stock: 20 },
      { slot_id: 9, slot_code: 'R09', product_id: 5, max_capacity: 20, stock: 20 },
      { slot_id: 10, slot_code: 'R10', product_id: 5, max_capacity: 20, stock: 20 },
      { slot_id: 11, slot_code: 'R11', product_id: 6, max_capacity: 20, stock: 20 },
      { slot_id: 12, slot_code: 'R12', product_id: 6, max_capacity: 20, stock: 20 },
      { slot_id: 13, slot_code: 'R13', product_id: 6, max_capacity: 20, stock: 20 },
      { slot_id: 14, slot_code: 'R14', product_id: 7, max_capacity: 20, stock: 20 },
      { slot_id: 15, slot_code: 'R15', product_id: 7, max_capacity: 20, stock: 20 },
      { slot_id: 16, slot_code: 'R16', product_id: 3, max_capacity: 10, stock: 10 },
      { slot_id: 17, slot_code: 'R17', product_id: 8, max_capacity: 10, stock: 10 },
      { slot_id: 18, slot_code: 'R18', product_id: 9, max_capacity: 10, stock: 10 },
      { slot_id: 19, slot_code: 'R19', product_id: 10, max_capacity: 10, stock: 10 }
    ];

    const insSlot = this.db.prepare(`
      INSERT INTO slots (slot_id, slot_code, product_id, stock, max_capacity, is_active)
      VALUES (?, ?, ?, ?, ?, 1)
    `);
    for (const s of slots) {
      insSlot.run(s.slot_id, s.slot_code, s.product_id, s.stock, s.max_capacity);
    }

    // 10 Standard System Error Codes (E001 - E010)
    const errors = [
      { code: 'E001', title_fa: 'خطای خط ارتباط سریال با میکروکنترلر', severity: 'High', description_fa: 'عدم دریافت پاسخ PING یا CRC نامعتبر از برد ATmega' },
      { code: 'E002', title_fa: 'خطای سنسور مادون قرمز سقوط کالا (Drop Sensor)', severity: 'High', description_fa: 'پرتو مادون قرمز سقوط کالا در موعد مقرر قطع نشد (کالا گیر کرده)' },
      { code: 'E003', title_fa: 'اضافه بار مکانیکی / گیرپاژ موتور اسپیرال', severity: 'High', description_fa: 'جریان مصرفی درایور موتور فراتر از حد مجاز ۱.۵ آمپر رفت' },
      { code: 'E004', title_fa: 'سنسور دمای یخچال و زنجیره سرمایش', severity: 'Medium', description_fa: 'دمای محفظه خارج از بازه استاندارد ۲ تا ۸ درجه سانتی‌گراد است' },
      { code: 'E005', title_fa: 'خطای ارتباطی پوز بانکی شاپرک (POS)', severity: 'High', description_fa: 'پاسخ تاییدیه تراکنش از درگاه پرداخت بانکی دریافت نشد' },
      { code: 'E006', title_fa: 'خطای میکرو سوئیچ درب فیزیکی تحویل کالا', severity: 'Medium', description_fa: 'درب خروجی کالا پس از تحویل توسط مشتری به صورت کامل بسته نشد' },
      { code: 'E007', title_fa: 'اتمام رول کاغذ چاپگر رسید حرارتی', severity: 'Low', description_fa: 'سنسور پایان کاغذ فعال شد؛ فاکتور دیجیتال QR همچنان فعال است' },
      { code: 'E008', title_fa: 'قطع ارتباط شبکه ابری و سامانه مرکزی', severity: 'Medium', description_fa: 'عدم ارسال بسته همگام‌سازی به سرور مرکزی در بازه مجاز ۵ دقیقه' },
      { code: 'E009', title_fa: 'اتمام موجودی فیزیکی اسلات تعریف شده', severity: 'Low', description_fa: 'موجودی انبار اسلات به صفر رسید و از فهرست سفارش خارج شد' },
      { code: 'E010', title_fa: 'نوسان ولتاژ ورودی منبع تغذیه دستگاه', severity: 'High', description_fa: 'ولتاژ ورودی منبع تغذیه ۱۲ ولت به زیر ۱۰.۵ ولت کاهش یافت' }
    ];

    const insErr = this.db.prepare('INSERT INTO system_errors VALUES (?, ?, ?, 0, ?, NULL, NULL)');
    for (const e of errors) {
      insErr.run(e.code, e.title_fa, e.severity, e.description_fa);
    }

    // Seed realistic initial transactions aligned with 10 products & 19 slots
    const sampleTrx = [
      { code: 'TX-88213', prod: 1, slot: 1, amt: 85000, status: 'DISPENSED', pay: 'کارت', module: 'DSP', err: null, time: '14:32' },
      { code: 'TX-88212', prod: 6, slot: 11, amt: 145000, status: 'DISPENSED', pay: 'QR', module: 'DSP', err: null, time: '14:05' },
      { code: 'TX-88211', prod: 8, slot: 17, amt: 155000, status: 'DISPENSED', pay: 'کارت', module: 'DSP', err: null, time: '13:48' },
      { code: 'TX-88210', prod: 4, slot: 7, amt: 115000, status: 'DISPENSED', pay: 'کارت', module: 'DSP', err: null, time: '13:20' },
      { code: 'TX-88209', prod: 2, slot: 4, amt: 65000, status: 'DISPENSED', pay: 'کارت', module: 'DSP', err: null, time: '12:59' },
      { code: 'TX-88208', prod: 7, slot: 14, amt: 55000, status: 'FAILED', pay: 'QR', module: 'DSP', err: 'E002', time: '12:41' },
      { code: 'TX-88207', prod: 3, slot: 6, amt: 290000, status: 'DISPENSED', pay: 'کارت', module: 'DSP', err: null, time: '11:17' },
      { code: 'TX-88206', prod: 5, slot: 9, amt: 165000, status: 'DISPENSED', pay: 'کارت', module: 'DSP', err: null, time: '10:02' },
      { code: 'TX-88205', prod: 9, slot: 18, amt: 135000, status: 'FAILED', pay: 'QR', module: 'TRX', err: 'USER_CANCELLED', time: '09:34' }
    ];

    const insTrx = this.db.prepare(`
      INSERT INTO transactions (
        trx_code, product_id, slot_id, amount, status, payment_method, module, error_code, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const t of sampleTrx) {
      const today = new Date().toISOString().split('T')[0];
      const isoTime = `${today}T${t.time}:00.000Z`;
      insTrx.run(t.code, t.prod, t.slot, t.amt, t.status, t.pay, t.module, t.err, isoTime, isoTime);
    }
  }

  _setupMemoryFallback() {
    this.memoryStore = {
      categories: [
        { id: 'womens_health', name_fa: 'سلامت بانوان', name_en: "Women's Health", name_ar: 'صحة المرأة', icon: 'womens_health', accent_color: '#C43D80' },
        { id: 'sexual_health', name_fa: 'سلامت جنسی', name_en: 'Sexual Health', name_ar: 'الصحة الجنسية', icon: 'sexual_health', accent_color: '#532B8C' },
        { id: 'compounded', name_fa: 'پک‌های ترکیبی', name_en: 'Compound Packs', name_ar: 'الباقات المركبة', icon: 'compounded', accent_color: '#7C4DBF' }
      ],
      products: [],
      slots: [],
      transactions: [],
      auditLogs: [],
      systemErrors: []
    };
  }

  // --- Products, Slots & Categories API ---

  getCategories() {
    if (this.db) {
      return this.db.prepare('SELECT * FROM categories').all();
    }
    return this.memoryStore.categories;
  }

  //! خواندن اسلات های محصول

  _hydrateProductRow(p) {
    if (!p) return null;
    const productSlots = this.db
      ? this.db.prepare('SELECT slot_id, slot_code, product_id, stock, max_capacity, is_active FROM slots WHERE product_id = ? ORDER BY slot_id ASC').all(p.id)
      : (this.memoryStore.slots || []).filter(s => s.product_id === p.id);

    const activeSlots = productSlots.filter(s => s.is_active);
    const totalStock = activeSlots.reduce((sum, s) => sum + (s.stock || 0), 0);
    const totalCapacity = productSlots.reduce((sum, s) => sum + (s.max_capacity || 0), 0);
    const nextSlot = activeSlots.find(s => s.stock > 0) || productSlots[0] || null;

    return {
      ...p,
      stock: totalStock,
      total_stock: totalStock,
      max_capacity: totalCapacity,
      slot_count: productSlots.length,
      slot_id: nextSlot ? nextSlot.slot_id : null,
      slot_code: nextSlot ? nextSlot.slot_code : '',
      slots: productSlots
    };
  }

  //! محصولات فعال
  getProducts(category = 'all') {
    if (this.db) {
      const rows = (category && category !== 'all')
        ? this.db.prepare('SELECT * FROM products WHERE category = ? AND is_active = 1 ORDER BY id ASC').all(category)
        : this.db.prepare('SELECT * FROM products WHERE is_active = 1 ORDER BY id ASC').all();
      return rows.map(r => this._hydrateProductRow(r));
    }
    const list = (category && category !== 'all')
      ? this.memoryStore.products.filter(p => p.category === category)
      : this.memoryStore.products;
    return list.map(p => this._hydrateProductRow(p));
  }

  // Alias for backward compatibility
  getMedicines(category = 'all') {
    return this.getProducts(category);
  }


  getProductById(id) {
    if (!id) return null;
    if (this.db) {
      const row = this.db.prepare('SELECT * FROM products WHERE id = ?').get(id);
      return this._hydrateProductRow(row);
    }
    const found = this.memoryStore.products.find(p => p.id === id);
    return this._hydrateProductRow(found);
  }

  getSlots() {
    if (this.db) {
      return this.db.prepare(`
        SELECT s.*, p.product_code, p.name_fa, p.name_en, p.name_ar, p.category, p.price, p.image_url, p.image_key
        FROM slots s
        JOIN products p ON p.id = s.product_id
        ORDER BY s.slot_id ASC
      `).all();
    }
    return this.memoryStore.slots || [];
  }

  getSlotById(slotId) {
    if (this.db) {
      return this.db.prepare(`
        SELECT s.*, p.product_code, p.name_fa, p.name_en, p.name_ar, p.category, p.price, p.image_url, p.image_key
        FROM slots s
        JOIN products p ON p.id = s.product_id
        WHERE s.slot_id = ?
      `).get(slotId);
    }
    return (this.memoryStore.slots || []).find(s => s.slot_id === slotId) || null;
  }

  getProductBySlot(slotId) {
    if (!slotId) return null;
    if (this.db) {
      const row = this.db.prepare(`
        SELECT p.*, s.slot_id, s.slot_code, s.stock, s.max_capacity, s.is_active AS slot_is_active
        FROM slots s
        JOIN products p ON p.id = s.product_id
        WHERE s.slot_id = ?
      `).get(slotId);
      if (!row) return null;
      const totalStockRow = this.db.prepare('SELECT COALESCE(SUM(stock), 0) AS total FROM slots WHERE product_id = ? AND is_active = 1').get(row.id);
      return {
        ...row,
        total_stock: totalStockRow ? totalStockRow.total : row.stock
      };
    }
    const slot = (this.memoryStore.slots || []).find(s => s.slot_id === slotId);
    if (!slot) return null;
    const prod = this.memoryStore.products.find(p => p.id === slot.product_id);
    if (!prod) return null;
    return {
      ...prod,
      slot_id: slot.slot_id,
      slot_code: slot.slot_code,
      stock: slot.stock,
      max_capacity: slot.max_capacity
    };
  }

  findAvailableSlotForProduct(productId) {
    if (!productId) return null;
    if (this.db) {
      return this.db.prepare(`
        SELECT * FROM slots
        WHERE product_id = ? AND is_active = 1 AND stock > 0
        ORDER BY slot_id ASC
        LIMIT 1
      `).get(productId) || null;
    }
    return (this.memoryStore.slots || []).find(s => s.product_id === productId && s.is_active && s.stock > 0) || null;
  }

  // --- Transactions API ---

  createTransaction(arg1, arg2, arg3, arg4 = 'POS') {
    let trxCode, productId, slotId, amount, paymentMethod;
    if (typeof arg1 === 'string' && arg1.startsWith('TRX')) {
      trxCode = arg1;
      productId = arg2;
      slotId = arg3;
      amount = arg4;
      paymentMethod = 'POS';
    } else {
      productId = arg1;
      slotId = arg2;
      amount = arg3;
      paymentMethod = arg4 || 'POS';
      trxCode = 'TRX-' + new Date().getFullYear() + '-' + Math.floor(10000 + Math.random() * 90000);
    }
    const now = new Date().toISOString();
    if (this.db) {
      this.db.prepare(`
        INSERT INTO transactions (trx_code, product_id, slot_id, amount, status, payment_method, module, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'SELECTED', ?, 'TRX', ?, ?)
      `).run(trxCode, productId, slotId, amount, paymentMethod, now, now);
      return this.getTransaction(trxCode);
    }
    const item = {
      id: this.memoryStore.transactions.length + 1,
      trx_code: trxCode,
      product_id: productId,
      slot_id: slotId,
      amount,
      status: 'SELECTED',
      payment_method: paymentMethod,
      module: 'TRX',
      error_code: null,
      created_at: now,
      updated_at: now
    };
    this.memoryStore.transactions.unshift(item);
    return item;
  }

  updateTransactionStatus(trxCode, status, opt = {}, err = null) {
    let moduleName = 'TRX';
    let errorCode = null;
    let paymentMethod = null;

    if (typeof opt === 'string') {
      moduleName = opt;
      errorCode = err;
    } else if (opt && typeof opt === 'object') {
      moduleName = opt.module || 'TRX';
      errorCode = opt.errorCode || null;
      paymentMethod = opt.paymentMethod || null;
    }

    const now = new Date().toISOString();
    if (this.db) {
      if (paymentMethod) {
        this.db.prepare(`
          UPDATE transactions
          SET status = ?, module = ?, error_code = COALESCE(?, error_code), payment_method = ?, updated_at = ?
          WHERE trx_code = ?
        `).run(status, moduleName, errorCode, paymentMethod, now, trxCode);
      } else {
        this.db.prepare(`
          UPDATE transactions
          SET status = ?, module = ?, error_code = COALESCE(?, error_code), updated_at = ?
          WHERE trx_code = ?
        `).run(status, moduleName, errorCode, now, trxCode);
      }
      return this.getTransaction(trxCode);
    }
    const t = this.memoryStore.transactions.find(x => x.trx_code === trxCode);
    if (t) {
      t.status = status;
      t.module = moduleName;
      if (errorCode) t.error_code = errorCode;
      if (paymentMethod) t.payment_method = paymentMethod;
      t.updated_at = now;
    }
    return t;
  }

  getTransaction(trxCode) {
    if (this.db) {
      return this.db.prepare('SELECT * FROM transactions WHERE trx_code = ?').get(trxCode);
    }
    return this.memoryStore.transactions.find(x => x.trx_code === trxCode);
  }

  getTransactions(filters = {}) {
    if (this.db) {
      let query = 'SELECT * FROM transactions';
      const params = [];
      const conditions = [];

      if (filters.status && filters.status !== 'ALL') {
        conditions.push('status = ?');
        params.push(filters.status);
      }
      if (filters.module && filters.module !== 'ALL') {
        conditions.push('module = ?');
        params.push(filters.module);
      }

      if (conditions.length > 0) {
        query += ' WHERE ' + conditions.join(' AND ');
      }
      query += ' ORDER BY id DESC LIMIT 100';
      return this.db.prepare(query).all(...params);
    }
    return this.memoryStore.transactions;
  }

  // --- Inventory & Audit Trail API ---

  adjustStock(slotId, delta, changedBy = 'operator') {
    return this.updateStock(slotId, delta, changedBy);
  }

  decrementStock(slotId) {
    const res = this.updateStock(slotId, -1, 'dispense_engine');
    return res ? res.newStock : null;
  }

  updateStock(slotId, delta, changedBy = 'operator') {
    const slotItem = this.getProductBySlot(slotId);
    if (!slotItem) return null;

    const oldStock = slotItem.stock;
    const maxCap = slotItem.max_capacity || 20;
    const newStock = Math.min(maxCap, Math.max(0, oldStock + delta));
    const now = new Date().toISOString();

    // Compute cryptographic SHA-256 hash
    const prevHash = this._getLatestAuditHash();
    const dataToHash = `${slotId}:${slotItem.id}:${oldStock}:${newStock}:${delta}:${changedBy}:${now}:${prevHash}`;
    const hashSignature = crypto.createHash('sha256').update(dataToHash).digest('hex');

    if (this.db) {
      this.db.prepare('UPDATE slots SET stock = ? WHERE slot_id = ?').run(newStock, slotId);
      this.db.prepare(`
        INSERT INTO inventory_audit_logs (slot_id, product_id, old_stock, new_stock, delta, changed_by, hash_signature, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(slotId, slotItem.id, oldStock, newStock, delta, changedBy, hashSignature, now);
    } else {
      const slotRef = (this.memoryStore.slots || []).find(s => s.slot_id === slotId);
      if (slotRef) slotRef.stock = newStock;
      this.memoryStore.auditLogs.unshift({
        id: this.memoryStore.auditLogs.length + 1,
        slot_id: slotId,
        product_id: slotItem.id,
        old_stock: oldStock,
        new_stock: newStock,
        delta,
        changed_by: changedBy,
        hash_signature: hashSignature,
        created_at: now
      });
    }

    return {
      slotId,
      slot_id: slotId,
      productId: slotItem.id,
      product_id: slotItem.id,
      oldStock,
      old_stock: oldStock,
      newStock,
      new_stock: newStock,
      delta,
      hash: hashSignature,
      hashSignature
    };
  }

  toggleSlotActive(slotId, isActive) {
    const val = isActive ? 1 : 0;
    if (this.db) {
      this.db.prepare('UPDATE slots SET is_active = ? WHERE slot_id = ?').run(val, slotId);
      return this.getSlotById(slotId);
    }
    const slot = (this.memoryStore.slots || []).find(s => s.slot_id === slotId);
    if (slot) slot.is_active = val;
    return slot || null;
  }

  restockAll() {
    if (this.db) {
      const slots = this.db.prepare('SELECT slot_id, product_id, stock, max_capacity FROM slots ORDER BY slot_id ASC').all();
      for (const s of slots) {
        const delta = s.max_capacity - s.stock;
        if (delta !== 0) {
          this.updateStock(s.slot_id, delta, 'admin_restock_all');
        }
      }
      return this.getProducts('all');
    }
    for (const s of (this.memoryStore.slots || [])) {
      s.stock = s.max_capacity;
    }
    return this.getProducts('all');
  }

  _getLatestAuditHash() {
    if (this.db) {
      const row = this.db.prepare('SELECT hash_signature FROM inventory_audit_logs ORDER BY id DESC LIMIT 1').get();
      return row ? row.hash_signature : '0000000000000000000000000000000000000000000000000000000000000000';
    }
    return (this.memoryStore.auditLogs[0] && this.memoryStore.auditLogs[0].hash_signature) || '0000000000000000000000000000000000000000000000000000000000000000';
  }

  getInventoryAuditLogs(limit = 50) {
    if (this.db) {
      return this.db.prepare(`
        SELECT l.*, p.name_fa AS product_name_fa, p.name_en AS product_name_en, p.product_code
        FROM inventory_audit_logs l
        LEFT JOIN products p ON l.product_id = p.id
        ORDER BY l.id DESC
        LIMIT ?
      `).all(limit);
    }
    return this.memoryStore.auditLogs.slice(0, limit);
  }

  // --- System Errors API ---

  getSystemErrors() {
    if (this.db) {
      return this.db.prepare('SELECT * FROM system_errors ORDER BY code ASC').all();
    }
    return this.memoryStore.systemErrors;
  }

  triggerSystemError(code) {
    return this.setSystemErrorActive(code, true);
  }

  resolveSystemError(code) {
    return this.setSystemErrorActive(code, false);
  }

  setSystemErrorActive(code, isActive) {
    const now = new Date().toISOString();
    if (this.db) {
      if (isActive) {
        this.db.prepare('UPDATE system_errors SET is_active = 1, last_triggered_at = ? WHERE code = ?').run(now, code);
      } else {
        this.db.prepare('UPDATE system_errors SET is_active = 0, resolved_at = ? WHERE code = ?').run(now, code);
      }
      return this.getSystemErrors();
    }
    const err = this.memoryStore.systemErrors.find(e => e.code === code);
    if (err) {
      err.is_active = isActive ? 1 : 0;
      if (isActive) err.last_triggered_at = now;
      else err.resolved_at = now;
    }
    return this.memoryStore.systemErrors;
  }

  // --- WordPress Inventory Synchronization API ---

  getProductByWpId(wpId) {
    if (!wpId) return null;
    if (this.db) {
      return this.db.prepare('SELECT * FROM products WHERE wp_id = ?').get(wpId);
    }
    return this.memoryStore.products.find(p => p.wp_id === wpId);
  }

  //! همگام سازی با وردپرس
  upsertWordPressProduct(wpProd) {
    const now = new Date().toISOString();
    if (this.db) {
      let existing = null;
      if (wpProd.wp_id) {
        existing = this.db.prepare('SELECT * FROM products WHERE wp_id = ?').get(wpProd.wp_id);
      }
      if (!existing && wpProd.slot_id) {
        const slotRow = this.db.prepare('SELECT product_id FROM slots WHERE slot_id = ?').get(wpProd.slot_id);
        if (slotRow) {
          existing = this.db.prepare('SELECT * FROM products WHERE id = ?').get(slotRow.product_id);
        }
      }
      if (!existing && wpProd.product_code) {
        existing = this.db.prepare('SELECT * FROM products WHERE product_code = ?').get(wpProd.product_code);
      }

      if (existing) {
        this.db.prepare(`
          UPDATE products SET
            wp_id = COALESCE(?, wp_id),
            name_fa = COALESCE(?, name_fa),
            name_en = COALESCE(?, name_en),
            price = COALESCE(?, price),
            is_active = COALESCE(?, is_active),
            last_synced_at = ?
          WHERE id = ?
        `).run(
          wpProd.wp_id || null,
          wpProd.name_fa || null,
          wpProd.name_en || null,
          wpProd.price !== undefined ? wpProd.price : null,
          wpProd.is_active !== undefined ? wpProd.is_active : null,
          now,
          existing.id
        );

        if (wpProd.stock !== undefined && wpProd.slot_id) {
          this.db.prepare('UPDATE slots SET stock = MIN(max_capacity, MAX(0, ?)) WHERE slot_id = ?').run(wpProd.stock, wpProd.slot_id);
        }
        return this.getProductById(existing.id);
      } else {
        const nextId = (this.db.prepare('SELECT MAX(id) as max_id FROM products').get()?.max_id || 0) + 1;
        const nextSlotId = wpProd.slot_id || ((this.db.prepare('SELECT MAX(slot_id) as max_slot FROM slots').get()?.max_slot || 0) + 1);
        const slotCode = wpProd.slot_code || `R${String(nextSlotId).padStart(2, '0')}`;
        const prodCode = wpProd.product_code || `WP-${wpProd.wp_id || nextId}`;
        const maxCap = wpProd.max_capacity || 20;
        const initStock = Math.min(maxCap, Math.max(0, wpProd.stock || 0));

        this.db.prepare(`
          INSERT INTO products (
            id, product_code, name_fa, name_en, name_ar, category, sub_category_fa,
            indication_fa, ingredients_fa, price, is_active, is_sensitive, is_bestseller,
            image_key, image_url, wp_id, last_synced_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          nextId, prodCode, wpProd.name_fa || 'داروی جدید', wpProd.name_en || 'New Product', wpProd.name_en || '',
          wpProd.category || 'womens_health', wpProd.sub_category_fa || 'داروخانه',
          wpProd.indication_fa || '', wpProd.ingredients_fa || '', wpProd.price || 50000,
          wpProd.is_active !== undefined ? wpProd.is_active : 1, 0, 0,
          wpProd.image_key || 'my-lady-pad', wpProd.image_url || 'assets/products-webp/my_lady_pad.webp',
          wpProd.wp_id || null, now
        );

        this.db.prepare(`
          INSERT OR REPLACE INTO slots (slot_id, slot_code, product_id, stock, max_capacity, is_active)
          VALUES (?, ?, ?, ?, ?, 1)
        `).run(nextSlotId, slotCode, nextId, initStock, maxCap);

        return this.getProductById(nextId);
      }
    } else {
      let existing = this.memoryStore.products.find(p =>
        (wpProd.wp_id && p.wp_id === wpProd.wp_id) ||
        (wpProd.product_code && p.product_code === wpProd.product_code)
      );

      if (existing) {
        if (wpProd.wp_id) existing.wp_id = wpProd.wp_id;
        if (wpProd.name_fa) existing.name_fa = wpProd.name_fa;
        if (wpProd.name_en) existing.name_en = wpProd.name_en;
        if (wpProd.price !== undefined) existing.price = wpProd.price;
        if (wpProd.is_active !== undefined) existing.is_active = wpProd.is_active;
        existing.last_synced_at = now;
        return this._hydrateProductRow(existing);
      } else {
        const nextId = this.memoryStore.products.length + 1;
        const newProd = {
          id: nextId,
          product_code: wpProd.product_code || `WP-${wpProd.wp_id || nextId}`,
          name_fa: wpProd.name_fa || 'داروی جدید',
          name_en: wpProd.name_en || 'New Product',
          name_ar: wpProd.name_en || '',
          category: wpProd.category || 'womens_health',
          sub_category_fa: wpProd.sub_category_fa || 'داروخانه',
          indication_fa: wpProd.indication_fa || '',
          ingredients_fa: wpProd.ingredients_fa || '',
          price: wpProd.price || 50000,
          is_active: wpProd.is_active !== undefined ? wpProd.is_active : 1,
          is_sensitive: 0,
          is_bestseller: 0,
          image_key: wpProd.image_key || 'my-lady-pad',
          image_url: wpProd.image_url || 'assets/products-webp/my_lady_pad.webp',
          image_url_2: wpProd.image_url_2 || '',
          wp_id: wpProd.wp_id || null,
          last_synced_at: now
        };
        this.memoryStore.products.push(newProd);
        return this._hydrateProductRow(newProd);
      }
    }
  }

  batchUpsertWordPressProducts(wpProducts) {
    if (!Array.isArray(wpProducts)) return [];
    const results = [];
    for (const p of wpProducts) {
      results.push(this.upsertWordPressProduct(p));
    }
    return results;
  }

  logWordPressSync(syncType, status, productsCount, details = '') {
    const now = new Date().toISOString();
    if (this.db) {
      this.db.prepare(`
        INSERT INTO wp_sync_logs (sync_type, status, products_count, details, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(syncType, status, productsCount, String(details), now);
    }
    return { syncType, status, productsCount, details, createdAt: now };
  }

  getWordPressSyncLogs(limit = 20) {
    if (this.db) {
      return this.db.prepare('SELECT * FROM wp_sync_logs ORDER BY id DESC LIMIT ?').all(limit);
    }
    return [];
  }
}

const db = new PharmacyDatabase();

module.exports = {
  db,
  PharmacyDatabase
};
