/**
 * main.js - Application Entry Point for 55-inch Touchscreen Kiosk
 * Hardware Target: Intel Core i5-5200U (2 cores), Intel HD Graphics 5500
 * Strict 60 FPS compositor layer execution, ES Modules, zero external dependencies.
 */

import { store, subscribe, t, setLanguage, addToCart, syncProductsFromApi } from './store.js';
import { router } from './router.js';
import { socketClient, SOCKET_EVENTS } from './socketClient.js';
import { formatPrice, formatPriceWithUnit, formatNumber } from './format.js';
import { init as initAnatomy } from './anatomyCanvas.js';
import { init as initProductSpin } from './productSpin.js';

// Kiosk Configuration
const IDLE_TIMEOUT_SECONDS = 60;
let idleCountdown = IDLE_TIMEOUT_SECONDS;

// FX: traveling-arrow click effect (13g.fr-style). Effect runs 0.8s;
// navigation is delayed so the user sees the full animation before switching view.
const FX_NAVIGATE_DELAY_MS = 1000;

// Payment View State & Constants
const COUNTDOWN_TOTAL_SECONDS = 60;
const RING_CIRCUMFERENCE = 534.07; // 2 * Math.PI * 85
let paymentCountdownInterval = null;
let paymentSecondsRemaining = COUNTDOWN_TOTAL_SECONDS;
let paymentTimeoutRedirectTimer = null;

/**
 * 1. Initialize Header Controls (Segmented Language Switcher)
 */
function initHeaderControls() {
  const langSwitcher = document.getElementById('langSwitcher');

  // 1-Tap Segmented Language Switcher
  if (langSwitcher) {
    langSwitcher.addEventListener('click', (e) => {
      const optionBtn = e.target.closest('.lang-option-btn');
      if (optionBtn) {
        const selectedLang = optionBtn.dataset.lang;
        if (selectedLang) {
          store.setLanguage(selectedLang);
        }
      }
    });
  }
}

/**
 * 2. Initialize Video Banner & Fullscreen Video Overlay
 */
function initVideoBanner() {
  const bannerCard = document.getElementById('videoBannerCard');
  if (!bannerCard) return;

  function openFullscreenVideo() {
    if (document.getElementById('fullscreenVideoOverlay')) return;

    const overlay = document.createElement('div');
    overlay.id = 'fullscreenVideoOverlay';
    overlay.className = 'fullscreen-video-overlay';
    overlay.innerHTML = `
      <button type="button" class="fullscreen-video-close" id="btnCloseVideo" aria-label="${t('close')}">
        <svg viewBox="0 0 24 24" fill="none">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
      <video class="fullscreen-video-player" id="bannerVideoPlayer" src="assets/video/education.webm" autoplay loop playsinline></video>
    `;

    document.body.appendChild(overlay);

    // Compositor-only opacity fade-in
    requestAnimationFrame(() => {
      overlay.classList.add('is-visible');
    });

    const closeBtn = overlay.querySelector('#btnCloseVideo');
    const video = overlay.querySelector('#bannerVideoPlayer');

    function closeVideo() {
      if (video) {
        try {
          video.pause();
          video.removeAttribute('src'); // Free hardware video decoding pipeline
          video.load();
        } catch {
          // ignore video reset error on older webkit
        }
      }
      overlay.classList.remove('is-visible');
      setTimeout(() => {
        overlay.remove(); // Detach completely from DOM
      }, 250);
    }

    closeBtn.addEventListener('click', closeVideo);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeVideo();
    });
  }

  bannerCard.addEventListener('click', openFullscreenVideo);
  bannerCard.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openFullscreenVideo();
    }
  });
}

/**
 * Helper: Resolve localized product title from API fields or i18n key
 */
/**
 * Persian/Arabic UI shows the localized name only: drop a trailing Latin-only
 * parenthetical such as "(My Lady)" or "(Kodex 12x)". Parentheses that contain
 * Persian/Arabic text (e.g. "(۱۲ عددی)") are kept.
 */
