/* Buyer account: profile and order history */
(function () {
  "use strict";
  var db = window.SH_DB;
  var host = document.getElementById("account-body");
  if (!host) return;

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function money(n) {
    if (n === null || n === undefined || n === "") return "on WhatsApp";
    return "\u20B9" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  }
  function when(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) + ", " +
      d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  }
  function statusLabel(s) { return String(s || "new").replace(/-/g, " "); }

  function signInCard(title, text) {
    return '<div class="auth-card" style="max-width:470px;margin:0 auto">' +
      '<h2 style="font-family:var(--display);margin:0 0 6px">' + esc(title) + '</h2>' +
      '<p class="muted" style="margin:0 0 16px;line-height:1.55">' + esc(text) + '</p>' +
      '<a class="btn btn-primary btn-block" href="login.html?next=account.html">Sign in or create an account</a>' +
      '<p class="auth-note muted">Ordering without an account still works: those orders live in the WhatsApp chat.</p></div>';
  }

  function orderCard(o) {
    var items = (o.order_items || []).map(function (it) {
      return '<li><span>' + esc(it.product_name) + ' <span class="meta">&times; ' + it.qty + '</span></span>' +
        '<span>' + esc(money(it.line_total)) + '</span></li>';
    }).join("");
    var total = o.items_total === null || o.items_total === undefined
      ? '<div class="order-total"><span>Total</span><span class="muted">Confirmed on WhatsApp</span></div>'
      : '<div class="order-total"><span>Total</span><span>' + esc(money(o.items_total)) + '</span></div>';
    return '<article class="order-card">' +
      '<div class="order-top">' +
        '<span class="order-no">' + esc(o.order_no) + '</span>' +
        '<span class="pill ' + esc(o.status) + '">' + esc(statusLabel(o.status)) + '</span>' +
      '</div>' +
      '<div class="order-date">' + esc(when(o.created_at)) + '</div>' +
      '<ul class="order-lines">' + items + '</ul>' + total +
      (o.address ? '<p class="order-date" style="margin:10px 0 0">Delivering to: ' + esc(o.address) + '</p>' : '') +
    '</article>';
  }

  if (!db || !db.enabled()) {
    host.innerHTML = signInCard("Accounts are offline", "The account service cannot be reached right now. Your bag and WhatsApp ordering still work.");
    return;
  }

  host.innerHTML = '<p class="empty-note">Checking your account…</p>';

  db.refreshSession().then(function () {
    if (!db.user()) {
      host.innerHTML = signInCard("Sign in to see your orders",
        "Your past orders are kept against your account, with the pieces and the date. Sign in, or create an account with the email you order with.");
      return;
    }
    renderAccount();
  }, function () {
    host.innerHTML = signInCard("Could not check your account", "The connection to the shop database failed. Try again in a moment.");
  });

  function renderAccount() {
    var p = db.profile() || {};
    var u = db.user();
    var name = p.full_name || (u && u.email ? u.email.split("@")[0] : "You");
    host.innerHTML =
      '<div class="acct-head">' +
        '<div class="acct-who"><h2>' + esc(name) + '</h2>' +
        '<p>' + esc(p.email || (u ? u.email : "")) + (p.phone ? ' &middot; ' + esc(p.phone) : '') + '</p></div>' +
        '<div class="admin-actions">' +
          (db.isAdmin() ? '<a class="mini-btn" href="admin.html">Shop admin</a>' : '') +
          '<a class="mini-btn" href="shop.html">Shop</a>' +
          '<button class="mini-btn" type="button" data-signout>Sign out</button>' +
        '</div>' +
      '</div>' +
      '<div id="orders-host"><p class="empty-note">Loading your orders…</p></div>';

    document.querySelector("[data-signout]").addEventListener("click", function () {
      db.signOut().then(function () { window.location.href = "index.html"; });
    });

    db.myOrders().then(function (orders) {
      var oh = document.getElementById("orders-host");
      if (!orders.length) {
        oh.innerHTML = '<div class="admin-card"><h3>No orders yet</h3>' +
          '<p class="sub">When you send an order from the bag while signed in, it lands here with its order number.</p>' +
          '<a class="btn btn-soft" href="shop.html">See the collection</a></div>';
        return;
      }
      oh.innerHTML = '<h2 style="font-family:var(--display);font-size:1.35rem;margin:6px 0 14px">Your orders</h2>' +
        orders.map(orderCard).join("");
    }, function () {
      document.getElementById("orders-host").innerHTML = '<p class="empty-note">Could not load your orders right now. Try again in a moment.</p>';
    });
  }
})();
