/* Shop admin: orders, customers, stock and what to make next */
(function () {
  "use strict";
  var db = window.SH_DB;
  var host = document.getElementById("admin-body");
  if (!host) return;

  var STATUSES = ["new", "confirmed", "packed", "shipped", "delivered", "cancelled"];
  var AVAIL = [
    { v: "made_to_order", t: "Made to order" },
    { v: "in_stock", t: "In stock" },
    { v: "sold_out", t: "Sold out" },
    { v: "hidden", t: "Hidden from shop" }
  ];
  var state = { tab: "orders", orders: [], products: [], profiles: [], loading: true, error: null };

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function money(n) {
    if (n === null || n === undefined || n === "") return "—";
    return "\u20B9" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  }
  function when(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) + ", " +
      d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  }
  function daysAgo(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    var diff = Math.floor((Date.now() - d.getTime()) / 86400000);
    if (diff <= 0) return "today";
    if (diff === 1) return "yesterday";
    return diff + " days ago";
  }
  function waLink(phone) {
    var digits = String(phone || "").replace(/[^0-9]/g, "");
    if (digits.length === 10) digits = "91" + digits;
    return digits.length >= 11 ? "https://wa.me/" + digits : "";
  }

  if (!db || !db.enabled()) {
    host.innerHTML = '<div class="auth-card" style="max-width:470px;margin:0 auto"><h2 style="font-family:var(--display);margin:0 0 6px">Database unreachable</h2><p class="muted">The shop database cannot be reached right now, so the dashboard cannot load.</p></div>';
    return;
  }

  host.innerHTML = '<p class="empty-note">Checking your access…</p>';

  db.refreshSession().then(function () {
    if (!db.user()) {
      host.innerHTML = '<div class="auth-card" style="max-width:470px;margin:0 auto">' +
        '<h2 style="font-family:var(--display);margin:0 0 6px">Admin sign in</h2>' +
        '<p class="muted" style="margin:0 0 16px;line-height:1.55">This page shows every order and customer, so it needs the shop account.</p>' +
        '<a class="btn btn-primary btn-block" href="login.html?next=admin.html">Sign in</a></div>';
      return;
    }
    if (!db.isAdmin()) {
      host.innerHTML = '<div class="auth-card" style="max-width:470px;margin:0 auto">' +
        '<h2 style="font-family:var(--display);margin:0 0 6px">Not a shop admin</h2>' +
        '<p class="muted" style="margin:0 0 16px;line-height:1.55">You are signed in as ' + esc(db.profile() && db.profile().email) + ', which is a customer account. Sign in with the shop account to see orders.</p>' +
        '<a class="btn btn-soft btn-block" href="login.html?next=admin.html">Sign in as admin</a>' +
        '<a class="btn btn-primary btn-block" href="account.html" style="margin-top:10px">Your own orders</a></div>';
      return;
    }
    loadAll();
  });

  function loadAll() {
    Promise.all([db.allOrders(), db.allProducts(), db.allProfiles()]).then(function (res) {
      state.orders = res[0] || [];
      state.products = res[1] || [];
      state.profiles = res[2] || [];
      state.loading = false;
      render();
    }, function (err) {
      state.loading = false;
      state.error = err && err.message ? err.message : "Could not load the shop data.";
      render();
    });
  }

  /* ---------------- shell ---------------- */

  function render() {
    var tabs = [
      ["orders", "Orders"],
      ["customers", "Customers"],
      ["products", "Stock & designs"],
      ["insights", "What to make next"]
    ];
    host.innerHTML =
      '<div class="admin-tabs" role="tablist">' +
        tabs.map(function (t) {
          return '<button type="button" role="tab" data-admin-tab="' + t[0] + '" aria-selected="' + (state.tab === t[0]) + '">' + t[1] + '</button>';
        }).join("") +
        '<button type="button" role="tab" data-admin-tab="none" aria-selected="false" data-refresh>Refresh</button>' +
      '</div>' +
      '<div id="admin-panel"></div>';

    Array.prototype.forEach.call(host.querySelectorAll("[data-admin-tab]"), function (b) {
      b.addEventListener("click", function () {
        var t = b.getAttribute("data-admin-tab");
        if (t === "none") { state.loading = true; render(); loadAll(); return; }
        state.tab = t; render();
      });
    });

    var panel = document.getElementById("admin-panel");
    if (state.loading) { panel.innerHTML = '<p class="empty-note">Loading…</p>'; return; }
    if (state.error) { panel.innerHTML = '<p class="empty-note">' + esc(state.error) + '</p>'; return; }

    if (state.tab === "orders") renderOrders(panel);
    else if (state.tab === "customers") renderCustomers(panel);
    else if (state.tab === "products") renderProducts(panel);
    else renderInsights(panel);
  }

  /* ---------------- orders ---------------- */

  function renderOrders(panel) {
    var open = state.orders.filter(function (o) { return o.status !== "delivered" && o.status !== "cancelled"; });
    var stats =
      '<div class="stat-grid">' +
        stat(open.length, "Open orders") +
        stat(state.orders.length, "Orders all time") +
        stat(money(sum(state.orders.filter(function (o) { return o.status !== "cancelled"; }), function (o) { return o.items_total; })), "Order value") +
        stat(unitsSold(state.orders.filter(function (o) { return o.status !== "cancelled"; })), "Pieces sold") +
      '</div>';

    if (!state.orders.length) {
      panel.innerHTML = stats + '<div class="admin-card"><h3>No orders yet</h3><p class="sub">Orders placed from the bag land here with their order number.</p></div>';
      return;
    }

    panel.innerHTML = stats + state.orders.map(function (o) {
      var items = (o.order_items || []).map(function (it) {
        return '<li><span>' + esc(it.product_name) + ' <span class="meta">&times; ' + it.qty + '</span></span><span>' + esc(money(it.line_total)) + '</span></li>';
      }).join("");
      var wa = waLink(o.phone);
      return '<article class="order-card">' +
        '<div class="order-top">' +
          '<span class="order-no">' + esc(o.order_no) + '</span>' +
          '<span class="order-date">' + esc(when(o.created_at)) + '</span>' +
        '</div>' +
        '<div class="order-top" style="margin-top:6px">' +
          '<span class="who">' + esc(o.customer_name || "Guest") + (o.phone ? ' &middot; <span class="meta">' + esc(o.phone) + '</span>' : '') + '</span>' +
          '<span class="pill ' + esc(o.status) + '">' + esc(o.status) + '</span>' +
        '</div>' +
        '<ul class="order-lines">' + items + '</ul>' +
        '<div class="order-total"><span>Total</span><span>' + (o.items_total === null ? '<span class="muted">on WhatsApp</span>' : esc(money(o.items_total))) + '</span></div>' +
        (o.address ? '<p class="order-date" style="margin:10px 0 0">' + esc(o.address) + '</p>' : '') +
        (o.notes ? '<p class="order-date" style="margin:6px 0 0">Note: ' + esc(o.notes) + '</p>' : '') +
        '<div class="admin-actions">' +
          '<select data-status="' + esc(o.id) + '" aria-label="Order status">' +
            STATUSES.map(function (s) { return '<option value="' + s + '"' + (o.status === s ? " selected" : "") + '>' + s.charAt(0).toUpperCase() + s.slice(1) + '</option>'; }).join("") +
          '</select>' +
          (wa ? '<a class="mini-btn" href="' + wa + '" target="_blank" rel="noopener">WhatsApp ' + esc(o.customer_name || "customer") + '</a>' : '') +
        '</div>' +
      '</article>';
    }).join("");

    Array.prototype.forEach.call(panel.querySelectorAll("[data-status]"), function (sel) {
      sel.addEventListener("change", function () {
        var id = sel.getAttribute("data-status");
        sel.disabled = true;
        db.setOrderStatus(id, sel.value).then(function () {
          var o = state.orders.filter(function (x) { return x.id === id; })[0];
          if (o) o.status = sel.value;
          render();
        }, function () {
          sel.disabled = false;
          alert("Could not change the status. Try again.");
        });
      });
    });
  }

  /* ---------------- customers ---------------- */

  function customerKey(o) {
    if (o.user_id) return "u:" + o.user_id;
    var digits = String(o.phone || "").replace(/[^0-9]/g, "");
    return digits ? "p:" + digits : "n:" + String(o.customer_name || "guest").toLowerCase();
  }

  function buildCustomers() {
    var map = {};
    state.orders.forEach(function (o) {
      if (o.status === "cancelled") return;
      var k = customerKey(o);
      if (!map[k]) {
        map[k] = { key: k, name: o.customer_name || "Guest", phone: o.phone || "", user_id: o.user_id, orders: [], total: 0, pieces: {}, last: null };
      }
      var c = map[k];
      c.orders.push(o);
      c.total += Number(o.items_total || 0);
      if (!c.last || new Date(o.created_at) > new Date(c.last)) c.last = o.created_at;
      (o.order_items || []).forEach(function (it) {
        c.pieces[it.product_name] = (c.pieces[it.product_name] || 0) + it.qty;
      });
    });
    var list = Object.keys(map).map(function (k) { return map[k]; });
    list.sort(function (a, b) { return b.total - a.total || b.orders.length - a.orders.length; });
    return list;
  }

  function renderCustomers(panel) {
    var customers = buildCustomers();
    var profiles = {};
    state.profiles.forEach(function (p) { profiles[p.id] = p; });

    if (!customers.length) {
      panel.innerHTML = '<div class="admin-card"><h3>No customers yet</h3><p class="sub">Everyone who orders shows up here with what they bought.</p></div>';
      return;
    }

    panel.innerHTML =
      '<div class="stat-grid">' +
        stat(customers.length, "Customers") +
        stat(customers.filter(function (c) { return c.orders.length > 1; }).length, "Repeat buyers") +
        stat(money(sum(customers, function (c) { return c.total; })), "Total value") +
        stat(customers.length ? esc(daysAgo(customers[0].last)) : "—", "Latest order") +
      '</div>' +
      customers.map(function (c) {
        var prof = c.user_id ? profiles[c.user_id] : null;
        var pieces = Object.keys(c.pieces).sort(function (a, b) { return c.pieces[b] - c.pieces[a]; })
          .map(function (n) { return '<li><span>' + esc(n) + '</span><span>&times; ' + c.pieces[n] + '</span></li>'; }).join("");
        var wa = waLink(c.phone);
        return '<article class="admin-card">' +
          '<h3>' + esc(c.name) + '</h3>' +
          '<p class="sub">' + (prof && prof.email ? esc(prof.email) + ' &middot; ' : '') +
            (c.phone ? esc(c.phone) + ' &middot; ' : '') +
            (c.user_id ? "account" : "guest order") + '</p>' +
          '<div class="order-top"><span>' + c.orders.length + ' order' + (c.orders.length === 1 ? '' : 's') + '</span>' +
            '<span>' + esc(money(c.total)) + ' &middot; last ' + esc(daysAgo(c.last)) + '</span></div>' +
          '<ul class="order-lines">' + pieces + '</ul>' +
          (wa ? '<div class="admin-actions"><a class="mini-btn" href="' + wa + '" target="_blank" rel="noopener">WhatsApp</a></div>' : '') +
        '</article>';
      }).join("");
  }

  /* ---------------- products & stock ---------------- */

  function renderProducts(panel) {
    var soldMap = soldCounts();
    panel.innerHTML =
      '<div class="admin-card">' +
        '<h3>Add a new design</h3>' +
        '<p class="sub">It appears on the shop page straight away. Leave the price empty to show "Price on WhatsApp".</p>' +
        '<div class="field-row"><div><label for="np-name">Name</label><input id="np-name" type="text" placeholder="Rose Garden Charm Bracelet"></div>' +
        '<div><label for="np-category">Category</label><input id="np-category" type="text" list="cat-list" placeholder="Bracelets"><datalist id="cat-list">' +
          unique(state.products.map(function (p) { return p.category; })).map(function (c) { return '<option value="' + esc(c) + '"></option>'; }).join("") +
        '</datalist></div></div>' +
        '<div class="field-row three" style="margin-top:12px">' +
          '<div><label for="np-price">Price (₹, optional)</label><input id="np-price" type="number" min="0" step="1" placeholder="349"></div>' +
          '<div><label for="np-stock">How many you have</label><input id="np-stock" type="number" min="0" step="1" value="0"></div>' +
          '<div><label for="np-avail">Availability</label><select id="np-avail">' + AVAIL.map(function (a) { return '<option value="' + a.v + '">' + a.t + '</option>'; }).join("") + '</select></div>' +
        '</div>' +
        '<div style="margin-top:12px"><label for="np-photo">Photo</label><input id="np-photo" type="file" accept="image/*"></div>' +
        '<div style="margin-top:12px"><label for="np-blurb">One-line description</label><input id="np-blurb" type="text" placeholder="Soft pink beads with a tiny bow"></div>' +
        '<div style="margin-top:12px"><label for="np-desc">Longer description (optional)</label><textarea id="np-desc" placeholder="What it is made of, who it suits."></textarea></div>' +
        '<div class="admin-actions"><button class="btn btn-primary" type="button" data-add-product>Add to the shop</button><span class="empty-note" data-add-msg></span></div>' +
      '</div>' +
      '<div class="admin-card"><h3>Your pieces</h3><p class="sub">Set how many you have. At 0 in stock the piece shows as sold out.</p>' +
        state.products.map(function (p) {
          return '<div class="list-row" style="align-items:center;gap:12px">' +
            '<div style="display:flex;gap:12px;align-items:center;min-width:200px;flex:1">' +
              '<img class="thumb" src="' + esc(p.photos[0]) + '" alt="">' +
              '<div><div class="who">' + esc(p.name) + '</div><div class="meta">' + esc(p.category) + ' &middot; sold ' + (soldMap[p.slug] || 0) + '</div></div>' +
            '</div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">' +
              '<div style="width:92px"><label>Price</label><input type="number" min="0" step="1" value="' + (p.price === null ? "" : p.price) + '" data-price="' + esc(p.id) + '" placeholder="—"></div>' +
              '<div style="width:92px"><label>Stock</label><input type="number" min="0" step="1" value="' + p.stock + '" data-stock="' + esc(p.id) + '"></div>' +
              '<div style="width:150px"><label>Availability</label><select data-avail="' + esc(p.id) + '">' +
                AVAIL.map(function (a) { return '<option value="' + a.v + '"' + (p.availability === a.v ? " selected" : "") + '>' + a.t + '</option>'; }).join("") +
              '</select></div>' +
              '<button class="mini-btn" type="button" data-save="' + esc(p.id) + '">Save</button>' +
            '</div>' +
          '</div>';
        }).join("") +
      '</div>';

    var addBtn = panel.querySelector("[data-add-product]");
    addBtn.addEventListener("click", function () {
      var name = (panel.querySelector("#np-name").value || "").trim();
      if (name.length < 3) { panel.querySelector("[data-add-msg]").textContent = "Give the piece a name first."; return; }
      var file = panel.querySelector("#np-photo").files[0];
      var msg = panel.querySelector("[data-add-msg]");
      msg.textContent = "Saving…";
      addBtn.disabled = true;
      var chain = file ? db.uploadPhoto(file) : Promise.resolve(null);
      chain.then(function (url) {
        return db.saveProduct({
          name: name,
          category: (panel.querySelector("#np-category").value || "Bracelets").trim(),
          price: panel.querySelector("#np-price").value,
          stock: panel.querySelector("#np-stock").value,
          availability: panel.querySelector("#np-avail").value,
          photo_url: url,
          blurb: panel.querySelector("#np-blurb").value,
          description: panel.querySelector("#np-desc").value,
          sort_order: 5
        });
      }).then(function () {
        msg.textContent = "Added. It is on the shop page now.";
        addBtn.disabled = false;
        state.loading = true; render(); loadAll();
      }, function (err) {
        msg.textContent = err && err.message ? err.message : "Could not save the piece.";
        addBtn.disabled = false;
      });
    });

    Array.prototype.forEach.call(panel.querySelectorAll("[data-save]"), function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-save");
        var p = state.products.filter(function (x) { return x.id === id; })[0];
        if (!p) return;
        var priceEl = panel.querySelector('[data-price="' + id + '"]');
        var stockEl = panel.querySelector('[data-stock="' + id + '"]');
        var availEl = panel.querySelector('[data-avail="' + id + '"]');
        b.disabled = true; b.textContent = "Saving…";
        db.saveProduct({
          id: id, slug: p.slug, name: p.name, category: p.category,
          price: priceEl.value === "" ? null : priceEl.value,
          stock: stockEl.value,
          availability: availEl.value,
          photo_url: p.photos[0],
          blurb: p.blurb, description: p.description, details: p.details, colours: p.colours,
          sort_order: 100
        }).then(function () {
          b.textContent = "Saved";
          setTimeout(function () { b.textContent = "Save"; b.disabled = false; }, 1400);
          p.price = priceEl.value === "" ? null : Number(priceEl.value);
          p.stock = Number(stockEl.value);
          p.availability = availEl.value;
        }, function (err) {
          b.textContent = "Save";
          b.disabled = false;
          alert(err && err.message ? err.message : "Could not save.");
        });
      });
    });
  }

  /* ---------------- insights ---------------- */

  function soldCounts() {
    var map = {};
    state.orders.forEach(function (o) {
      if (o.status === "cancelled") return;
      (o.order_items || []).forEach(function (it) {
        var key = it.product_slug || it.product_name;
        map[key] = (map[key] || 0) + it.qty;
      });
    });
    return map;
  }

  function renderInsights(panel) {
    var counts = soldCounts();
    var ranked = state.products.map(function (p) {
      var units = counts[p.slug] || 0;
      return { p: p, units: units, revenue: units * (p.price || 0) };
    }).sort(function (a, b) { return b.units - a.units; });

    var sold = ranked.filter(function (r) { return r.units > 0; });
    var never = ranked.filter(function (r) { return r.units === 0; });
    var low = state.products.filter(function (p) {
      return (p.availability === "in_stock" && p.stock <= 2) || p.availability === "sold_out";
    });
    var max = sold.length ? sold[0].units : 1;

    var catUnits = {};
    sold.forEach(function (r) { catUnits[r.p.category] = (catUnits[r.p.category] || 0) + r.units; });
    var topCats = Object.keys(catUnits).sort(function (a, b) { return catUnits[b] - catUnits[a]; });

    panel.innerHTML =
      '<div class="admin-card"><h3>What sells</h3><p class="sub">Pieces ranked by how many went out. Use this to decide what to remake.</p>' +
        (sold.length ? sold.slice(0, 10).map(function (r) {
          var pct = Math.round((r.units / max) * 100);
          return '<div style="margin:10px 0">' +
            '<div class="order-top"><span>' + esc(r.p.name) + '</span><span>' + r.units + ' sold &middot; ' + esc(money(r.revenue)) + '</span></div>' +
            '<div style="height:8px;background:var(--shell);border-radius:999px;margin-top:6px;overflow:hidden">' +
              '<div style="height:100%;width:' + pct + '%;background:var(--rose)"></div></div>' +
          '</div>';
        }).join("") : '<p class="empty-note">No sales recorded yet.</p>') +
      '</div>' +
      '<div class="admin-card"><h3>Never bought yet</h3><p class="sub">Listed but nobody has ordered these. Either the photos or the price need work, or the piece is not the one people want.</p>' +
        (never.length ? never.map(function (r) { return '<div class="list-row"><span class="who">' + esc(r.p.name) + '</span><span class="meta">' + esc(r.p.category) + '</span></div>'; }).join("") : '<p class="empty-note">Every listed piece has sold at least once.</p>') +
      '</div>' +
      '<div class="admin-card"><h3>Stock to remake</h3><p class="sub">Out of stock, or down to one or two.</p>' +
        (low.length ? low.map(function (p) {
          return '<div class="list-row"><span class="who">' + esc(p.name) + '</span><span class="meta">' +
            (p.availability === "sold_out" ? "Sold out" : p.stock + " left") + '</span></div>';
        }).join("") : '<p class="empty-note">Nothing is running low.</p>') +
      '</div>' +
      '<div class="admin-card"><h3>Where the demand is</h3><p class="sub">Pieces sold by category. Lean your next designs towards the top of this list.</p>' +
        (topCats.length ? topCats.map(function (c) {
          return '<div class="list-row"><span class="who">' + esc(c) + '</span><span class="meta">' + catUnits[c] + ' sold</span></div>';
        }).join("") : '<p class="empty-note">No sales yet.</p>') +
      '</div>';
  }

  /* ---------------- small helpers ---------------- */

  function stat(value, label) {
    return '<div class="stat"><b>' + esc(value) + '</b><span>' + esc(label) + '</span></div>';
  }
  function sum(list, pick) {
    return list.reduce(function (acc, item) { var v = pick(item); return acc + (Number(v) || 0); }, 0);
  }
  function unitsSold(orders) {
    return orders.reduce(function (acc, o) {
      return acc + (o.order_items || []).reduce(function (a, it) { return a + it.qty; }, 0);
    }, 0);
  }
  function unique(list) {
    return list.filter(function (v, i) { return list.indexOf(v) === i; });
  }
})();