function stripLatinParens(name) {
  return String(name || '')
    .replace(/\s*[(（][^()（）\u0600-\u06FF]*[A-Za-z][^()（）\u0600-\u06FF]*[)）]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function getProductDisplayName(item, lang = store.lang) {
  if (!item) return '';
  let name;
  if (lang === 'en' && item.name_en) name = item.name_en;
  else if (lang === 'ar' && item.name_ar) name = item.name_ar;
  else if (lang === 'fa' && item.name_fa) name = item.name_fa;
  else if (item.nameKey) name = t(item.nameKey, lang);
  else name = item.name_fa || item.name_en || '';
  return (lang === 'fa' || lang === 'ar') ? stripLatinParens(name) : name;
}

function renderProductVisualHtml(item, imgClass, label) {
  if (item.img2) {
    return `
      <img class="${imgClass} is-pack-img" src="${item.img}" alt="${label}" loading="eager">
      <span class="pack-plus-badge" aria-hidden="true">+</span>
      <img class="${imgClass} is-pack-img" src="${item.img2}" alt="${label}" loading="eager">
    `;
  }
  return `<img class="${imgClass}" src="${item.img}" alt="${label}" loading="eager">`;
}

function renderBestSellers() {
  const container = document.getElementById('bestSellersRow');
  if (!container) return;

  const products = store.bestSellers || [];
  container.innerHTML = products.map((item) => {
    const label = getProductDisplayName(item, store.lang);
    const outOfStock = item.stock !== undefined && Number(item.stock) <= 0;
    return `
      <div class="product-card" data-product-id="${item.id}">
        <div class="product-card-visual ${item.img2 ? 'is-pack' : ''}">
          ${renderProductVisualHtml(item, 'product-card-img', label)}
        </div>
        <div class="product-card-title"
          data-name-key="${item.nameKey || ''}"
          data-name-fa="${item.name_fa || ''}"
          data-name-en="${item.name_en || ''}"
          data-name-ar="${item.name_ar || ''}">${label}</div>
        <div class="product-card-price" data-price="${item.price}">${formatPriceWithUnit(item.price, store.lang)}</div>
        <button type="button" class="btn-pill-buy" data-action="buy" data-product-id="${item.id}"
          ${outOfStock ? 'disabled aria-disabled="true"' : ''}
          aria-label="${outOfStock ? t('outOfStock') : t('buy')} ${label}">
          <span class="buy-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
              stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="9" cy="21" r="1"></circle>
              <circle cx="20" cy="21" r="1"></circle>
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path>
            </svg>
          </span>
          <span class="buy-label-text" data-out-of-stock="${outOfStock ? '1' : '0'}">${outOfStock ? t('outOfStock') : t('buy')}</span>
        </button>
      </div>
    `;
  }).join('');
}

/**
 * 3. Initialize & Populate "پرفروش‌ترین محصولات" (Best-Sellers)
 */
function initBestSellers() {
  const container = document.getElementById('bestSellersRow');
  const btnViewAll = document.getElementById('btnViewAllBestSellers');

  if (btnViewAll) {
    btnViewAll.addEventListener('click', () => {
      // FX: play the traveling-arrow click effect, then navigate to the catalog
      // (guarded so extra taps during the animation cannot re-trigger it)
      if (btnViewAll.classList.contains('is-fx-active')) return;
      btnViewAll.classList.add('is-fx-active');
      window.setTimeout(() => {
        btnViewAll.classList.remove('is-fx-active');
        store.selectedCategory = 'all';
        router.go('catalog', { categoryId: 'all' });
      }, FX_NAVIGATE_DELAY_MS);
    });
  }

  if (!container) return;

  renderBestSellers();
  subscribe('bestSellers', () => renderBestSellers());

  // Delegated Buy Tap Event
  container.addEventListener('click', (e) => {
    const buyBtn = e.target.closest('[data-action="buy"]');
    if (buyBtn && !buyBtn.disabled && !buyBtn.classList.contains('is-press-active')) {
      const prodId = buyBtn.dataset.productId;
      const products = store.bestSellers || [];
      const product = products.find(p => String(p.id) === String(prodId));
      if (product) {
        // Brief press feedback, then continue to payment
        buyBtn.classList.add('is-press-active');
        window.kioskAudio?.playBuy();
        store.addToCart(product);
        window.setTimeout(() => {
          buyBtn.classList.remove('is-press-active');
          router.go('payment');
        }, 140);
      }
    }
  });
}

/**
 * 4. Initialize Categories Section
 */
function initCategories() {
  const categoriesRow = document.getElementById('categoriesRow');
  if (!categoriesRow) return;

  categoriesRow.addEventListener('click', (e) => {
    const card = e.target.closest('.category-card');
    if (card) {
      const categoryId = card.dataset.category;
      if (categoryId) {
        store.selectedCategory = categoryId;
        router.go('catalog', { categoryId });
      }
    }
  });

  categoriesRow.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const card = e.target.closest('.category-card');
      if (card) {
        e.preventDefault();
        const categoryId = card.dataset.category;
        if (categoryId) {
          store.selectedCategory = categoryId;
          router.go('catalog', { categoryId });
        }
      }
    }
  });
}

/**
 * 4.1 Initialize Catalog View (Scrollable Category Products & Interactions)
 */
function getCatalogItemsForCategory(catId) {
  if (catId === 'all') {
    if (store.allProducts && store.allProducts.length > 0) {
      return store.allProducts;
    }
    const grouped = store.catalogProducts || {};
    return [
      ...(grouped.womens_health || []),
      ...(grouped.sexual_health || []),
      ...(grouped.compounded || [])
    ];
  }
  return (store.catalogProducts && store.catalogProducts[catId]) || [];
}

