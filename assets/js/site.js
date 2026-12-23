/* ============================================================
   Sparkle Heaven Accessories - site behaviour
   No libraries. Cart lives in the browser (localStorage).
   ============================================================ */
(function () {
  "use strict";

  var CFG = window.SHOP_CONFIG || {};
  var PRODUCTS = window.PRODUCTS || [];
  var CART_KEY = "sparkleheaven_cart_v1";

  /* ---------------- small helpers ---------------- */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function hasPrice(p) { return typeof p.price === "number" && isFinite(p.price); }

  function money(amount) {
    var symbol = CFG.currency || "\u20B9";
    var n = Math.round(amount * 100) / 100;
    return symbol + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  }

  function priceLabel(p) { return hasPrice(p) ? money(p.price) : "Price on WhatsApp"; }

  function bySlug(slug) {
    for (var i = 0; i < PRODUCTS.length; i++) if (PRODUCTS[i].slug === slug) return PRODUCTS[i];
    return null;
  }

  function photo(p, index) {
    var file = p.photos[(index || 0) % p.photos.length];
    if (!file) return "assets/img/favicon.svg";
    if (/^(https?:)?\/\//.test(file) || file.charAt(0) === "/" || file.indexOf("assets/") === 0) return file;
    return "assets/img/" + file;
  }

  function isGone(p) {
    return !!(window.SH_DB && window.SH_DB.soldOut && window.SH_DB.soldOut(p));
  }

  function toast(message) {
    var el = $("#toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast";
      el.className = "toast";
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove("show"); }, 2600);
  }

  var ICON = {
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"/></svg>',
    instagram: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none"/></svg>',
    whatsapp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 11.7a8.4 8.4 0 0 1-12.6 7.4L3.5 20.5l1.4-4.3A8.4 8.4 0 1 1 20.5 11.7Z"/><path d="M8.8 9.2c.3-.6.9-.6 1.2 0l.5 1c.1.3 0 .5-.2.7l-.4.4c.5 1 1.3 1.8 2.3 2.3l.4-.4c.2-.2.4-.3.7-.2l1 .5c.6.3.6.9 0 1.2-1.5.8-3.2.3-4.7-1.2s-2-3.2-1.3-4.7Z"/></svg>',
    bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8h12l-1 12H7L6 8Z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/></svg>',
    heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9Z"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6.3 6.3l2.8 2.8M14.9 14.9l2.8 2.8M17.7 6.3l-2.8 2.8M9.1 14.9l-2.8 2.8"/></svg>',
    upi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18"/><path d="M7 15h4"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 5.5A1.5 1.5 0 0 0 13.5 4H6a2 2 0 0 0-2 2v7.5A1.5 1.5 0 0 0 5.5 15"/></svg>'
  };

  /* ---------------- cart storage ---------------- */

  function readCart() {
    try {
      var raw = localStorage.getItem(CART_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function (line) { return bySlug(line.slug); })
        .map(function (line) { return { slug: line.slug, qty: Math.max(1, Math.min(99, parseInt(line.qty, 10) || 1)) }; });
    } catch (err) {
      return [];
    }
  }

  function writeCart(lines) {
    try { localStorage.setItem(CART_KEY, JSON.stringify(lines)); } catch (err) { /* private mode */ }
    paintCartCount();
  }

  function cartCount() {
    return readCart().reduce(function (sum, line) { return sum + line.qty; }, 0);
  }

  function addToCart(slug, qty) {
    var lines = readCart();
    var found = null;
    for (var i = 0; i < lines.length; i++) if (lines[i].slug === slug) found = lines[i];
    if (found) found.qty = Math.min(99, found.qty + (qty || 1));
    else lines.push({ slug: slug, qty: Math.max(1, qty || 1) });
    writeCart(lines);
  }

  function setQty(slug, qty) {
    var lines = readCart();
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].slug === slug) {
        if (qty <= 0) lines.splice(i, 1);
        else lines[i].qty = Math.min(99, qty);
        break;
      }
    }
    writeCart(lines);
  }

  function removeLine(slug) {
    writeCart(readCart().filter(function (line) { return line.slug !== slug; }));
  }

  function paintCartCount() {
    var count = cartCount();
    $$("[data-cart-count]").forEach(function (el) {
      el.textContent = count;
      el.hidden = count === 0;
    });
  }

  /* ---------------- order text ---------------- */

  function cartLines() {
    return readCart().map(function (line) {
      return { product: bySlug(line.slug), qty: line.qty };
    });
  }

  function cartTotals() {
    var lines = cartLines();
    var allPriced = lines.length > 0;
    var total = 0;
    lines.forEach(function (line) {
      if (hasPrice(line.product)) total += line.product.price * line.qty;
      else allPriced = false;
    });
    return { lines: lines, total: total, allPriced: allPriced, count: cartCount() };
  }

  function orderMessage(details, orderNo) {
    var totals = cartTotals();
    var out = ["New order from the website" + (orderNo ? " (" + orderNo + ")" : ""), ""];
    totals.lines.forEach(function (line, i) {
      out.push((i + 1) + ". " + line.product.name + " x" + line.qty +
        (hasPrice(line.product) ? " - " + money(line.product.price * line.qty) : ""));
      out.push("   " + productUrl(line.product.slug));
    });
    out.push("", "Photos of every piece are at the links above.");
    if (totals.allPriced) out.push("", "Items total: " + money(totals.total));
    else out.push("", "Items total: to be confirmed");
    var d = details || {};
    var extras = [];
    if (d.name) extras.push("Name: " + d.name);
    if (d.phone) extras.push("Phone: " + d.phone);
    if (d.address) extras.push("Address: " + d.address);
    if (d.notes) extras.push("Notes: " + d.notes);
    if (extras.length) out.push("", extras.join("\n"));
    return out.join("\n");
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (err) { return false; }
  }

  function siteBase() {
    return window.location.origin + window.location.pathname.replace(/[^/]*$/, "");
  }

  function productUrl(slug) {
    return siteBase() + "product.html?p=" + encodeURIComponent(slug);
  }

  function whatsappLink(text) {
    var number = (CFG.whatsapp || "").replace(/[^0-9]/g, "");
    if (!number) return "";
    return "https://wa.me/" + number + "?text=" + encodeURIComponent(text);
  }

  function upiLink(amount, note) {
    var upi = CFG.upi || {};
    if (!upi.upiId) return "";
    var params = ["pa=" + encodeURIComponent(upi.upiId), "pn=" + encodeURIComponent(upi.payeeName || CFG.brand), "cu=INR"];
    if (amount > 0) params.push("am=" + encodeURIComponent(amount.toFixed(2)));
    if (note) params.push("tn=" + encodeURIComponent(note.slice(0, 50)));
    return "upi://pay?" + params.join("&");
  }

  /* ---------------- razorpay slot ----------------
     Not wired up. Read README.md, "Wiring in Razorpay".
     When CFG.razorpay.enabled is true and a keyId is set,
     this opens Razorpay Checkout for the cart total. The
     order still has to reach the shop: the handler below
     copies the order text so it can be sent on WhatsApp.
     ---------------------------------------------- */
  function payWithRazorpay(orderText) {
    var rz = CFG.razorpay || {};
    if (!rz.enabled || !rz.keyId) {
      toast("Online payment is not switched on yet. Order on WhatsApp.");
      return;
    }
    var totals = cartTotals();
    if (!totals.allPriced || totals.total <= 0) {
      toast("Add prices in products.js before taking online payment.");
      return;
    }
    loadScript(rz.checkoutScript).then(function () {
      var checkout = new window.Razorpay({
        key: rz.keyId,
        amount: Math.round(totals.total * 100),
        currency: "INR",
        name: CFG.brand,
        description: totals.count + " item" + (totals.count === 1 ? "" : "s"),
        prefill: {},
        notes: { order: orderText.slice(0, 1000) },
        handler: function (response) {
          copyText(orderText + "\n\nRazorpay payment id: " + (response.razorpay_payment_id || ""));
          toast("Payment received. Order copied - send it on WhatsApp.");
        },
        theme: { color: "#c4698c" }
      });
      checkout.open();
    }, function () {
      toast("Could not load the payment window. Order on WhatsApp.");
    });
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  /* ---------------- shared chrome ---------------- */

  function initChrome() {
    paintCartCount();

    var toggle = $("[data-menu-toggle]");
    var nav = $("[data-mobile-nav]");
    if (toggle && nav) {
      toggle.addEventListener("click", function () {
        var open = nav.classList.toggle("open");
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
      });
    }

    var year = $("[data-year]");
    if (year) year.textContent = new Date().getFullYear();

    /* Footer / header links that depend on config. */
    $$("[data-instagram-link]").forEach(function (a) { a.href = CFG.instagramUrl || "#"; });
  }

  /* ---------------- product cards ---------------- */

  function cardHTML(p) {
    return '' +
      '<article class="card">' +
        '<a class="card-media" href="product.html?p=' + encodeURIComponent(p.slug) + '" aria-label="' + esc(p.name) + '">' +
          '<img src="' + esc(photo(p)) + '" alt="' + esc(p.name) + '" loading="lazy" width="1080" height="1080">' +
          '<span class="card-tag">' + esc(p.category) + '</span>' +
          (isGone(p) ? '<span class="card-tag card-tag-sold">Sold out</span>' : '') +
        '</a>' +
        '<div class="card-body">' +
          '<a class="card-title" href="product.html?p=' + encodeURIComponent(p.slug) + '">' + esc(p.name) + '</a>' +
          '<span class="card-price' + (hasPrice(p) ? '' : ' is-dm') + '">' + esc(priceLabel(p)) + '</span>' +
          '<span class="card-blurb">' + esc(p.blurb) + '</span>' +
          '<a class="card-cta" href="product.html?p=' + encodeURIComponent(p.slug) + '">View piece ' + ICON.arrow + '</a>' +
        '</div>' +
      '</article>';
  }

  function renderInto(selector, list) {
    var host = $(selector);
    if (!host) return;
    host.innerHTML = list.map(cardHTML).join("");
  }

  /* ---------------- home page ---------------- */

  function initHome() {
    var newest = PRODUCTS.slice(0, 4);
    renderInto("[data-new-in]", newest);

    var feed = $("#feed-grid");
    if (feed) {
      var picks = PRODUCTS.slice(0, 6);
      feed.innerHTML = picks.map(function (p) {
        return '<a href="' + esc(p.instagram) + '" target="_blank" rel="noopener" aria-label="' + esc(p.name) + ' on Instagram">' +
          '<img src="' + esc(photo(p)) + '" alt="' + esc(p.name) + '" loading="lazy" width="1080" height="1080"></a>';
      }).join("");
    }
  }

  /* ---------------- shop page ---------------- */

  function initShop() {
    var host = $("#shop-grid");
    if (!host) return;
    var chips = $$("[data-filter]");
    var countEl = $("#result-count");
    var active = "All";

    function apply() {
      var list = active === "All" ? PRODUCTS : PRODUCTS.filter(function (p) { return p.category === active; });
      host.innerHTML = list.map(cardHTML).join("");
      if (countEl) countEl.textContent = list.length + (list.length === 1 ? " piece" : " pieces");
      chips.forEach(function (chip) {
        var on = chip.getAttribute("data-filter") === active;
        chip.classList.toggle("active", on);
        chip.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }

    chips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        active = chip.getAttribute("data-filter");
        apply();
      });
    });

    var params = new URLSearchParams(window.location.search);
    var cat = params.get("category");
    if (cat && (cat === "All" || PRODUCTS.some(function (p) { return p.category === cat; }))) active = cat;

    apply();
  }

  /* ---------------- product page ---------------- */

  function initProduct() {
    var host = $("#pdp");
    if (!host) return;

    var params = new URLSearchParams(window.location.search);
    var slug = params.get("p");
    var product = bySlug(slug);

    if (!product) {
      host.innerHTML = '<div class="empty" style="grid-column:1/-1"><h2>That piece has moved</h2>' +
        '<p>It may have sold or been renamed. The full collection is on the shop page.</p>' +
        '<a class="btn btn-primary" href="shop.html">See the collection</a></div>';
      return;
    }

    document.title = product.name + " - " + CFG.brand;
    var metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute("content", product.blurb);

    /* point the share tags and the canonical link at this exact piece */
    var pageUrl = window.location.origin + window.location.pathname + "?p=" + encodeURIComponent(product.slug);
    var canon = document.querySelector('link[rel="canonical"]');
    if (canon) canon.setAttribute("href", pageUrl);
    var ogUrl = document.querySelector('meta[property="og:url"]');
    if (ogUrl) ogUrl.setAttribute("content", pageUrl);
    var ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute("content", product.name + " - " + CFG.brand);
    var ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute("content", product.blurb);
    var ogImg = document.querySelector('meta[property="og:image"]');
    if (ogImg) ogImg.setAttribute("content", window.location.origin + window.location.pathname.replace(/product\.html$/, "") + "assets/img/" + product.photos[0]);

    var crumb = $("#crumb-name");
    if (crumb) crumb.textContent = product.name;

    var upi = CFG.upi || {};

    var facts = (product.details || []).map(function (d) {
      return '<li>' + ICON.check + '<span>' + esc(d) + '</span></li>';
    }).join("");

    var colours = (product.colours || []).length
      ? '<div class="colours">' + product.colours.map(function (c) { return '<span class="colour-pill">' + esc(c) + '</span>'; }).join("") + '</div>'
      : '';

    var payBlock = upi.upiId
      ? '<div class="pay-note">' + ICON.upi + '<span><strong>Pay by UPI</strong><br>Confirm the total on WhatsApp, then pay to <strong>' + esc(upi.upiId) + '</strong> and send the screenshot. No COD.</span></div>'
      : '<div class="pay-note">' + ICON.heart + '<span><strong>How ordering works</strong><br>Tap Order on WhatsApp and the message arrives already written, with the link to this piece. Price, delivery and colour are confirmed there, then you pay. No COD.</span></div>';

    host.innerHTML = '' +
      '<div class="pdp-media"><img src="' + esc(photo(product)) + '" alt="' + esc(product.name) + '" width="1080" height="1080"></div>' +
      '<div class="pdp-info">' +
        '<p class="eyebrow">' + esc(product.category) + '</p>' +
        '<h1 class="pdp-title">' + esc(product.name) + '</h1>' +
        '<div class="pdp-price' + (hasPrice(product) ? '' : ' is-dm') + '">' + esc(priceLabel(product)) + '</div>' +
        (window.SH_DB ? '<p class="stock-note">' + esc(window.SH_DB.stockLabel(product)) + '</p>' : '') +
        '<p class="pdp-desc">' + esc(product.description) + '</p>' +
        colours +
        '<ul class="pdp-facts">' + facts + '</ul>' +
        '<p class="care-note">Care: handmade beads and plated charms last longer kept away from water and perfume, and stored flat.</p>' +
        '<div class="buy-box">' +
          '<div class="buy-row">' +
            '<div class="qty" role="group" aria-label="Quantity">' +
              '<button type="button" data-qty-down aria-label="One less">&minus;</button>' +
              '<span id="pdp-qty">1</span>' +
              '<button type="button" data-qty-up aria-label="One more">+</button>' +
            '</div>' +
            '<button class="btn btn-primary" style="flex:1" type="button" data-add>Add to bag ' + ICON.bag + '</button>' +
          '</div>' +
          '<button class="btn btn-rose btn-block" type="button" data-order-wa>' + ICON.whatsapp + ' Order this piece on WhatsApp</button>' +
        '</div>' +
        payBlock +
      '</div>';

    var qty = 1;
    var qtyEl = $("#pdp-qty");
    if (qtyEl) {
      $("[data-qty-up]").addEventListener("click", function () { qty = Math.min(99, qty + 1); qtyEl.textContent = qty; });
      $("[data-qty-down]").addEventListener("click", function () { qty = Math.max(1, qty - 1); qtyEl.textContent = qty; });
      $("[data-add]").addEventListener("click", function () {
        addToCart(product.slug, qty);
        toast(qty + " x " + product.name + " added to your bag");
      });
    }

    if (isGone(product)) {
      var buyBox = $(".buy-box");
      if (buyBox) {
        buyBox.innerHTML = '<p class="pay-note"><strong>Sold out for now</strong><br>This piece has gone. Message the shop on WhatsApp to ask when the next one is ready, or pick another piece from the collection.</p>' +
          '<a class="btn btn-soft btn-block" href="shop.html">See the collection</a>';
      }
    }

    function pieceText() {
      return "Hi! I would like to order:\n\n1. " + product.name + " (" + product.category + ") x" + qty +
        "\n   " + productUrl(product.slug) +
        "\n\nPhotos of every piece are at the links above.";
    }

    var waBtn = $("[data-order-wa]");
    if (waBtn) {
      waBtn.addEventListener("click", function () {
        var link = whatsappLink(pieceText());
        if (!link) { toast("WhatsApp is not set up yet."); return; }
        window.open(link, "_blank", "noopener");
      });
    }

    if (!CFG.whatsapp) {
      var addOnly = $("[data-order-wa]");
      if (addOnly) addOnly.hidden = true;
    }

    var related = PRODUCTS.filter(function (p) { return p.slug !== product.slug && p.category === product.category; })
      .concat(PRODUCTS.filter(function (p) { return p.slug !== product.slug && p.category !== product.category; }))
      .slice(0, 4);
    renderInto("[data-related]", related);
  }

  /* ---------------- cart page ---------------- */

  function initCart() {
    var host = $("#cart-body");
    if (!host) return;

    function render() {
      var totals = cartTotals();

      if (!totals.lines.length) {
        host.innerHTML = '<div class="empty"><h2>Your bag is empty</h2>' +
          '<p>Pick a piece from the collection and it will wait here.</p>' +
          '<a class="btn btn-primary" href="shop.html">See the collection</a></div>';
        return;
      }

      var items = totals.lines.map(function (line) {
        var p = line.product;
        return '<div class="cart-item">' +
          '<img src="' + esc(photo(p)) + '" alt="' + esc(p.name) + '" width="78" height="78">' +
          '<div>' +
            '<a class="cart-item-name" href="product.html?p=' + encodeURIComponent(p.slug) + '">' + esc(p.name) + '</a>' +
            '<div class="cart-item-meta">' + esc(p.category) + ' &middot; ' + esc(priceLabel(p)) + '</div>' +
          '</div>' +
          '<div class="cart-item-controls">' +
            '<div class="qty" role="group" aria-label="Quantity for ' + esc(p.name) + '">' +
              '<button type="button" data-line-down="' + esc(p.slug) + '" aria-label="One less">&minus;</button>' +
              '<span>' + line.qty + '</span>' +
              '<button type="button" data-line-up="' + esc(p.slug) + '" aria-label="One more">+</button>' +
            '</div>' +
            '<button class="remove-btn" type="button" data-remove="' + esc(p.slug) + '">Remove</button>' +
          '</div>' +
        '</div>';
      }).join("");

      var summaryRows = totals.lines.map(function (line) {
        return '<div class="summary-row"><span>' + esc(line.product.name) + ' &times; ' + line.qty + '</span>' +
          '<span>' + (hasPrice(line.product) ? esc(money(line.product.price * line.qty)) : 'on WhatsApp') + '</span></div>';
      }).join("");

      var totalRow = totals.allPriced
        ? '<div class="summary-total"><span>Items total</span><span>' + esc(money(totals.total)) + '</span></div>'
        : '<div class="summary-total"><span>Items total</span><span>Confirmed on WhatsApp</span></div>';

      var upi = CFG.upi || {};
      var upiBlock = upi.upiId
        ? '<div class="divider-or">or pay by UPI</div>' +
          '<div class="upi-box">' +
            (upi.qrImage ? '<img src="' + esc(upi.qrImage) + '" alt="UPI QR code for ' + esc(upi.payeeName || CFG.brand) + '" width="156" height="156">' : '') +
            '<div class="upi-id"><span>' + esc(upi.upiId) + '</span><button class="remove-btn" type="button" data-copy-upi>Copy</button></div>' +
            '<p>Pay ' + (totals.allPriced ? esc(money(totals.total)) : 'the amount confirmed on WhatsApp') + ' and send the screenshot on WhatsApp. Your order is packed once payment shows.</p>' +
            (upiLink(totals.allPriced ? totals.total : 0, "Order " + totals.count + " item")
              ? '<a class="btn btn-soft btn-block" href="' + esc(upiLink(totals.allPriced ? totals.total : 0, "Order " + totals.count + " item")) + '">' + ICON.upi + ' Open UPI app</a>' : '') +
          '</div>'
        : '';

      var rz = CFG.razorpay || {};
      var rzBlock = rz.enabled
        ? '<button class="btn btn-rose btn-block" type="button" data-pay-online>Pay online</button>'
        : '';

      host.innerHTML = '' +
        '<div>' +
          '<div class="cart-list">' + items + '</div>' +
          '<p class="result-count" style="margin:16px 0 0">' + totals.count + ' item' + (totals.count === 1 ? '' : 's') + ' in your bag</p>' +
        '</div>' +
        '<div class="summary">' +
          '<h2>Your order</h2>' +
          summaryRows +
          totalRow +
          '<div class="form-grid">' +
            '<div class="field"><label for="o-name">Name</label><input id="o-name" type="text" autocomplete="name" placeholder="Your name"></div>' +
            '<div class="field"><label for="o-phone">Phone</label><input id="o-phone" type="tel" autocomplete="tel" placeholder="10-digit number"></div>' +
            '<div class="field field-full"><label for="o-address">Delivery address</label><textarea id="o-address" placeholder="House, street, city, PIN code"></textarea></div>' +
            '<div class="field field-full"><label for="o-notes">Notes (optional)</label><input id="o-notes" type="text" placeholder="Colour, gift note, anything else"></div>' +
          '</div>' +
          '<button class="btn btn-primary btn-block" type="button" data-send-wa>' + ICON.whatsapp + ' Send order on WhatsApp</button>' +
          '<p class="summary-note">' + esc(CFG.orderNote) + '</p>' +
          upiBlock +
          rzBlock +
        '</div>';

      bindCartEvents();
    }

    function details() {
      return {
        name: ($("#o-name") || {}).value || "",
        phone: ($("#o-phone") || {}).value || "",
        address: ($("#o-address") || {}).value || "",
        notes: ($("#o-notes") || {}).value || ""
      };
    }

    function bindCartEvents() {
      $$("[data-line-up]").forEach(function (b) {
        b.addEventListener("click", function () {
          var slug = b.getAttribute("data-line-up");
          var line = readCart().filter(function (l) { return l.slug === slug; })[0];
          setQty(slug, (line ? line.qty : 0) + 1);
          render();
        });
      });
      $$("[data-line-down]").forEach(function (b) {
        b.addEventListener("click", function () {
          var slug = b.getAttribute("data-line-down");
          var line = readCart().filter(function (l) { return l.slug === slug; })[0];
          setQty(slug, (line ? line.qty : 1) - 1);
          render();
        });
      });
      $$("[data-remove]").forEach(function (b) {
        b.addEventListener("click", function () {
          removeLine(b.getAttribute("data-remove"));
          render();
        });
      });

      var sendWa = $("[data-send-wa]");
      if (sendWa) {
        sendWa.addEventListener("click", function () {
          var d = details();
          var name = (d.name || "").trim();
          var phone = (d.phone || "").replace(/[^0-9]/g, "");
          if (name.length < 2) { toast("Add your name so the shop knows who is ordering."); var nEl = $("#o-name"); if (nEl) nEl.focus(); return; }
          if (phone.length < 10) { toast("Add a phone number the shop can reach you on."); var pEl = $("#o-phone"); if (pEl) pEl.focus(); return; }

          var lines = cartLines();
          sendWa.disabled = true;

          function finish(orderNo, saved) {
            var link = whatsappLink(orderMessage(d, orderNo));
            if (!link) { toast("WhatsApp is not set up yet."); sendWa.disabled = false; return; }
            writeCart([]);
            window.open(link, "_blank", "noopener");
            host.innerHTML = '<div class="empty"><h2>' + (orderNo ? "Order " + esc(orderNo) + " saved" : "Your order is ready") + '</h2>' +
              '<p>' + (saved
                ? "The shop has it on record and WhatsApp opens with the same order written out. Tap send there, and the shop replies with the price and delivery."
                : "WhatsApp opens with the order written out. Tap send there, and the shop replies with the price and delivery.") + '</p>' +
              '<a class="btn btn-primary" href="account.html">Your orders</a> <a class="btn btn-soft" href="shop.html">Keep shopping</a></div>';
          }

          if (window.SH_DB && window.SH_DB.enabled() && lines.length) {
            window.SH_DB.placeOrder(lines, d).then(function (res) {
              finish(res && res.order_no, true);
            }, function () {
              finish(null, false);
              toast("The order could not be saved online, but WhatsApp still has it.");
            });
          } else {
            finish(null, false);
          }
        });
      }


      var copyUpi = $("[data-copy-upi]");
      if (copyUpi) {
        copyUpi.addEventListener("click", function () {
          copyText(CFG.upi.upiId).then(function (ok) { toast(ok ? "UPI ID copied" : "Select and copy the UPI ID"); });
        });
      }

      var pay = $("[data-pay-online]");
      if (pay) {
        pay.addEventListener("click", function () { payWithRazorpay(orderMessage(details())); });
      }
    }

    render();
  }

  /* ---------------- boot ---------------- */

  function start() {
    initChrome();
    initHome();
    initShop();
    initProduct();
    initCart();
  }

  document.addEventListener("DOMContentLoaded", function () {
    var db = window.SH_DB;
    if (db && db.enabled && db.enabled()) {
      var started = false;
      var go = function () { if (started) return; started = true; start(); };
      db.ready.then(function (ok) {
        if (ok) {
          var live = db.products();
          if (live && live.length) { PRODUCTS = live; window.PRODUCTS = live; }
        }
        go();
      }, go);
      setTimeout(go, 4000);
    } else {
      start();
    }
  });

  window.SHOP = {
    addToCart: addToCart,
    cartCount: cartCount,
    orderMessage: orderMessage
  };
})();
