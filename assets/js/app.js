/**
 * Hariom Pharmacy – storefront logic
 *
 * Sections: config · helpers · state and database · SEO · rendering ·
 *           pages and routing · cart · saved list · history · tools ·
 *           prescription · WhatsApp · dialogs · shop status · app install and updates ·
 *           scroll effects · start-up
 *
 * Data (cart, saved medicines, orders, prescription requests) is kept in the
 * browser database in db.js. Each page has its own HTML file; category and
 * product pages use query parameters so they can be linked directly.
 */
(function () {
  "use strict";

  /* ============================== Config ============================== */

  const CONFIG = {
    shopName: "Hariom Pharmacy",
    area: "Amaniganj, Ayodhya",
    whatsappNumber: "919839824050",
    phoneDisplay: "+91 98398 24050",
    deliveryRadiusKm: 10,
    maxQuantity: 20,
    recentLimit: 6,
    timeZone: "Asia/Kolkata",
    openMinutes: 9 * 60,   // 9 am
    closeMinutes: 23 * 60, // 11 pm
    popularProductIds: [
      "paracetamol-650", "cetirizine-10", "ors-powder", "vitamin-c-500",
      "calcium-d3", "hand-sanitiser", "digital-thermometer", "bp-monitor",
    ],
  };

  /** Pages that only need a view, a title and a description. */
  const STATIC_PAGES = {
    about: {
      viewId: "view-about",
      title: "About Us – Pharmacist and Licence Details",
      description: "Meet Mr. Kuldeep Srivastava (B.Pharm, D.Pharm), pharmacist at Hariom Pharmacy, Amaniganj, Ayodhya. Registration and drug licence details.",
    },
    help: {
      viewId: "view-help",
      title: "Help and Delivery – How to Order",
      description: "How to order medicines from Hariom Pharmacy: delivery within 10 km of Amaniganj, Ayodhya, payment, prescriptions and common questions.",
    },
    contact: {
      viewId: "view-contact",
      title: "Contact Us – Amaniganj, Ayodhya",
      description: "Call or message Hariom Pharmacy on WhatsApp, +91 98398 24050. Shop in Amaniganj, Ayodhya, open every day 9 am to 11 pm.",
    },
    prescription: {
      viewId: "view-prescription",
      title: "Upload Prescription – Order Medicines",
      description: "Send a photo of your prescription to Hariom Pharmacy, Amaniganj, Ayodhya. Our pharmacist checks it and replies on WhatsApp with the bill.",
    },
    tools: {
      viewId: "view-tools",
      title: "Health Tools – BMI and Refill Date Calculator",
      description: "Free health tools from Hariom Pharmacy: a BMI calculator and a refill date calculator that tells you when your medicine will run out.",
    },
  };

  const VIEW_IDS = [
    "view-home", "view-list", "view-categories", "view-saved", "view-orders", "view-help", "view-contact",
    "view-about", "view-prescription", "view-tools", "view-product",
  ];
  const { categories: CATEGORIES, products: PRODUCTS } = window.HARIOM_DATA;


  /* ============================== Helpers ============================= */

  const byId = (id) => document.getElementById(id);
  const listen = (id, event, handler) => {
    const element = byId(id);
    if (element) element.addEventListener(event, handler);
  };
  const formatPrice = (amount) => "₹" + amount.toLocaleString("en-IN");
  const findProduct = (id) => PRODUCTS.find((product) => product.id === id);
  const findCategory = (slug) => CATEGORIES.find((category) => category.slug === slug);
  const categoryOf = (product) => CATEGORIES.find((category) => category.name === product.category);
  const productsInCategory = (name) => PRODUCTS.filter((product) => product.category === name);
  const discountPercent = (product) => Math.round(((product.mrp - product.price) / product.mrp) * 100);
  const clip = (text, max = 158) => (text.length > max ? text.slice(0, max - 1).trimEnd() + "…" : text);
  const formatDate = (date) => date.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

  function escapeHtml(text) {
    const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
    return String(text).replace(/[&<>"]/g, (char) => entities[char]);
  }


  /* ======================= State and database ======================== */

  const db = window.HariomDB;

  /** Saving is best effort: a storage problem never breaks the page. */
  const persist = (promise) => promise.catch(() => {});
  const newestFirst = (field) => (a, b) => b[field] - a[field];
  const isKnownProduct = (record) => Boolean(findProduct(record.id));

  const state = {
    category: "All",
    cart: {},          // product id -> quantity
    wishlist: [],      // product ids, newest first
    recent: [],        // product ids, newest first
    orders: [],        // order history, newest first
    prescriptions: [], // prescription requests, newest first
    profile: {},       // last name, phone, address and delivery mode
  };

  /** Reads everything from the database into memory once, when the site opens. */
  async function loadState() {
    const [cart, wishlist, recent, orders, prescriptions, settings] = await Promise.all(
      ["cart", "wishlist", "recent", "orders", "prescriptions", "settings"].map((store) => db.getAll(store)));
    state.cart = Object.fromEntries(
      cart.filter(isKnownProduct).filter((row) => row.quantity > 0).map((row) => [row.id, row.quantity]));
    state.wishlist = wishlist.filter(isKnownProduct).sort(newestFirst("savedAt")).map((row) => row.id);
    state.recent = recent.filter(isKnownProduct).sort(newestFirst("viewedAt")).map((row) => row.id).slice(0, CONFIG.recentLimit);
    state.orders = orders.sort(newestFirst("createdAt"));
    state.prescriptions = prescriptions.sort(newestFirst("createdAt"));
    state.profile = settings.find((row) => row.id === "profile") || {};
  }

  function saveProfile(changes) {
    state.profile = { ...state.profile, ...changes, id: "profile" };
    persist(db.put("settings", state.profile));
  }

  /** Fills the order and prescription forms with the customer's last details. */
  function applyProfile() {
    const { name, phone, address, mode } = state.profile;
    const fill = (id, value) => {
      const field = byId(id);
      if (value && field && !field.value) field.value = value;
    };
    fill("cart-name", name);
    fill("cart-address", address);
    fill("rx-name", name);
    fill("rx-phone", phone);
    const modeField = byId("cart-mode");
    if (mode && modeField) modeField.value = mode;
  }


  /* =============================== SEO ================================ */

  const metaDescription = document.querySelector('meta[name="description"]');
  const socialMeta = [
    'meta[property="og:title"]', 'meta[property="og:description"]',
    'meta[name="twitter:title"]', 'meta[name="twitter:description"]',
  ].map((selector) => document.querySelector(selector));
  const HOME_META = { title: document.title, description: metaDescription.content };

  /** Updates the title and description (search results and link previews). */
  function setPageMeta(title, description) {
    document.title = title;
    metaDescription.content = description;
    const [ogTitle, ogDescription, twTitle, twDescription] = socialMeta;
    [ogTitle, twTitle].forEach((tag) => tag && (tag.content = title));
    [ogDescription, twDescription].forEach((tag) => tag && (tag.content = description));
  }

  /** Replaces the page-level structured data. Pass null to remove it. */
  function setJsonLd(data) {
    let script = byId("ld-page");
    if (!data) {
      if (script) script.remove();
      return;
    }
    if (!script) {
      script = document.createElement("script");
      script.type = "application/ld+json";
      script.id = "ld-page";
      document.head.appendChild(script);
    }
    script.textContent = JSON.stringify(data);
  }

  const productSchema = (product) => ({
    "@type": "Product",
    name: product.name,
    description: product.description,
    category: product.category,
    offers: {
      "@type": "Offer",
      price: String(product.price),
      priceCurrency: "INR",
      seller: { "@type": "Pharmacy", name: CONFIG.shopName },
    },
  });

  const itemListSchema = (name, products) => ({
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    itemListElement: products.map((product, index) => ({
      "@type": "ListItem",
      position: index + 1,
      item: productSchema(product),
    })),
  });

  const breadcrumbSchema = (trail) => ({
    "@type": "BreadcrumbList",
    itemListElement: trail.map((name, index) => ({ "@type": "ListItem", position: index + 1, name })),
  });


  /* ============================ Rendering ============================= */

  const HEART_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.7-9.4-9.3C1.3 8 3 4.8 6.2 4.8c2.1 0 3.5 1.2 5.8 3.4 2.3-2.2 3.7-3.4 5.8-3.4 3.2 0 4.9 3.2 3.6 6.4-1.9 4.6-9.4 9.3-9.4 9.3z" stroke-linejoin="round"/></svg>';

  const isSaved = (id) => state.wishlist.includes(id);

  function productCardHtml(product) {
    const badge = product.mrp > product.price ? `<span class="badge-off">${discountPercent(product)}% off</span>` : "";
    const rx = product.prescription ? '<span class="badge-rx">Prescription needed</span>' : "";
    return `
      <article class="product-card">
        ${badge}
        <button class="wish-btn" type="button" data-wish="${product.id}" aria-pressed="${isSaved(product.id)}" aria-label="Save ${escapeHtml(product.name)}">${HEART_ICON}</button>
        <a href="product.html?id=${encodeURIComponent(product.id)}" aria-label="${escapeHtml(product.name)}">
          <div class="product-card__image" aria-hidden="true"><img src="${product.image}" alt="" loading="lazy" decoding="async"></div>
        </a>
        <div class="product-card__body">
          <h3><a href="product.html?id=${encodeURIComponent(product.id)}">${escapeHtml(product.name)}</a></h3>
          <small>${escapeHtml(product.pack)}</small>
          ${rx}
          <div class="price"><b>${formatPrice(product.price)}</b><s>${formatPrice(product.mrp)}</s></div>
          <button class="btn btn--sm" type="button" data-add="${product.id}">Add to order</button>
        </div>
      </article>`;
  }

  function renderBreadcrumbs(containerId, trail) {
    byId(containerId).innerHTML = "<ol>" + trail.map((step, index) => {
      const last = index === trail.length - 1;
      return last || !step.href
        ? `<li aria-current="page">${escapeHtml(step.label)}</li>`
        : `<li><a href="${step.href}">${escapeHtml(step.label)}</a></li>`;
    }).join("") + "</ol>";
  }

  function renderCategories() {
    byId("category-tiles").innerHTML = CATEGORIES.map((category) => `
      <a class="category-tile" href="category.html?slug=${encodeURIComponent(category.slug)}">
        <span class="category-tile__icon" aria-hidden="true">${category.icon}</span>
        <b>${escapeHtml(category.name)}</b>
        <small>${productsInCategory(category.name).length} products</small>
      </a>`).join("");
  }

  function renderHome() {
    renderCategories();
    byId("popular-grid").innerHTML = CONFIG.popularProductIds
      .map(findProduct).filter(Boolean).map(productCardHtml).join("");
  }

  /** Fills a "recently viewed" grid and hides its section when empty. */
  function renderRecent(gridId, sectionId, excludeId) {
    const items = state.recent.filter((id) => id !== excludeId).map(findProduct);
    byId(gridId).innerHTML = items.map(productCardHtml).join("");
    byId(sectionId).hidden = items.length === 0;
    observeReveal();
  }

  function renderCategoryChips() {
    const chip = (href, label, active) =>
      `<a class="chip" href="${href}"${active ? ' aria-current="page"' : ""}>${escapeHtml(label)}</a>`;
    byId("category-chips").innerHTML =
      chip("shop.html", "All", state.category === "All") +
      CATEGORIES.map((c) => chip(`category.html?slug=${encodeURIComponent(c.slug)}`, c.name, state.category === c.name)).join("");
  }

  const SORTERS = {
    featured: null,
    "price-asc": (a, b) => a.price - b.price,
    "price-desc": (a, b) => b.price - a.price,
    discount: (a, b) => discountPercent(b) - discountPercent(a),
    name: (a, b) => a.name.localeCompare(b.name),
  };

  function renderProductGrid() {
    const query = byId("search-input").value.trim().toLowerCase();
    const offersOnly = byId("filter-offers").checked;
    const withoutPrescription = byId("filter-otc").checked;

    const matches = PRODUCTS.filter((product) =>
      (state.category === "All" || product.category === state.category) &&
      (!query || `${product.name} ${product.category}`.toLowerCase().includes(query)) &&
      (!offersOnly || product.mrp > product.price) &&
      (!withoutPrescription || !product.prescription));
    const sorter = SORTERS[byId("sort-select").value];
    if (sorter) matches.sort(sorter);

    byId("product-grid").innerHTML = matches.length
      ? matches.map(productCardHtml).join("")
      : '<p class="empty">No medicine found. Try another filter, or send us its name on WhatsApp and we will check.</p>';
    const count = byId("list-count");
    if (count) count.textContent = `(${matches.length} products)`;
    observeReveal();
  }

  function renderListHeading(category) {
    const title = category ? category.name : "All medicines";
    const intro = category ? category.description : "Browse everything we keep. Pick a category or search by name.";
    byId("list-heading").innerHTML = `<h1>${escapeHtml(title)}</h1><p>${escapeHtml(intro)} <span id="list-count"></span></p>`;
  }

  function renderProductDetail(product) {
    const category = categoryOf(product);
    const rx = product.prescription ? '<span class="badge-rx">Prescription needed</span>' : "";
    byId("product-detail").innerHTML = `
      <div class="product-detail__image" aria-hidden="true"><img src="${product.image}" alt="" decoding="async"></div>
      <div>
        <a class="product-detail__category" href="category.html?slug=${encodeURIComponent(category.slug)}">${escapeHtml(product.category)}</a>
        <h1>${escapeHtml(product.name)}</h1>
        ${rx}
        <div class="price"><b>${formatPrice(product.price)}</b><s>${formatPrice(product.mrp)}</s><span>You save ${formatPrice(product.mrp - product.price)}</span></div>
        <table>
          <tr><th>Strength</th><td>${escapeHtml(product.strength)}</td></tr>
          <tr><th>Pack size</th><td>${escapeHtml(product.pack)}</td></tr>
          <tr><th>Expiry / warranty</th><td>${escapeHtml(product.expiry)}</td></tr>
          <tr><th>MRP</th><td>${formatPrice(product.mrp)}</td></tr>
          <tr><th>Our price</th><td>${formatPrice(product.price)}</td></tr>
        </table>
        <p>${escapeHtml(product.description)}</p>
        <p class="note">${escapeHtml(product.warning)} Please read the pack insert and follow your doctor’s advice.</p>
        <div class="actions mt-lg">
          <div class="quantity">
            <button type="button" data-qty-less aria-label="Less">−</button>
            <span data-qty-value>1</span>
            <button type="button" data-qty-more aria-label="More">+</button>
          </div>
          <button class="btn btn--accent" type="button" data-add-selected>Add to order</button>
          <button class="btn btn--ghost" type="button" data-order-now>Order this on WhatsApp</button>
        </div>
        <div class="actions mt-md">
          <button class="btn btn--ghost btn--sm btn-wish" type="button" data-wish="${product.id}" aria-pressed="${isSaved(product.id)}">${HEART_ICON}<span data-wish-label>${isSaved(product.id) ? "Saved" : "Save"}</span></button>
          <button class="btn btn--ghost btn--sm" type="button" data-share>Share</button>
        </div>
        <p class="note">Expiry is for the batch in stock today. We confirm it again when we pack your order.</p>
      </div>`;
    wireProductControls(product);

    const related = PRODUCTS.filter((item) => item.category === product.category && item.id !== product.id).slice(0, 4);
    byId("related-grid").innerHTML = related.map(productCardHtml).join("");
    byId("related-section").hidden = related.length === 0;
    observeReveal();
  }

  function wireProductControls(product) {
    const root = byId("product-detail");
    const quantityLabel = root.querySelector("[data-qty-value]");
    const orderNowButton = root.querySelector("[data-order-now]");
    const shareButton = root.querySelector("[data-share]");
    let quantity = 1;

    const sync = () => {
      quantityLabel.textContent = quantity;
      orderNowButton.dataset.wa =
        `Hello Hariom Pharmacy, I want to order:\n${product.name} (${product.pack}) x ${quantity} = ${formatPrice(product.price * quantity)}`;
    };
    root.querySelector("[data-qty-less]").onclick = () => { quantity = Math.max(1, quantity - 1); sync(); };
    root.querySelector("[data-qty-more]").onclick = () => { quantity = Math.min(CONFIG.maxQuantity, quantity + 1); sync(); };
    root.querySelector("[data-add-selected]").onclick = () => { changeCart(product.id, quantity); openCart(); };
    shareButton.onclick = () => shareProduct(product, shareButton);
    sync();
  }

  /** Native share sheet when available, otherwise copies the link. */
  async function shareProduct(product, button) {
    const text = `${product.name} – ${formatPrice(product.price)} at ${CONFIG.shopName}, ${CONFIG.area}`;
    if (navigator.share) {
      try { await navigator.share({ title: product.name, text, url: location.href }); } catch (error) { /* cancelled */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${location.href}`);
      button.textContent = "Link copied ✓";
    } catch (error) {
      button.textContent = "Copy the address bar link";
    }
    setTimeout(() => { button.textContent = "Share"; }, 2000);
  }


  /* ======================== Pages and routing ========================= */

  function showView(viewId) {
    VIEW_IDS.forEach((id) => {
      const view = byId(id);
      if (view) view.hidden = id !== viewId;
    });
  }

  function showHome(hash) {
    showView("view-home");
    setActiveNav("home");
    if (byId("recent-grid")) renderRecent("recent-grid", "recent-section");
    setPageMeta(HOME_META.title, HOME_META.description);
    setJsonLd(itemListSchema("Medicines at Hariom Pharmacy", PRODUCTS));
    const section = hash && byId(hash);
    if (section) section.scrollIntoView(); else window.scrollTo(0, 0);
  }

  function showCategories() {
    showView("view-categories");
    setActiveNav("categories");
    renderCategories();
    setPageMeta("Medicine Categories | " + CONFIG.shopName, "Browse medicine and health product categories at Hariom Pharmacy, Amaniganj, Ayodhya.");
    setJsonLd(null);
    window.scrollTo(0, 0);
  }

  function showList(category) {
    state.category = category ? category.name : "All";
    showView("view-list");
    setActiveNav(category ? "categories" : "shop");
    renderBreadcrumbs("list-breadcrumbs", [
      { label: "Home", href: "index.html" },
      { label: "Shop", href: category ? "shop.html" : null },
      ...(category ? [{ label: category.name }] : []),
    ]);
    renderListHeading(category);
    renderCategoryChips();
    renderProductGrid();

    const products = category ? productsInCategory(category.name) : PRODUCTS;
    const name = category ? category.name : "All medicines";
    setPageMeta(
      `${name} – Buy Online | ${CONFIG.shopName}, ${CONFIG.area}`,
      clip(`${category ? category.description : "Browse all medicines and health products."} ${products.length} products with price, strength and expiry. Delivery within ${CONFIG.deliveryRadiusKm} km of ${CONFIG.area}.`));
    setJsonLd(itemListSchema(name, products));
    window.scrollTo(0, 0);
  }

  function showProduct(product) {
    showView("view-product");
    setActiveNav("shop");
    renderBreadcrumbs("product-breadcrumbs", [
      { label: "Home", href: "index.html" },
      { label: "Shop", href: "shop.html" },
      { label: product.category, href: `category.html?slug=${encodeURIComponent(categoryOf(product).slug)}` },
      { label: product.name },
    ]);
    renderProductDetail(product);
    rememberRecentlyViewed(product.id);
    renderRecent("product-recent-grid", "product-recent-section", product.id);
    setPageMeta(
      `${product.name} – ${formatPrice(product.price)} | ${CONFIG.shopName}`,
      clip(`${product.name}, ${product.pack}. ${product.description} MRP ${formatPrice(product.mrp)}, our price ${formatPrice(product.price)}. Order on WhatsApp from ${CONFIG.shopName}, ${CONFIG.area}.`));
    setJsonLd({
      "@context": "https://schema.org",
      "@graph": [
        productSchema(product),
        breadcrumbSchema(["Home", "Shop", product.category, product.name]),
      ],
    });
    window.scrollTo(0, 0);
  }

  function showSaved() {
    showView("view-saved");
    setActiveNav("saved");
    renderSaved();
    setPageMeta(`Saved Medicines | ${CONFIG.shopName}`, "Your saved medicines at Hariom Pharmacy, Amaniganj, Ayodhya. Order your regular medicines again in a few taps.");
    setJsonLd(null);
    window.scrollTo(0, 0);
  }

  function showStaticPage(key) {
    const page = STATIC_PAGES[key];
    showView(page.viewId);
    setActiveNav(key);
    setPageMeta(`${page.title} | ${CONFIG.shopName}`, page.description);
    setJsonLd(null);
    window.scrollTo(0, 0);
  }

  function route(isInitialLoad = false) {
    const hash = location.hash.slice(1);
    setMobileMenuOpen(false);
    closeDropdowns();
    if (hash === "main" && !isInitialLoad) return; // skip link keeps the current page

    const fileName = location.pathname.split("/").pop().toLowerCase();
    const params = new URLSearchParams(location.search);
    if (fileName === "index.html" || !fileName) {
      const legacyProduct = /^p-(.+)$/.exec(hash);
      const legacyCategory = /^c-(.+)$/.exec(hash);
      const legacyPages = {
        shop: "shop.html",
        saved: "saved.html",
        orders: "orders.html",
        help: "help.html",
        contact: "contact.html",
        about: "about.html",
        prescription: "prescription.html",
        tools: "tools.html",
      };
      if (legacyProduct) {
        location.replace(`product.html?id=${encodeURIComponent(legacyProduct[1])}`);
        return;
      }
      if (legacyCategory) {
        location.replace(`category.html?slug=${encodeURIComponent(legacyCategory[1])}`);
        return;
      }
      if (legacyPages[hash]) {
        location.replace(legacyPages[hash]);
        return;
      }
      showHome(hash);
      return;
    }

    if (fileName === "shop.html") {
      state.category = "All";
      const search = byId("search-input");
      if (search) search.value = params.get("q") || "";
      showList(null);
      return;
    }
    if (fileName === "categories.html") {
      showCategories();
      return;
    }
    if (fileName === "category.html") {
      const category = findCategory(params.get("slug"));
      if (category) showList(category);
      else location.replace("categories.html");
      return;
    }
    if (fileName === "product.html") {
      const product = findProduct(params.get("id"));
      if (product) showProduct(product);
      else location.replace("shop.html");
      return;
    }
    if (fileName === "saved.html") { showSaved(); return; }
    if (fileName === "orders.html") { showOrders(); return; }

    const pageKey = fileName.replace(/\.html$/, "");
    if (STATIC_PAGES[pageKey]) showStaticPage(pageKey);
    else location.replace("index.html");
  }

  /** Highlights the current page in the header. */
  function setActiveNav(key) {
    document.querySelectorAll("[data-nav]").forEach((link) => {
      if (link.dataset.nav === key) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    document.querySelectorAll("[data-active-keys]").forEach((toggle) => {
      toggle.classList.toggle("is-active", toggle.dataset.activeKeys.split(" ").includes(key));
    });
  }

  function renderNavCategories() {
    const container = byId("nav-categories");
    if (!container) return;
    container.innerHTML = '<a href="categories.html" data-nav="categories">View all categories</a>' +
      CATEGORIES.map((category) =>
      `<a href="category.html?slug=${encodeURIComponent(category.slug)}"><span aria-hidden="true">${category.icon}</span>${escapeHtml(category.name)}</a>`).join("");
  }

  function closeDropdowns(except) {
    document.querySelectorAll(".nav-dropdown").forEach((dropdown) => {
      if (dropdown === except) return;
      dropdown.classList.remove("is-open");
      dropdown.querySelector(".nav-dropdown__toggle").setAttribute("aria-expanded", "false");
    });
  }

  function toggleDropdown(dropdown) {
    const open = !dropdown.classList.contains("is-open");
    closeDropdowns(dropdown);
    dropdown.classList.toggle("is-open", open);
    dropdown.querySelector(".nav-dropdown__toggle").setAttribute("aria-expanded", String(open));
  }

  /** Opens the shop page filtered by a search phrase (used by both search boxes). */
  function goToSearch(query) {
    const search = byId("search-input");
    if (search && location.pathname.endsWith("shop.html")) {
      search.value = query.trim();
      renderProductGrid();
      window.scrollTo(0, 0);
      return;
    }
    location.href = `shop.html?q=${encodeURIComponent(query.trim())}`;
  }

  /** Opens or closes the phone menu. The button's lines turn into an X (styled by aria-expanded). */
  function setMobileMenuOpen(open) {
    const menu = byId("mobile-menu");
    byId("menu-toggle").setAttribute("aria-expanded", String(open));
    menu.classList.remove("is-closing");
    if (open) { menu.hidden = false; return; }
    if (menu.hidden) return;

    // play the closing animation, then hide the menu
    menu.classList.add("is-closing");
    const finish = () => {
      if (!menu.classList.contains("is-closing")) return; // it was opened again meanwhile
      menu.hidden = true;
      menu.classList.remove("is-closing");
    };
    menu.addEventListener("animationend", finish, { once: true });
    setTimeout(finish, 300); // also covers reduced-motion, where no animation runs
  }


  /* =============================== Cart =============================== */

  const cartLines = () => Object.keys(state.cart).map((id) => ({ product: findProduct(id), quantity: state.cart[id] }));
  const cartCount = () => cartLines().reduce((sum, line) => sum + line.quantity, 0);
  const cartTotal = () => cartLines().reduce((sum, line) => sum + line.product.price * line.quantity, 0);

  function changeCart(id, delta) {
    const quantity = Math.min(CONFIG.maxQuantity, Math.max(0, (state.cart[id] || 0) + delta));
    if (quantity) {
      state.cart[id] = quantity;
      persist(db.put("cart", { id, quantity, updatedAt: Date.now() }));
    } else {
      delete state.cart[id];
      persist(db.remove("cart", id));
    }
    renderCartButton();
    if (!byId("cart-drawer").hidden) renderCart();
  }

  function renderCartButton() {
    const count = cartCount();
    const badge = byId("cart-count");
    badge.textContent = count;
    badge.hidden = count === 0;
    byId("cart-button").setAttribute("aria-label", count ? `View order, ${count} items` : "View order");
  }

  function renderCart() {
    const lines = cartLines();
    const lastOrderCount = state.orders.length ? state.orders[0].items.length : 0;
    const emptyHtml = `<p class="empty">Your order is empty.</p>` + (lastOrderCount
      ? `<button class="btn btn--ghost btn--sm" type="button" data-reorder>Reorder your last order (${lastOrderCount} items)</button>`
      : "");

    byId("cart-items").innerHTML = lines.length
      ? lines.map(({ product, quantity }) => `
          <div class="cart-item">
            <div>${escapeHtml(product.name)}<small>${escapeHtml(product.pack)} · ${formatPrice(product.price)} each</small></div>
            <div class="quantity">
              <button type="button" data-cart-change="-1" data-id="${product.id}" aria-label="Less">−</button>
              <span>${quantity}</span>
              <button type="button" data-cart-change="1" data-id="${product.id}" aria-label="More">+</button>
            </div>
          </div>`).join("")
      : emptyHtml;
    byId("cart-total").textContent = formatPrice(cartTotal());
    byId("cart-rx-warning").hidden = !lines.some((line) => line.product.prescription);
    byId("cart-send").disabled = lines.length === 0;
  }

  function openCart() {
    renderCart();
    openDialog("cart-drawer", "cart-close");
  }

  /** Puts the items of a past order back into the cart. */
  function addOrderToCart(order) {
    order.items.forEach((item) => {
      if (!findProduct(item.id)) return;
      const wanted = Math.min(item.quantity, CONFIG.maxQuantity);
      changeCart(item.id, Math.max(0, wanted - (state.cart[item.id] || 0)));
    });
  }

  function reorderLastOrder() {
    if (state.orders.length) addOrderToCart(state.orders[0]);
    renderCart();
  }

  /** The WhatsApp text for an order (also used to send a past order again). */
  function orderMessage(order) {
    const lines = order.items.map((item, index) =>
      `${index + 1}. ${item.name} (${item.pack}) x ${item.quantity} = ${formatPrice(item.price * item.quantity)}`);
    return [
      `Hello Hariom Pharmacy, I want to order (Order ID: ${order.id}):`,
      ...lines,
      `Total: ${formatPrice(order.total)}`,
      `Name: ${order.name || "Not given"}`,
      `Mode: ${order.mode}`,
      order.address && `Address: ${order.address}`,
    ].filter(Boolean).join("\n");
  }

  const cartSignature = () => cartLines().map(({ product, quantity }) => `${product.id}:${quantity}`).join(",");

  /** Saves the cart as an order in the history. Tapping send twice for the same cart keeps one order. */
  function recordOrder() {
    const latest = state.orders[0];
    const details = {
      name: byId("cart-name").value.trim(),
      mode: byId("cart-mode").value,
      address: byId("cart-address").value.trim(),
    };
    const sameOrder = latest &&
      latest.signature === cartSignature() &&
      latest.name === details.name &&
      latest.mode === details.mode &&
      latest.address === details.address &&
      Date.now() - latest.createdAt < 10 * 60 * 1000;
    saveProfile(details);
    if (sameOrder) return latest;

    const order = {
      id: "HP-" + Date.now().toString(36).toUpperCase(),
      createdAt: Date.now(),
      signature: cartSignature(),
      items: cartLines().map(({ product, quantity }) => ({
        id: product.id, name: product.name, pack: product.pack, price: product.price, quantity,
      })),
      total: cartTotal(),
      ...details,
      status: "WhatsApp draft prepared",
    };
    state.orders.unshift(order);
    persist(db.put("orders", order));
    return order;
  }

  function sendOrder() {
    if (!cartCount()) return;
    if (!byId("cart-radius-check").checked) {
      byId("cart-status").textContent =
        `Online orders are only for addresses within ${CONFIG.deliveryRadiusKm} km of our shop. Please tick the box to confirm your address is within ${CONFIG.deliveryRadiusKm} km.`;
      return;
    }
    const needsPrescription = cartLines().some((line) => line.product.prescription);
    openWhatsAppDialog(orderMessage(recordOrder()), { prescriptionHint: needsPrescription });
  }


  /* ============================ Saved list ============================ */

  function toggleWishlist(id) {
    if (isSaved(id)) {
      state.wishlist = state.wishlist.filter((item) => item !== id);
      persist(db.remove("wishlist", id));
    } else {
      state.wishlist = [id, ...state.wishlist];
      persist(db.put("wishlist", { id, savedAt: Date.now() }));
    }
    syncWishlistUi();
    const savedView = byId("view-saved");
    if (savedView && !savedView.hidden) renderSaved();
  }

  /** Keeps every heart button and the header count in step with the saved list. */
  function syncWishlistUi() {
    document.querySelectorAll("[data-wish]").forEach((button) => {
      const saved = isSaved(button.dataset.wish);
      button.setAttribute("aria-pressed", String(saved));
      const label = button.querySelector("[data-wish-label]");
      if (label) label.textContent = saved ? "Saved" : "Save";
    });
    const badge = byId("saved-count");
    badge.textContent = state.wishlist.length;
    badge.hidden = state.wishlist.length === 0;
  }

  function renderSaved() {
    const items = state.wishlist.map(findProduct);
    byId("saved-grid").innerHTML = items.map(productCardHtml).join("");
    byId("saved-empty").hidden = items.length > 0;
    byId("saved-actions").hidden = items.length === 0;
    observeReveal();
  }

  function rememberRecentlyViewed(id) {
    const before = state.recent;
    state.recent = [id, ...before.filter((item) => item !== id)].slice(0, CONFIG.recentLimit);
    persist(db.put("recent", { id, viewedAt: Date.now() }));
    before.filter((item) => !state.recent.includes(item)).forEach((item) => persist(db.remove("recent", item)));
  }


  /* ============================== History ============================= */

  const formatDateTime = (timestamp) => new Date(timestamp).toLocaleString("en-IN", {
    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
  });

  function orderCardHtml(order) {
    const items = order.items.map((item) =>
      `<li>${escapeHtml(item.name)} (${escapeHtml(item.pack)}) × ${item.quantity} · ${formatPrice(item.price * item.quantity)}</li>`).join("");
    return `
      <article class="history-card">
        <div class="history-card__head">
          <div><strong>Order ${escapeHtml(order.id)}</strong><span class="history-card__date">${formatDateTime(order.createdAt)}</span></div>
          <span class="status-pill">${escapeHtml(order.status === "Sent on WhatsApp" ? "WhatsApp draft prepared" : order.status)}</span>
        </div>
        <ul>${items}</ul>
        <div class="history-card__foot">
          <b>Total ${formatPrice(order.total)}</b>
          <div class="actions">
            <button class="btn btn--sm" type="button" data-order-again="${order.id}">Order again</button>
            <button class="btn btn--ghost btn--sm" type="button" data-order-resend="${order.id}">Send on WhatsApp again</button>
            <button class="btn btn--ghost btn--sm" type="button" data-order-delete="${order.id}">Delete</button>
          </div>
        </div>
      </article>`;
  }

  function prescriptionCardHtml(request) {
    const details = [request.name, request.phone, request.notes].filter(Boolean).map(escapeHtml).join(" · ");
    return `
      <article class="history-card">
        <div class="history-card__head">
          <div><strong>Request ${escapeHtml(request.id)}</strong><span class="history-card__date">${formatDateTime(request.createdAt)}</span></div>
          <span class="status-pill">WhatsApp draft prepared</span>
        </div>
        <p>📄 ${escapeHtml(request.fileName)}${details ? `<br>${details}` : ""}</p>
        <div class="actions"><button class="btn btn--ghost btn--sm" type="button" data-rx-delete="${request.id}">Delete</button></div>
      </article>`;
  }

  function renderOrders() {
    byId("orders-list").innerHTML = state.orders.map(orderCardHtml).join("");
    byId("orders-empty").hidden = state.orders.length > 0;
    byId("rx-history-list").innerHTML = state.prescriptions.map(prescriptionCardHtml).join("");
    byId("rx-history-section").hidden = state.prescriptions.length === 0;
    observeReveal();
  }

  function showOrders() {
    showView("view-orders");
    setActiveNav("orders");
    renderOrders();
    setPageMeta(`My Orders and History | ${CONFIG.shopName}`, "Your past orders and prescription requests at Hariom Pharmacy, Amaniganj, Ayodhya. Order your regular medicines again in one tap.");
    setJsonLd(null);
    window.scrollTo(0, 0);
  }

  function deleteOrder(id) {
    state.orders = state.orders.filter((order) => order.id !== id);
    persist(db.remove("orders", id));
    renderOrders();
  }

  function deletePrescriptionRequest(id) {
    state.prescriptions = state.prescriptions.filter((request) => request.id !== id);
    persist(db.remove("prescriptions", id));
    renderOrders();
  }

  /** Deletes everything stored on this device. Asks for a second tap to confirm. */
  let clearArmed = null;
  async function clearAllData(button) {
    if (!clearArmed) {
      button.textContent = "Tap again to delete everything";
      clearArmed = setTimeout(() => { clearArmed = null; button.textContent = "Delete all my saved data"; }, 4000);
      return;
    }
    clearTimeout(clearArmed);
    clearArmed = null;
    await db.clearAll();
    Object.assign(state, { cart: {}, wishlist: [], recent: [], orders: [], prescriptions: [], profile: {} });
    button.textContent = "Deleted ✓";
    setTimeout(() => { button.textContent = "Delete all my saved data"; }, 2000);
    renderCartButton();
    syncWishlistUi();
    if (byId("popular-grid")) renderHome();
    else if (byId("category-tiles")) renderCategories();
    if (byId("orders-list")) renderOrders();
  }


  /* =============================== Tools ============================== */

  function bmiCategory(bmi) {
    if (bmi < 18.5) return "Below the usual range (underweight)";
    if (bmi < 25) return "In the usual range (normal weight)";
    if (bmi < 30) return "Above the usual range (overweight)";
    return "Well above the usual range (obesity)";
  }

  function calculateBmi(event) {
    event.preventDefault();
    const heightCm = parseFloat(byId("bmi-height").value);
    const weightKg = parseFloat(byId("bmi-weight").value);
    const result = byId("bmi-result");
    result.hidden = false;
    if (!(heightCm >= 50 && heightCm <= 250 && weightKg >= 10 && weightKg <= 300)) {
      result.innerHTML = "<p>Please enter a height between 50 and 250 cm and a weight between 10 and 300 kg.</p>";
      return;
    }
    const bmi = weightKg / Math.pow(heightCm / 100, 2);
    result.innerHTML = `<div class="result__value">${bmi.toFixed(1)}</div><p><strong>${bmiCategory(bmi)}</strong></p><p class="note">BMI is a general guide for adults. Muscle, age and body type matter, so please ask your doctor what is right for you.</p>`;
  }

  function calculateRefill(event) {
    event.preventDefault();
    const unitsLeft = parseFloat(byId("refill-left").value);
    const perDay = parseFloat(byId("refill-daily").value);
    const name = byId("refill-name").value.trim() || "my medicine";
    const result = byId("refill-result");
    result.hidden = false;
    if (!(unitsLeft >= 1 && perDay > 0)) {
      result.innerHTML = "<p>Please enter how many you have left and how many you take each day.</p>";
      return;
    }
    const daysLeft = Math.floor(unitsLeft / perDay);
    const runOut = new Date();
    runOut.setDate(runOut.getDate() + daysLeft);
    const reorderBy = new Date(runOut);
    reorderBy.setDate(reorderBy.getDate() - 3);
    if (reorderBy < new Date()) reorderBy.setTime(Date.now());

    result.innerHTML = `
      <div class="result__value">${daysLeft} days</div>
      <p>Your ${escapeHtml(name)} will last until <strong>${formatDate(runOut)}</strong>. Order again by <strong>${formatDate(reorderBy)}</strong>.</p>
      <button class="btn btn--accent btn--sm" type="button" data-refill-remind>Remind me on WhatsApp</button>`;
    result.querySelector("[data-refill-remind]").onclick = () => openWhatsAppDialog(
      `Hello Hariom Pharmacy, please remind me to refill ${name} around ${formatDate(reorderBy)}. My stock will last until ${formatDate(runOut)}.`);
  }


  /* ============================ Prescription ========================== */

  let prescriptionPreviewUrl = null;

  function showPrescriptionPreview() {
    const file = byId("rx-file").files[0];
    const preview = byId("rx-preview");
    if (prescriptionPreviewUrl) URL.revokeObjectURL(prescriptionPreviewUrl);
    prescriptionPreviewUrl = null;
    if (!file) { preview.hidden = true; preview.innerHTML = ""; return; }
    preview.hidden = false;
    if (file.type.startsWith("image/")) {
      prescriptionPreviewUrl = URL.createObjectURL(file);
      preview.innerHTML = `<img src="${prescriptionPreviewUrl}" alt="Your prescription photo"><span>${escapeHtml(file.name)}</span>`;
    } else {
      preview.innerHTML = `<span>📄 ${escapeHtml(file.name)}</span>`;
    }
  }

  function sendPrescription() {
    const status = byId("rx-status");
    if (!byId("rx-file").files[0]) { status.textContent = "Please choose a photo or PDF of your prescription first."; return; }
    if (!byId("rx-radius").checked) {
      status.textContent = `Online orders are only for addresses within ${CONFIG.deliveryRadiusKm} km of our shop. Please tick the box to confirm.`;
      return;
    }
    status.textContent = "";
    const name = byId("rx-name").value.trim();
    const phone = byId("rx-phone").value.trim();
    const notes = byId("rx-notes").value.trim();
    const request = {
      id: "RX-" + Date.now().toString(36).toUpperCase(),
      createdAt: Date.now(),
      name, phone, notes,
      fileName: byId("rx-file").files[0].name,
    };
    state.prescriptions.unshift(request);
    persist(db.put("prescriptions", request));
    saveProfile({ name: name || state.profile.name, phone });
    openWhatsAppDialog([
      `Hello Hariom Pharmacy, I want to order medicines on my prescription (Request ID: ${request.id}).`,
      `Name: ${name || "Not given"}`,
      phone && `Phone: ${phone}`,
      notes && `Notes: ${notes}`,
      "I will attach the prescription photo in this chat.",
    ].filter(Boolean).join("\n"), { prescriptionHint: true });
  }


  /* ============================== WhatsApp ============================ */

  function openWhatsAppDialog(message, options = {}) {
    const text = encodeURIComponent(message);
    byId("wa-message").value = message;
    byId("wa-hint").hidden = !options.prescriptionHint;
    byId("wa-app-link").href = `whatsapp://send?phone=${CONFIG.whatsappNumber}&text=${text}`;
    byId("wa-web-link").href = `https://wa.me/${CONFIG.whatsappNumber}?text=${text}`;
    byId("wa-copy").textContent = "Copy message";
    openDialog("wa-dialog", "wa-copy");
  }

  async function copyWhatsAppMessage() {
    const field = byId("wa-message");
    let copied = false;
    try {
      await navigator.clipboard.writeText(field.value);
      copied = true;
    } catch (error) {
      field.select();
      try { copied = document.execCommand("copy"); } catch (fallbackError) { copied = false; }
    }
    byId("wa-copy").textContent = copied ? "Copied ✓" : "Press and hold the text to copy it";
  }


  /* ============================== Dialogs ============================= */

  const focusBeforeDialog = new Map();

  /** Shows a dialog, moves focus into it, and remembers where focus was. */
  function openDialog(id, focusTargetId) {
    focusBeforeDialog.set(id, document.activeElement);
    byId(id).hidden = false;
    byId(focusTargetId).focus();
  }

  /** Hides a dialog and gives focus back to the button that opened it. */
  function closeDialog(id) {
    const dialog = byId(id);
    if (dialog.hidden) return;
    dialog.hidden = true;
    const opener = focusBeforeDialog.get(id);
    focusBeforeDialog.delete(id);
    if (opener && opener.focus && document.contains(opener)) opener.focus();
  }

  /** Keeps the Tab key inside the open dialog. */
  function keepFocusInDialog(event) {
    if (event.key !== "Tab") return;
    const dialog = ["radius-dialog", "wa-dialog", "cart-drawer"].map(byId).find((element) => !element.hidden);
    if (!dialog) return;
    const items = [...dialog.querySelectorAll("a[href], button:not([disabled]), input:not([disabled]), select, textarea")]
      .filter((element) => element.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (!dialog.contains(document.activeElement) || (event.shiftKey && document.activeElement === first)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /** The delivery-area notice shown when the site opens. */
  function wireRadiusDialog() {
    const dialog = byId("radius-dialog");
    const confirmRadius = () => {
      const cartRadius = byId("cart-radius-check");
      const rxRadius = byId("rx-radius");
      if (cartRadius) cartRadius.checked = true;
      if (rxRadius) rxRadius.checked = true;
    };
    const rememberRadiusChoice = (choice) => {
      try { sessionStorage.setItem("hariom-radius-choice", choice); } catch (error) { /* optional session preference */ }
    };
    let previousChoice = null;
    try { previousChoice = sessionStorage.getItem("hariom-radius-choice"); } catch (error) { /* optional session preference */ }
    if (previousChoice) {
      dialog.hidden = true;
      if (previousChoice === "within") confirmRadius();
      return;
    }
    dialog.hidden = false;

    byId("radius-yes").onclick = () => {
      dialog.hidden = true;
      confirmRadius();
      rememberRadiusChoice("within");
    };
    byId("radius-no").onclick = () => {
      byId("radius-message").innerHTML =
        `Sorry, we cannot take online orders outside ${CONFIG.deliveryRadiusKm} km. Please visit our shop in ${CONFIG.area} or <a href="tel:+${CONFIG.whatsappNumber}">call ${CONFIG.phoneDisplay}</a>. You can still browse the site.`;
      const button = byId("radius-no");
      button.textContent = "Continue browsing";
      button.onclick = () => {
        dialog.hidden = true;
        rememberRadiusChoice("outside");
      };
    };
    byId("radius-yes").focus();
  }


  /* ============================ Shop status =========================== */

  /** Minutes since midnight in the shop's time zone, so visitors anywhere see the right status. */
  function shopMinutesNow(date = new Date()) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: CONFIG.timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(date);
    const value = (type) => Number(parts.find((part) => part.type === type).value);
    return value("hour") * 60 + value("minute");
  }

  function updateShopStatus() {
    const minutes = shopMinutesNow();
    const open = minutes >= CONFIG.openMinutes && minutes < CONFIG.closeMinutes;
    const closingSoon = open && CONFIG.closeMinutes - minutes <= 30;
    const label = byId("shop-status");
    label.classList.add("status-dot");
    label.classList.toggle("is-closed", !open);
    label.textContent = !open ? "Closed now · opens 9 am"
      : closingSoon ? "Closing soon · closes 11 pm"
      : "Open now · closes 11 pm";
  }


  /* ================== App install and automatic updates =================== */

  const isStandalone = () => matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  /** The hosted version ships a manifest. The one-file preview does not, so none of this runs there. */
  const isHostedApp = () => Boolean(document.querySelector('link[rel="manifest"]')) && location.protocol.startsWith("http");

  function showToast(message, duration = 2500) {
    const toast = byId("toast");
    toast.textContent = message;
    toast.hidden = false;
    setTimeout(() => { toast.hidden = true; }, duration);
  }

  /** "Install app" button, install bar, and the service worker that makes installing possible. */
  function setupAppInstall() {
    if (!isHostedApp()) return;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch((error) => {
        console.error("Could not register app offline support:", error);
      });
    }
    if (isStandalone()) return; // already running as an app

    const bar = byId("install-bar");
    const text = byId("install-bar-text");
    const barButton = byId("install-bar-button");
    const footerButton = byId("install-app");
    const hideAgainAfter = 14 * 24 * 60 * 60 * 1000; // a dismissed bar stays away for two weeks
    let promptEvent = null;

    const showBar = () => {
      if (Date.now() - (state.profile.installDismissedAt || 0) > hideAgainAfter) setTimeout(() => { bar.hidden = false; }, 3000);
    };
    const dismiss = () => { bar.hidden = true; saveProfile({ installDismissedAt: Date.now() }); };
    async function install() {
      if (!promptEvent) return;
      promptEvent.prompt();
      await promptEvent.userChoice;
      promptEvent = null;
      bar.hidden = true;
      footerButton.hidden = true;
    }

    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      promptEvent = event;
      footerButton.hidden = false;
      showBar();
    });
    window.addEventListener("appinstalled", () => { bar.hidden = true; footerButton.hidden = true; });
    footerButton.addEventListener("click", install);
    barButton.addEventListener("click", () => (promptEvent ? install() : dismiss()));
    byId("install-bar-close").addEventListener("click", dismiss);

    if (isIos()) { // iPhone and iPad cannot show an install prompt, so we explain the steps
      text.textContent = "On iPhone: tap Share, then “Add to Home Screen”.";
      barButton.textContent = "Got it";
      showBar();
    }
  }

  /**
   * Automatic updates. The app compares the version stamps (ETag, last-modified,
   * size) of the site files with the ones it started with. When you upload new
   * files, the app notices within a couple of minutes, or as soon as it is
   * reopened, and reloads itself. Cart, saved medicines and history stay in the
   * database. It waits while someone is typing or has a dialog open.
   */
  const UPDATE_FILES = [
    "index.html", "assets/css/style.css", "assets/js/products.js",
    "assets/js/db.js", "assets/js/app.js", "manifest.webmanifest",
  ];
  const UPDATE_CHECK_EVERY = 2 * 60 * 1000;
  let knownVersion = "";
  let updateWaiting = false;

  /** One string that changes whenever any site file changes. Empty if the server cannot be reached. */
  async function readSiteVersion() {
    try {
      const stamps = await Promise.all(UPDATE_FILES.map(async (file) => {
        const response = await fetch(file, { method: "HEAD", cache: "no-store" });
        if (!response.ok) throw new Error(file);
        return ["etag", "last-modified", "content-length"].map((name) => response.headers.get(name) || "").join("|");
      }));
      return stamps.join("~");
    } catch (error) {
      return "";
    }
  }

  function isSafeToReload() {
    const dialogOpen = ["cart-drawer", "wa-dialog"].some((id) => !byId(id).hidden);
    const field = document.activeElement;
    const typing = field && field.value && (field.tagName === "TEXTAREA" ||
      (field.tagName === "INPUT" && !["checkbox", "radio", "button", "submit", "file"].includes(field.type)));
    const prescriptionFile = byId("rx-file");
    return !dialogOpen && !typing && (!prescriptionFile || prescriptionFile.files.length === 0);
  }

  function applyUpdateIfSafe() {
    if (!updateWaiting || !isSafeToReload()) return;
    updateWaiting = false;
    try { sessionStorage.setItem("hariom-updated", "1"); } catch (error) { /* only used for the message */ }
    showToast("Updating to the newest version…", 1500);
    setTimeout(() => location.reload(), 1200);
  }

  async function checkForUpdate() {
    const latest = await readSiteVersion();
    if (!latest) return;
    if (!knownVersion) { knownVersion = latest; return; }
    if (latest !== knownVersion) updateWaiting = true;
    applyUpdateIfSafe();
  }

  function setupAutoUpdate() {
    if (!isHostedApp()) return;
    try {
      if (sessionStorage.getItem("hariom-updated")) {
        sessionStorage.removeItem("hariom-updated");
        showToast("Updated to the newest version ✓");
      }
    } catch (error) { /* the message is optional */ }
    readSiteVersion().then((version) => { knownVersion = version; });
    setInterval(() => { if (document.visibilityState === "visible") checkForUpdate(); }, UPDATE_CHECK_EVERY);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkForUpdate(); });
    window.addEventListener("online", checkForUpdate);
    window.addEventListener("hashchange", applyUpdateIfSafe); // a safe moment: the customer just moved to another page
  }


  /* ============================ Scroll effects ======================== */

  const REVEAL_SELECTOR = ".category-tile, .product-card, .services-grid > div, .smart-card, .steps li, .split .card, .trust-strip li";
  const revealObserver = window.IntersectionObserver && !matchMedia("(prefers-reduced-motion: reduce)").matches
    ? new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          revealObserver.unobserve(entry.target);
        });
      }, { threshold: 0.1 })
    : null;

  function observeReveal() {
    if (!revealObserver) return;
    document.querySelectorAll(REVEAL_SELECTOR).forEach((element) => {
      if (element.classList.contains("reveal")) return;
      element.classList.add("reveal");
      revealObserver.observe(element);
    });
  }

  /**
   * Back-to-top button. It appears after the visitor starts scrolling and a thin
   * ring around it fills as they move down the page (0 at the top, a full circle
   * at the bottom). Clicking it scrolls to the top and the ring empties again.
   */
  function setupBackToTop() {
    const button = byId("to-top");
    const ring = byId("to-top-progress");
    const circumference = 2 * Math.PI * ring.r.baseVal.value;
    const showAfter = 120; // pixels scrolled before the button appears
    const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
    let queued = false;

    ring.style.strokeDasharray = circumference;

    function update() {
      queued = false;
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      const progress = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
      ring.style.strokeDashoffset = circumference * (1 - progress);
      button.classList.toggle("is-visible", window.scrollY > showAfter);
    }

    // one update per frame keeps scrolling smooth
    function queueUpdate() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    }

    window.addEventListener("scroll", queueUpdate, { passive: true });
    window.addEventListener("resize", queueUpdate);
    if (window.ResizeObserver) new ResizeObserver(queueUpdate).observe(document.body); // page height changes

    button.addEventListener("click", () => {
      button.classList.remove("is-pressed");
      void button.offsetWidth; // restart the press animation
      button.classList.add("is-pressed");
      window.scrollTo({ top: 0, behavior: reduceMotion.matches ? "auto" : "smooth" });
    });
    button.addEventListener("animationend", () => button.classList.remove("is-pressed"));
    update();
  }


  /* ============================== Start-up ============================ */

  function handleDocumentClick(event) {
    const target = event.target.closest ? event.target : event.target.parentElement;
    if (!target.closest(".nav-dropdown")) closeDropdowns();

    const addButton = target.closest("[data-add]");
    if (addButton) {
      changeCart(addButton.dataset.add, 1);
      addButton.textContent = "Added ✓";
      setTimeout(() => { addButton.textContent = "Add to order"; }, 1200);
      return;
    }
    const wishButton = target.closest("[data-wish]");
    if (wishButton) {
      toggleWishlist(wishButton.dataset.wish);
      return;
    }
    const whatsappTrigger = target.closest("[data-wa]");
    if (whatsappTrigger) {
      event.preventDefault();
      openWhatsAppDialog(whatsappTrigger.dataset.wa);
      return;
    }
    const cartChange = target.closest("[data-cart-change]");
    if (cartChange) {
      changeCart(cartChange.dataset.id, Number(cartChange.dataset.cartChange));
      return;
    }
    if (target.closest("[data-reorder]")) { reorderLastOrder(); return; }
    const orderAgain = target.closest("[data-order-again]");
    if (orderAgain) {
      addOrderToCart(state.orders.find((order) => order.id === orderAgain.dataset.orderAgain));
      openCart();
      return;
    }
    const orderResend = target.closest("[data-order-resend]");
    if (orderResend) {
      openWhatsAppDialog(orderMessage(state.orders.find((order) => order.id === orderResend.dataset.orderResend)));
      return;
    }
    const orderDelete = target.closest("[data-order-delete]");
    if (orderDelete) { deleteOrder(orderDelete.dataset.orderDelete); return; }
    const rxDelete = target.closest("[data-rx-delete]");
    if (rxDelete) { deletePrescriptionRequest(rxDelete.dataset.rxDelete); return; }
    if (target.closest("[data-skip]")) {
      event.preventDefault();
      byId("main").focus();
    }
  }

  function bindEvents() {
    document.addEventListener("click", handleDocumentClick);
    document.addEventListener("keydown", keepFocusInDialog);
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      closeDropdowns();
      // close only the top-most dialog: the WhatsApp window sits above the cart
      closeDialog(byId("wa-dialog").hidden ? "cart-drawer" : "wa-dialog");
    });
    listen("search-input", "input", renderProductGrid);
    ["sort-select", "filter-offers", "filter-otc"].forEach((id) => listen(id, "change", renderProductGrid));
    listen("hero-search", "submit", (event) => {
      event.preventDefault();
      goToSearch(byId("hero-search-input").value);
    });
    listen("header-search", "submit", (event) => {
      event.preventDefault();
      goToSearch(byId("header-search-input").value);
    });
    listen("menu-toggle", "click", () =>
      setMobileMenuOpen(byId("menu-toggle").getAttribute("aria-expanded") !== "true"));
    document.querySelectorAll(".nav-dropdown__toggle").forEach((toggle) =>
      toggle.addEventListener("click", () => toggleDropdown(toggle.closest(".nav-dropdown"))));

    listen("cart-button", "click", openCart);
    listen("cart-close", "click", () => closeDialog("cart-drawer"));
    listen("cart-send", "click", sendOrder);
    listen("cart-drawer", "click", (event) => {
      if (event.target === byId("cart-drawer")) closeDialog("cart-drawer");
    });

    listen("wa-close", "click", () => closeDialog("wa-dialog"));
    listen("wa-copy", "click", copyWhatsAppMessage);
    listen("wa-dialog", "click", (event) => {
      if (event.target === byId("wa-dialog")) closeDialog("wa-dialog");
    });

    listen("saved-add-all", "click", () => {
      state.wishlist.forEach((id) => { if (!state.cart[id]) changeCart(id, 1); });
      openCart();
    });
    listen("clear-data", "click", (event) => clearAllData(event.currentTarget));
    listen("bmi-form", "submit", calculateBmi);
    listen("refill-form", "submit", calculateRefill);
    listen("rx-file", "change", showPrescriptionPreview);
    listen("rx-send", "click", sendPrescription);

    listen("contact-send", "click", () => {
      const name = byId("contact-name").value.trim();
      const message = byId("contact-message").value.trim() || "I need some help.";
      openWhatsAppDialog(`Hello Hariom Pharmacy, ${message}${name ? `\nName: ${name}` : ""}`);
    });
  }

  function setupChristmasTheme() {
    const STORAGE_KEY = "hariom-christmas-theme";
    let enabled = localStorage.getItem(STORAGE_KEY) !== "off";

    const removeTheme = () => {
      document.body.classList.remove("christmas-theme");
      document.querySelectorAll(".christmas-snow, .christmas-lights, .christmas-hero-santa, .christmas-promo").forEach((element) => element.remove());
      document.querySelectorAll(".christmas-logo-wrap").forEach((wrap) => {
        const logo = wrap.querySelector(".brand-logo");
        if (logo) wrap.replaceWith(logo);
      });
      const hero = byId("view-home")?.querySelector(".hero");
      const heading = hero?.querySelector("h1");
      const paragraph = hero?.querySelector(":scope > .container > p");
      if (heading?.dataset.originalHtml) heading.innerHTML = heading.dataset.originalHtml;
      if (paragraph?.dataset.originalHtml) paragraph.innerHTML = paragraph.dataset.originalHtml;
    };

    const enableTheme = () => {
      document.body.classList.add("christmas-theme");
      document.querySelectorAll(".brand-logo").forEach((logo) => {
        if (!logo.parentElement.classList.contains("christmas-logo-wrap")) {
          const wrap = document.createElement("span");
          wrap.className = "christmas-logo-wrap";
          logo.before(wrap);
          wrap.appendChild(logo);
        }
      });

      if (byId("view-home")?.querySelector(".hero") && !document.querySelector(".christmas-snow")) {
        const snow = document.createElement("div");
        snow.className = "christmas-snow";
        snow.setAttribute("aria-hidden", "true");
        for (let i = 0, count = window.innerWidth < 560 ? 8 : 18; i < count; i += 1) {
          const flake = document.createElement("i");
          flake.className = "snowflake";
          flake.style.setProperty("--snow-left", `${Math.random() * 100}%`);
          flake.style.setProperty("--snow-size", `${3 + Math.random() * 7}px`);
          flake.style.setProperty("--snow-opacity", `${0.38 + Math.random() * 0.62}`);
          flake.style.setProperty("--snow-duration", `${8 + Math.random() * 10}s`);
          flake.style.setProperty("--snow-delay", `${-Math.random() * 18}s`);
          const drift = -45 + Math.random() * 90;
          flake.style.setProperty("--snow-drift", `${drift}px`);
          flake.style.setProperty("--snow-drift-end", `${drift * -0.45}px`);
          snow.appendChild(flake);
        }
        document.body.appendChild(snow);
      }

      if (byId("view-home")?.querySelector(".hero") && !document.querySelector(".christmas-lights")) {
        const lights = document.createElement("div");
        lights.className = "christmas-lights";
        lights.setAttribute("aria-hidden", "true");
        for (let i = 0; i < 16; i += 1) {
          const bulb = document.createElement("i");
          bulb.style.left = `${(i / 15) * 100}%`;
          lights.appendChild(bulb);
        }
        document.body.appendChild(lights);
      }

      const hero = byId("view-home")?.querySelector(".hero");
      if (hero) {
        const heading = hero.querySelector("h1");
        const paragraph = hero.querySelector(":scope > .container > p");
        if (heading && !heading.dataset.originalHtml) heading.dataset.originalHtml = heading.innerHTML;
        if (paragraph && !paragraph.dataset.originalHtml) paragraph.dataset.originalHtml = paragraph.innerHTML;
        if (heading) heading.innerHTML = 'A Season of Care <span class="highlight">&amp; Happiness!</span>';
        if (paragraph) paragraph.textContent = "Your Health is Our Greatest Gift.";

        if (!hero.querySelector(".christmas-hero-santa")) {
          const santa = document.createElement("div");
          santa.className = "christmas-hero-santa";
          santa.setAttribute("aria-hidden", "true");
          santa.innerHTML = `<svg viewBox="0 0 220 250" role="img">
            <ellipse cx="108" cy="230" rx="74" ry="10" fill="#0b2d1d" opacity=".28"/>
            <g class="christmas-bag">
              <path d="M125 137c24-4 45 5 57 23 10 15 13 35 10 55-28 14-70 16-104 4-4-19-2-39 8-58 7-13 16-21 29-24z" fill="#d7b66a"/>
              <path d="M104 150c19 2 47 2 68 13" fill="none" stroke="#fff3c4" stroke-width="5" stroke-linecap="round"/>
              <path d="M132 156v50M122 164h20" stroke="#174a32" stroke-width="8" stroke-linecap="round"/>
            </g>
            <circle cx="98" cy="92" r="43" fill="#f2c8a5"/>
            <path d="M58 91c3-47 75-70 88-3-22-12-66-13-88 3z" fill="#b8202d"/>
            <path d="M64 85c14-16 48-27 72-10" fill="none" stroke="#fffdf7" stroke-width="16" stroke-linecap="round"/>
            <circle cx="137" cy="55" r="12" fill="#fffdf7"/>
            <path d="M44 100c10 8 23 12 34 11-4 23-24 34-39 21-12-10-10-25 5-32z" fill="#b8202d"/>
            <path d="M141 100c13-3 27 3 32 16 5 14-6 27-20 24-11-2-18-13-17-25z" fill="#b8202d"/>
            <circle cx="82" cy="91" r="4" fill="#174a32"/>
            <circle cx="112" cy="91" r="4" fill="#174a32"/>
            <path d="M86 112c9 8 21 8 29 0" fill="none" stroke="#fffdf7" stroke-width="5" stroke-linecap="round"/>
            <path d="M54 137c19-17 71-16 91 3l13 65H40z" fill="#b8202d"/>
            <path d="M92 136v68M54 151l83 11" fill="none" stroke="#fffdf7" stroke-width="10"/>
            <circle cx="98" cy="159" r="7" fill="#174a32"/>
            <circle cx="99" cy="186" r="7" fill="#174a32"/>
          </svg>`;
          hero.querySelector(".container").appendChild(santa);
        }

        if (!hero.nextElementSibling?.classList.contains("christmas-promo")) {
          const promo = document.createElement("aside");
          promo.className = "christmas-promo";
          promo.setAttribute("aria-label", "Christmas pharmacy promotion");
          promo.innerHTML = `<div class="container">
            <div class="christmas-promo__card">
              <div class="christmas-promo__icon" aria-hidden="true">🎁</div>
              <div>
                <h2>A Season of Care &amp; Happiness!</h2>
                <p>Your Health is Our Greatest Gift. Genuine medicines and trusted care for every family.</p>
              </div>
              <a class="btn" href="shop.html">Shop festive care</a>
            </div>
          </div>`;
          hero.after(promo);
        }
      }
    };

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "christmas-toggle";
    toggle.setAttribute("aria-label", "Toggle Christmas theme");
    toggle.setAttribute("aria-pressed", String(enabled));
    toggle.innerHTML = '<span class="christmas-toggle__icon" aria-hidden="true">🎄</span><span class="christmas-toggle__label">Theme</span>';
    const placeToggle = () => {
      if (window.matchMedia("(max-width: 560px)").matches) {
        document.querySelector(".mobile-menu .container")?.appendChild(toggle);
      } else {
        document.querySelector(".header-actions")?.prepend(toggle);
      }
    };
    placeToggle();
    window.matchMedia("(max-width: 560px)").addEventListener("change", placeToggle);
    toggle.addEventListener("click", () => {
      enabled = !enabled;
      localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
      toggle.setAttribute("aria-pressed", String(enabled));
      if (enabled) enableTheme();
      else removeTheme();
    });

    if (enabled) enableTheme();
    else removeTheme();
  }

  async function init() {
    const main = byId("main");
    if (main) {
      main.inert = true;
      main.setAttribute("aria-busy", "true");
    }
    setupChristmasTheme();
    bindEvents();
    wireRadiusDialog();
    route(true);
    await loadState();
    applyProfile();
    if (byId("popular-grid")) renderHome();
    else if (byId("category-tiles")) renderCategories();
    renderNavCategories();
    const query = byId("search-input");
    if (query) query.value = new URLSearchParams(location.search).get("q") || "";
    renderCartButton();
    syncWishlistUi();
    updateShopStatus();
    setInterval(updateShopStatus, 60 * 1000);
    setupBackToTop();
    setupAppInstall();
    setupAutoUpdate();
    window.addEventListener("hashchange", () => route());
    route(true);
    observeReveal();
    if (main) {
      main.inert = false;
      main.removeAttribute("aria-busy");
    }
    document.body.classList.remove("app-loading");
  }

  init();
})();