function renderCatalogProducts(categoryId) {
  const grid = document.getElementById('catalogProductsGrid');
  const titleEl = document.getElementById('lblCatalogCategoryTitle');
  const breadcrumbEl = document.getElementById('lblCatalogBreadcrumb');

  const catId = categoryId || 'sexual_health';
  let catNameKey = 'categorySexualHealth';
  let breadcrumbKey = 'breadcrumbSexualHealth';
  if (catId === 'womens_health') {
    catNameKey = 'categoryWomensHealth';
    breadcrumbKey = 'breadcrumbWomensHealth';
  } else if (catId === 'compounded') {
    catNameKey = 'categoryCompounded';
    breadcrumbKey = 'breadcrumbCompounded';
  } else if (catId === 'all') {
    catNameKey = 'categoryAll';
    breadcrumbKey = 'breadcrumbAll';
  }

  if (titleEl) {
    titleEl.textContent = t(catNameKey);
    titleEl.dataset.catKey = catNameKey;
  }

  if (breadcrumbEl) {
    breadcrumbEl.textContent = t(breadcrumbKey);
    breadcrumbEl.dataset.breadcrumbKey = breadcrumbKey;
  }

  if (!grid) return;

  const allItems = getCatalogItemsForCategory(catId);
  grid.scrollTop = 0;

  grid.innerHTML = allItems.map((item) => {
    const label = getProductDisplayName(item, store.lang);
    const outOfStock = item.stock !== undefined && Number(item.stock) <= 0;
    return `
      <div class="catalog-product-card" data-product-id="${item.id}">
        <div class="catalog-product-visual ${item.img2 ? 'is-pack' : ''}">
          ${renderProductVisualHtml(item, 'catalog-product-img', label)}
        </div>
        <div class="catalog-product-title"
          data-name-key="${item.nameKey || ''}"
          data-name-fa="${item.name_fa || ''}"
          data-name-en="${item.name_en || ''}"
          data-name-ar="${item.name_ar || ''}">${label}</div>
        <div class="catalog-product-price" data-price="${item.price}">
          <span class="price-val">${formatPrice(item.price, store.lang)}</span>
          <span class="price-unit">${t('currencyUnit')}</span>
        </div>
        <button type="button" class="btn-catalog-buy" data-action="buy" data-product-id="${item.id}"
          ${outOfStock ? 'disabled aria-disabled="true"' : ''}
          aria-label="${outOfStock ? t('outOfStock') : t('buy')} ${label}">
          <span class="buy-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
              stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="9" cy="21" r="1"></circle>
              <circle cx="20" cy="21" r="1"></circle>
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path>
            </svg>
          </span>
          <span class="buy-label-text" data-out-of-stock="${outOfStock ? '1' : '0'}">${outOfStock ? t('outOfStock') : t('buy')}</span>
        </button>
      </div>
    `;
  }).join('');
}

function initCatalog() {
  const btnCatalogBack = document.getElementById('btnCatalogBack');
  const catalogGrid = document.getElementById('catalogProductsGrid');

  if (btnCatalogBack) {
    btnCatalogBack.addEventListener('click', () => {
      router.go('home');
    });
  }

  if (catalogGrid) {
    catalogGrid.addEventListener('click', (e) => {
      const buyBtn = e.target.closest('[data-action="buy"]');
      if (buyBtn && !buyBtn.disabled && !buyBtn.classList.contains('is-press-active')) {
        const prodId = buyBtn.dataset.productId;
        const currentCategory = store.selectedCategory || 'sexual_health';
        const products = getCatalogItemsForCategory(currentCategory);
        const product = products.find(p => String(p.id) === String(prodId));
        if (product) {
          // Brief press feedback, then continue to payment
          buyBtn.classList.add('is-press-active');
          window.kioskAudio?.playBuy();
          store.addToCart(product);
          window.setTimeout(() => {
            buyBtn.classList.remove('is-press-active');
            router.go('payment');
          }, 140);
        }
      }
    });
  }

  // Reactive subscribers for category & catalog product updates (< 1ms target)
  subscribe('selectedCategory', (newCategory) => {
    renderCatalogProducts(newCategory);
  });

  subscribe('catalogProducts', () => {
    renderCatalogProducts(store.selectedCategory || 'sexual_health');
  });

  // Initial render with current selectedCategory
  renderCatalogProducts(store.selectedCategory || 'sexual_health');
}

/**
 * 5. Payment View Subsystem (Order Summary, Countdown, POS, Error & Recovery)
 */
function updateCountdownUI(seconds) {
  const numEl = document.getElementById('countdownSecondsNum');
  const progressEl = document.getElementById('countdownRingProgress');

  if (numEl) {
    numEl.textContent = formatNumber(Math.max(0, seconds), store.lang);
  }
  if (progressEl) {
    const ratio = Math.max(0, Math.min(1, seconds / COUNTDOWN_TOTAL_SECONDS));
    const offset = RING_CIRCUMFERENCE * (1 - ratio);
    progressEl.style.strokeDashoffset = String(offset);
  }
}

function stopPaymentCountdown() {
  if (paymentCountdownInterval) {
    clearInterval(paymentCountdownInterval);
    paymentCountdownInterval = null;
  }
  if (paymentTimeoutRedirectTimer) {
    clearTimeout(paymentTimeoutRedirectTimer);
    paymentTimeoutRedirectTimer = null;
  }
}

/** Keep a text node on ONE line by shrinking its font-size (down to minPx) until it fits. */
function fitSingleLine(el, minPx = 22) {
  if (!el) return;
  el.style.fontSize = '';
  let size = parseFloat(getComputedStyle(el).fontSize) || 36;
  let guard = 40;
  while (el.scrollWidth > el.clientWidth && size > minPx && guard-- > 0) {
    size -= 1;
    el.style.fontSize = size + 'px';
  }
}

/**
 * Fill the payment screen's order summary (product image, name, quantity, price)
 * and all of its localized labels. Called when a payment session starts and on language change.
 */
function renderPaymentContent() {
  const lang = store.lang;
  const setText = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  setText('lblOrderSummaryTitle', t('orderSummaryLabel'));
  setText('lblAmountLabel', t('payTotalLabel'));
  setText('lblPaymentAmountNumber', formatPrice(store.cartTotal, lang));
  setText('lblPaymentCurrencyUnit', t('currencyUnit'));
  setText('lblPayTimerTitle', t('payTimerTitle'));
  setText('lblPayTimerHint', t('payTimerHint'));
  setText('lblCancelBtn', t('cancelPayment'));
  const cancelBtn = document.getElementById('btnCancelPayment');
  if (cancelBtn) cancelBtn.setAttribute('aria-label', t('cancelPayment'));

  const listEl = document.getElementById('paymentOrderList');
  if (!listEl) return;
  listEl.textContent = '';

  const items = (store.payment && store.payment.items) ? store.payment.items : [];
  items.forEach((it) => {
    const pid = it.productId != null ? it.productId : it.id;
    // payment.items only carries id/name/price; images come from the cart / catalog product
    const full = (store.cart || []).find((c) => c.id === pid)
      || (store.allProducts || []).find((c) => c.id === pid)
      || it;
    const name = getProductDisplayName(full, lang) || getProductDisplayName(it, lang);

    const li = document.createElement('li');
    li.className = 'payment-order-item';

    const thumb = document.createElement('div');
    thumb.className = 'payment-order-thumb' + (full.img2 ? ' is-pack' : '');
    [full.img, full.img2].filter(Boolean).forEach((src) => {
      const img = document.createElement('img');
      img.src = src;
      img.alt = name;
      img.addEventListener('error', () => { img.style.display = 'none'; });
      thumb.appendChild(img);
    });

    const info = document.createElement('div');
    info.className = 'payment-order-info';
    const nameEl = document.createElement('div');
    nameEl.className = 'payment-order-name';
    nameEl.textContent = name;
    info.appendChild(nameEl);

    li.append(thumb, info);
    listEl.appendChild(li);
    fitSingleLine(nameEl);
  });
}

function startPaymentSession() {
  stopPaymentCountdown();

  // 1. Order summary + amount + localized labels
  renderPaymentContent();

  // 2. Reset H1 title & instruction block
  const h1El = document.getElementById('lblSwipeCardH1');
  if (h1El) {
    h1El.textContent = t('swipeCardTitle');
  }
  const amountSub = document.getElementById('lblPaymentAmountSub');
  if (amountSub) {
    amountSub.style.opacity = '1';
  }


  // 4. Hide error overlay
  const errorOverlay = document.getElementById('paymentErrorOverlay');
  if (errorOverlay) {
    errorOverlay.classList.remove('is-visible');
    errorOverlay.setAttribute('aria-hidden', 'true');
  }

  // 5. Send PAY_REQUEST via socketClient
  const items = (store.payment && store.payment.items) ? store.payment.items : [];
  socketClient.payRequest(store.cartTotal, items);

  // 6. Reset & Start Countdown Ring
  paymentSecondsRemaining = COUNTDOWN_TOTAL_SECONDS;
  updateCountdownUI(paymentSecondsRemaining);

  paymentCountdownInterval = setInterval(() => {
    paymentSecondsRemaining--;
    updateCountdownUI(paymentSecondsRemaining);

    if (paymentSecondsRemaining <= 0) {
      stopPaymentCountdown();

      // Architecture prompt requirement: swap instruction block to timeout message
      if (h1El) {
        h1El.textContent = t('paymentTimeout');
      }
      if (amountSub) {
        amountSub.style.opacity = '0';
      }


      // Send PAY_CANCEL timeout
      socketClient.payCancel('timeout');

      // After 3s router.go('catalog')
      paymentTimeoutRedirectTimer = setTimeout(() => {
        if (store.currentView === 'payment') {
          router.go('catalog');
        }
      }, 3000);
    }
  }, 1000);
}

function endPaymentSession() {
  stopPaymentCountdown();


  const amountSub = document.getElementById('lblPaymentAmountSub');
  if (amountSub) {
    amountSub.style.opacity = '1';
  }

  const errorOverlay = document.getElementById('paymentErrorOverlay');
  if (errorOverlay) {
    errorOverlay.classList.remove('is-visible');
    errorOverlay.setAttribute('aria-hidden', 'true');
  }
}

function initPaymentView() {
  const btnCancelPayment = document.getElementById('btnCancelPayment');
  const btnPaymentRetry = document.getElementById('btnPaymentRetry');
  const btnPaymentErrorCancel = document.getElementById('btnPaymentErrorCancel');
  const errorOverlay = document.getElementById('paymentErrorOverlay');

  function handleCancel() {
    socketClient.payCancel('user');
    endPaymentSession();
    router.back();
  }

  if (btnCancelPayment) {
    btnCancelPayment.addEventListener('click', handleCancel);
  }

  if (btnPaymentErrorCancel) {
    btnPaymentErrorCancel.addEventListener('click', handleCancel);
  }

  if (btnPaymentRetry) {
    btnPaymentRetry.addEventListener('click', () => {
      startPaymentSession();
    });
  }

  // Interactive Card Swipe Simulation on POS Illustration Tap
  const posIllustrationWrap = document.getElementById('posIllustrationWrap');
  if (posIllustrationWrap) {
    posIllustrationWrap.style.cursor = 'pointer';
    posIllustrationWrap.setAttribute('title', 'برای شبیه‌سازی کشیدن کارت کلیک کنید');
    posIllustrationWrap.addEventListener('click', () => {
      if (store.currentView === 'payment') {
        console.log('[Kiosk Simulation] POS card swipe simulated by user tap.');
        socketClient.send('SIMULATE_POS_APPROVED', {
          amount: store.cartTotal,
          items: (store.payment && store.payment.items) ? store.payment.items : []
        });
        socketClient._dispatch(SOCKET_EVENTS.POS_ACK, { status: 'approved' });
      }
    });
  }

  // View change subscriber
  subscribe('currentView', (newView, oldView) => {
    if (newView === 'payment') {
      startPaymentSession();
    } else if (oldView === 'payment') {
      endPaymentSession();
    }
  });

  // WebSocket Hardware Listeners
  socketClient.on(SOCKET_EVENTS.POS_ACK, (payload) => {
    if (store.currentView !== 'payment') return;
    const status = (payload && payload.status) ? String(payload.status).toLowerCase() : '';
    if (status === 'approved' || status === 'success') {
      endPaymentSession();
      router.go('success');
    } else if (status === 'cancelled') {
      // Ignored: already handled by user cancel or timeout
      return;
    } else {
      stopPaymentCountdown();
      if (errorOverlay) {
        errorOverlay.classList.add('is-visible');
        errorOverlay.setAttribute('aria-hidden', 'false');
      }
    }
  });

  socketClient.on(SOCKET_EVENTS.DROP_FAIL, () => {
    if (store.currentView !== 'payment') return;
    stopPaymentCountdown();
    if (errorOverlay) {
      errorOverlay.classList.add('is-visible');
      errorOverlay.setAttribute('aria-hidden', 'false');
    }
  });

  socketClient.on(SOCKET_EVENTS.DROP_SUCCESS, () => {
    if (store.currentView === 'payment') {
      endPaymentSession();
      router.go('success');
    }
  });
}

/**
 * 6. Success View Subsystem (Live Persian Clock, Entrance Anim, Pickup Guide, Receipt, Auto-Return)
 */
let successClockInterval = null;
let successReceiptFallbackTimer = null;
let successAutoReturnTimer = null;
let successReceiptPrintedOrHidden = false;

function updateSuccessClock() {
  const clockEl = document.getElementById('successLiveClock');
  if (!clockEl) return;
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const timeStr = `${hh}:${mm}`;
  clockEl.textContent = formatNumber(timeStr, store.lang);
}

function hideReceiptLine() {
  successReceiptPrintedOrHidden = true;
  if (successReceiptFallbackTimer) {
    clearTimeout(successReceiptFallbackTimer);
    successReceiptFallbackTimer = null;
  }
  const receiptEl = document.getElementById('receiptStatusLine');
  if (receiptEl) {
    receiptEl.classList.add('is-hidden');
  }
}

function handleSuccessAutoReturn() {
  endSuccessSession();
  store.clearCart();
  router.go('home');
}

function startSuccessSession() {
  endSuccessSession(); // Clean up any stale timers

  successReceiptPrintedOrHidden = false;

  // 1. Reset check animation & entrance
  const checkPath = document.getElementById('successCheckPath');
  if (checkPath) {
    checkPath.style.animation = 'none';
    void checkPath.offsetWidth; // Force reflow
    checkPath.style.animation = '';
  }

  // 2. Reset receipt status line visibility & text
  const receiptEl = document.getElementById('receiptStatusLine');
  const receiptTextEl = document.getElementById('lblReceiptStatus');
  if (receiptEl) {
    receiptEl.classList.remove('is-hidden');
  }
  if (receiptTextEl) {
    receiptTextEl.textContent = t('receiptPrinting');
  }

  // 3. Start live clock in Persian digits updating every 30s
  updateSuccessClock();
  successClockInterval = setInterval(updateSuccessClock, 30000);

  // 4. Receipt fallback timer (8s fallback to hiding it if no RECEIPT_PRINTED arrives)
  successReceiptFallbackTimer = setTimeout(() => {
    hideReceiptLine();
  }, 8000);

  // 5. Auto-return timer: 12 seconds after view entry
  successAutoReturnTimer = setTimeout(() => {
    handleSuccessAutoReturn();
  }, 12000);
}

function endSuccessSession() {
  if (successClockInterval) {
    clearInterval(successClockInterval);
    successClockInterval = null;
  }
  if (successReceiptFallbackTimer) {
    clearTimeout(successReceiptFallbackTimer);
    successReceiptFallbackTimer = null;
  }
  if (successAutoReturnTimer) {
    clearTimeout(successAutoReturnTimer);
    successAutoReturnTimer = null;
  }
}

function initSuccessView() {
  const viewSuccessEl = document.getElementById('view-success');

  if (viewSuccessEl) {
    // Immediate return on touch AFTER receipt line has disappeared
    viewSuccessEl.addEventListener('pointerdown', () => {
      if (store.currentView === 'success' && successReceiptPrintedOrHidden) {
        handleSuccessAutoReturn();
      }
    });
  }

  // View transition subscriber
  subscribe('currentView', (newView, oldView) => {
    if (newView === 'success') {
      startSuccessSession();
    } else if (oldView === 'success') {
      endSuccessSession();
    }
  });

  // WebSocket Inbound RECEIPT_PRINTED listener
  socketClient.on(SOCKET_EVENTS.RECEIPT_PRINTED, () => {
    if (store.currentView === 'success') {
      hideReceiptLine();
    }
  });

  // Also handle DROP_SUCCESS confirming hardware dispense
  socketClient.on(SOCKET_EVENTS.DROP_SUCCESS, () => {
    // If not already in success, navigate to success
    if (store.currentView === 'payment') {
      endPaymentSession();
      router.go('success');
    }
  });
}

/**
 * 7. Instant In-Memory i18n Subscriber (< 1ms targeted DOM mutation)
 */
function bindI18nSubscriber() {
  subscribe('lang', (newLang) => {
    // Header
    const wordmarkEl = document.getElementById('lblPharmacyWordmark');
    if (wordmarkEl) wordmarkEl.textContent = t('pharmacyWordmark');

    const titleEl = document.getElementById('lblPharmacyTitle');
    if (titleEl) titleEl.textContent = t('pharmacyTitle');

    // Language Switcher Active Marker
    document.querySelectorAll('.lang-option-btn').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.lang === newLang);
    });

    // Banner Text
    const bannerTitleEl = document.getElementById('lblBannerTitle');
    if (bannerTitleEl) bannerTitleEl.textContent = t('bannerTitle');

    const bannerCtaEl = document.getElementById('lblBannerCta');
    if (bannerCtaEl) bannerCtaEl.textContent = t('bannerCta');

    // Section Titles
    const bestSellersTitleEl = document.getElementById('lblBestSellersTitle');
    if (bestSellersTitleEl) bestSellersTitleEl.textContent = t('bestSellersTitle');

    const viewAllEl = document.getElementById('lblViewAll');
    if (viewAllEl) viewAllEl.textContent = t('viewAll');

    const categoriesTitleEl = document.getElementById('lblCategoriesTitle');
    if (categoriesTitleEl) categoriesTitleEl.textContent = t('categoriesTitle');

    // Categories
    const catSexEl = document.getElementById('lblCatSexualHealth');
    if (catSexEl) catSexEl.textContent = t('categorySexualHealth');

    const catWomenEl = document.getElementById('lblCatWomensHealth');
    if (catWomenEl) catWomenEl.textContent = t('categoryWomensHealth');

    const catCompEl = document.getElementById('lblCatCompounded');
    if (catCompEl) catCompEl.textContent = t('categoryCompounded');

    // Product Cards Titles & Prices
    document.querySelectorAll('.product-card').forEach(card => {
      const titleNode = card.querySelector('.product-card-title');
      if (titleNode) {
        titleNode.textContent = getProductDisplayName({
          nameKey: titleNode.dataset.nameKey,
          name_fa: titleNode.dataset.nameFa,
          name_en: titleNode.dataset.nameEn,
          name_ar: titleNode.dataset.nameAr
        }, newLang);
      }
      const priceNode = card.querySelector('.product-card-price');
      if (priceNode && priceNode.dataset.price) {
        priceNode.textContent = formatPriceWithUnit(Number(priceNode.dataset.price), newLang);
      }
      const buyLabel = card.querySelector('.buy-label-text');
      if (buyLabel) {
        buyLabel.textContent = buyLabel.dataset.outOfStock === '1' ? t('outOfStock') : t('buy');
      }
    });

    // Payment View Localized Elements
    const paymentHeaderTitle = document.getElementById('lblPaymentHeaderTitle');
    if (paymentHeaderTitle) paymentHeaderTitle.textContent = t('pharmacyWordmark');

    const swipeH1 = document.getElementById('lblSwipeCardH1');
    const amountSub = document.getElementById('lblPaymentAmountSub');
    if (swipeH1) {
      if (paymentSecondsRemaining <= 0) {
        swipeH1.textContent = t('paymentTimeout');
        if (amountSub) amountSub.style.opacity = '0';
      } else {
        swipeH1.textContent = t('swipeCardTitle');
        if (amountSub) amountSub.style.opacity = '1';
      }
    }

    renderPaymentContent();

    const currencyUnit = document.getElementById('lblPaymentCurrencyUnit');
    if (currencyUnit) currencyUnit.textContent = t('currencyUnit');

    const amountNumber = document.getElementById('lblPaymentAmountNumber');
    if (amountNumber) amountNumber.textContent = formatPrice(store.cartTotal, newLang);

    const countdownUnit = document.getElementById('lblCountdownUnit');
    if (countdownUnit) countdownUnit.textContent = t('secondsUnit');

    const countdownNum = document.getElementById('countdownSecondsNum');
    if (countdownNum) countdownNum.textContent = formatNumber(Math.max(0, paymentSecondsRemaining), newLang);

    const errorMsg = document.getElementById('lblPaymentErrorMsg');
    if (errorMsg) errorMsg.textContent = t('paymentFailed');

    const retryBtn = document.getElementById('btnPaymentRetry');
    if (retryBtn) retryBtn.textContent = t('retry');

    const errorCancelBtn = document.getElementById('btnPaymentErrorCancel');
    if (errorCancelBtn) errorCancelBtn.textContent = t('cancel');

    // Success View Localized Elements
    const successBrandTitle = document.getElementById('lblSuccessSmartPharmacy');
    if (successBrandTitle) successBrandTitle.textContent = t('smartPharmacy');

    const successThankYou = document.getElementById('lblSuccessThankYou');
    if (successThankYou) successThankYou.textContent = t('thankYouTitle');

    const successInstruction = document.getElementById('lblSuccessInstruction');
    if (successInstruction) successInstruction.textContent = t('takeProductInstruction');

    const receiptStatus = document.getElementById('lblReceiptStatus');
    if (receiptStatus) receiptStatus.textContent = t('receiptPrinting');

    // Catalog View Localized Elements
    const catalogBackLabel = document.getElementById('lblCatalogBack');
    if (catalogBackLabel) catalogBackLabel.textContent = t('back');

    const catTitle = document.getElementById('lblCatalogCategoryTitle');
    if (catTitle && catTitle.dataset.catKey) {
      catTitle.textContent = t(catTitle.dataset.catKey);
    }

    const catBreadcrumb = document.getElementById('lblCatalogBreadcrumb');
    if (catBreadcrumb && catBreadcrumb.dataset.breadcrumbKey) {
      catBreadcrumb.textContent = t(catBreadcrumb.dataset.breadcrumbKey);
    }

    document.querySelectorAll('.catalog-product-card').forEach(card => {
      const titleNode = card.querySelector('.catalog-product-title');
      if (titleNode) {
        titleNode.textContent = getProductDisplayName({
          nameKey: titleNode.dataset.nameKey,
          name_fa: titleNode.dataset.nameFa,
          name_en: titleNode.dataset.nameEn,
          name_ar: titleNode.dataset.nameAr
        }, newLang);
      }
      const priceNode = card.querySelector('.catalog-product-price');
      if (priceNode && priceNode.dataset.price) {
        const valEl = priceNode.querySelector('.price-val');
        const unitEl = priceNode.querySelector('.price-unit');
        if (valEl) valEl.textContent = formatPrice(Number(priceNode.dataset.price), newLang);
        if (unitEl) unitEl.textContent = t('currencyUnit');
      }
      const buyLabel = card.querySelector('.buy-label-text');
      if (buyLabel) {
        buyLabel.textContent = buyLabel.dataset.outOfStock === '1' ? t('outOfStock') : t('buy');
      }
    });

    updateSuccessClock();
  });
}

/**
 * 8. Idle Timeout Manager (Attract Screen Recovery)
 */
function initIdleTimeout() {
  function resetIdle() {
    idleCountdown = IDLE_TIMEOUT_SECONDS;
    store.idleCountdown = idleCountdown;
  }

  const events = ['pointerdown', 'touchstart', 'click', 'keydown'];
  events.forEach(evt => {
    window.addEventListener(evt, resetIdle, { passive: true });
  });

  setInterval(() => {
    idleCountdown--;
    store.idleCountdown = idleCountdown;

    if (idleCountdown <= 0) {
      if (store.currentView !== 'home') {
        // Do not interrupt active payment or success screen with idle reset
        if (store.currentView === 'payment' || store.currentView === 'success') {
          resetIdle();
          return;
        }
        console.log('[Idle Safety] Returning to home screen.');
        router.go('home');
      }
      resetIdle();
    }
  }, 1000);
}

/**
 * Fetch live product & stock data from backend REST API (/api/products)
 */
async function loadProductsFromBackend() {
  try {
    const res = await fetch('/api/products', { cache: 'no-store' });
    if (!res.ok) return;
    const payload = await res.json();
    if (payload && Array.isArray(payload.products) && payload.products.length > 0) {
      syncProductsFromApi(payload.products);
      console.log(`[Kiosk Boot] Synced ${payload.products.length} products from backend database.`);
    }
  } catch (err) {
    console.warn('[Kiosk Boot] Backend API unavailable, using fallback products:', err.message);
  }
}

function bindBackendProductSync() {
  socketClient.on('INIT_STATE', (data) => {
    if (data && Array.isArray(data.products) && data.products.length > 0) {
      syncProductsFromApi(data.products);
    }
  });
  socketClient.on('PRODUCTS_UPDATED', (data) => {
    if (data && Array.isArray(data.products) && data.products.length > 0) {
      syncProductsFromApi(data.products);
    }
  });
  socketClient.on('STOCK_UPDATED', (data) => {
    if (data && Array.isArray(data.products) && data.products.length > 0) {
      syncProductsFromApi(data.products);
    }
  });
  socketClient.on('STOCK_RESTOCKED', (data) => {
    if (data && Array.isArray(data.products) && data.products.length > 0) {
      syncProductsFromApi(data.products);
    }
  });
}

/**
 * Main Application Boot
 */
function boot() {
  console.log('--------------------------------------------------');
  console.log('داروخانه دکتر موحد - Kiosk Frontend Initializing');
  console.log('Intel Core i5-5200U / HD 5500 Zero-Overhead Mode');
  console.log('--------------------------------------------------');

  initHeaderControls();
  initVideoBanner();
  initBestSellers();
  initCategories();
  initCatalog();
  initPaymentView();
  initSuccessView();
  bindI18nSubscriber();
  initIdleTimeout();
  bindBackendProductSync();

  router.init();
  socketClient.connect();
  loadProductsFromBackend();

  // Phase 2 placeholders
  initAnatomy();
  initProductSpin();

  // Debug harness exposed to window for automated testing and simulator
  window.kiosk = {
    store,
    router,
    socketClient,
    SOCKET_EVENTS,
    setLanguage,
    addToCart,
    // Simulator helpers
    simulatePaymentSuccess: () => socketClient._dispatch(SOCKET_EVENTS.POS_ACK, { status: 'approved' }),
    simulatePaymentDecline: () => socketClient._dispatch(SOCKET_EVENTS.POS_ACK, { status: 'declined' }),
    simulateDropSuccess: (slotId = 'A1') => socketClient._dispatch(SOCKET_EVENTS.DROP_SUCCESS, { slotId }),
    simulateDropFail: (reason = 'JAM') => socketClient._dispatch(SOCKET_EVENTS.DROP_FAIL, { reason }),
    simulateReceiptPrinted: () => socketClient._dispatch(SOCKET_EVENTS.RECEIPT_PRINTED, {})
  };

  console.log('[Kiosk Boot] Frontend loaded and ready @ 60 FPS.');
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}