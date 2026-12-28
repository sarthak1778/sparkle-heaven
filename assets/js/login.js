/* Sign in / Create account (supports ?next=admin.html and ?next=account.html) */
(function () {
  "use strict";
  var db = window.SH_DB;
  var host = document.getElementById("login-body");
  if (!host) return;

  var ALLOWED_NEXT = {
    "admin.html": "admin.html",
    "account.html": "account.html",
    "cart.html": "cart.html",
    "shop.html": "shop.html",
    "index.html": "index.html"
  };

  // "ADMIN" is a username alias for the shop admin account, so the owner can sign in without typing
  // the full address. Any other value is passed through untouched.
  var USERNAME_ALIASES = { admin: "sparkleheavenaccessories@gmail.com" };

  function resolveSignInEmail(value) {
    var raw = String(value || "").trim();
    return USERNAME_ALIASES[raw.toLowerCase()] || raw;
  }

  var params = new URLSearchParams(window.location.search);
  var requestedNext = (params.get("next") || "").toLowerCase();
  var nextUrl = ALLOWED_NEXT[requestedNext] || "account.html";
  var wantsAdmin = nextUrl === "admin.html";

  var titleEl = document.getElementById("login-title");
  var crumbEl = document.getElementById("login-crumb");
  var subEl = document.getElementById("login-subtitle");

  if (wantsAdmin) {
    if (titleEl) titleEl.textContent = "Admin sign in";
    if (crumbEl) crumbEl.textContent = "Admin sign in";
    if (subEl) subEl.textContent = "Sign in with the shop admin account to manage orders, customers, stock, and designs.";
    document.title = "Admin sign in | Sparkle Heaven Accessories";
  }

  var mode = params.get("mode") === "signup" && !wantsAdmin ? "signup" : "signin";

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function showMsg(el, text, kind) {
    if (!el) return;
    el.className = "form-msg " + (kind || "error");
    el.textContent = text;
    el.hidden = false;
  }

  function renderOffline() {
    host.innerHTML =
      '<div class="auth-card">' +
        '<h2 style="font-family:var(--display);margin:0 0 6px">Database unreachable</h2>' +
        '<p class="muted" style="margin:0 0 16px;line-height:1.55">The account service cannot be reached right now. Try again in a moment.</p>' +
        '<a class="btn btn-soft btn-block" href="shop.html">Back to shop</a>' +
      '</div>';
  }

  function renderSignedIn() {
    var p = db.profile() || {};
    var u = db.user();
    var email = p.email || (u ? u.email : "");
    var admin = db.isAdmin();

    if (wantsAdmin && !admin) {
      host.innerHTML =
        '<div class="auth-card">' +
          '<h2 style="font-family:var(--display);margin:0 0 6px">Signed in as customer</h2>' +
          '<p class="muted" style="margin:0 0 16px;line-height:1.55">You are currently signed in as <strong>' + esc(email) + '</strong>, which does not have admin access. Sign out to log in with the shop admin account.</p>' +
          '<button class="btn btn-primary btn-block" type="button" data-signout>Sign out &amp; switch account</button>' +
          '<a class="btn btn-soft btn-block" href="account.html" style="margin-top:10px">Go to your orders</a>' +
        '</div>';
    } else {
      var dest = admin && wantsAdmin ? "admin.html" : nextUrl;
      host.innerHTML =
        '<div class="auth-card">' +
          '<h2 style="font-family:var(--display);margin:0 0 6px">You are signed in</h2>' +
          '<p class="muted" style="margin:0 0 16px;line-height:1.55">Signed in as <strong>' + esc(email) + '</strong>' + (admin ? ' (shop admin).' : '.') + '</p>' +
          '<a class="btn btn-primary btn-block" href="' + esc(dest) + '">' + (dest === "admin.html" ? "Open Shop admin" : "Continue") + '</a>' +
          (admin && dest !== "admin.html" ? '<a class="btn btn-soft btn-block" href="admin.html" style="margin-top:10px">Open Shop admin</a>' : '') +
          '<button class="btn btn-soft btn-block" type="button" data-signout style="margin-top:10px">Sign out</button>' +
        '</div>';
    }

    var outBtn = host.querySelector("[data-signout]");
    if (outBtn) {
      outBtn.addEventListener("click", function () {
        outBtn.disabled = true;
        db.signOut().then(function () {
          renderForm();
        });
      });
    }
  }

  function renderForm() {
    var tabsHtml = wantsAdmin
      ? ''
      : '<div class="tabs" role="tablist">' +
          '<button type="button" role="tab" data-mode="signin" aria-selected="' + (mode === "signin") + '">Sign in</button>' +
          '<button type="button" role="tab" data-mode="signup" aria-selected="' + (mode === "signup") + '">Create account</button>' +
        '</div>';

    var signupFields = mode === "signup"
      ? '<div class="field"><label for="auth-name">Full name</label><input id="auth-name" name="name" type="text" autocomplete="name" placeholder="Your name"></div>' +
        '<div class="field"><label for="auth-phone">Phone (optional)</label><input id="auth-phone" name="phone" type="tel" autocomplete="tel" placeholder="10-digit WhatsApp number"></div>'
      : '';

    var submitLabel = mode === "signup" ? "Create account" : (wantsAdmin ? "Sign in to admin" : "Sign in");
    var note = wantsAdmin
      ? '<p class="auth-note muted">Admin access requires a profile with <code>role = admin</code> in Supabase. Customers can sign in on <a href="login.html?next=account.html">Your account</a>.</p>'
      : '<p class="auth-note muted">Ordering without an account still works: those orders live in the WhatsApp chat.</p>';

    host.innerHTML =
      '<div class="auth-card">' +
        tabsHtml +
        '<form id="auth-form" novalidate>' +
          signupFields +
          '<div class="field"><label for="auth-email">Email or username</label><input id="auth-email" name="email" type="email" autocomplete="email" required placeholder="you@example.com"></div>' +
          '<div class="field"><label for="auth-password">Password</label><input id="auth-password" name="password" type="password" autocomplete="' + (mode === "signup" ? "new-password" : "current-password") + '" required placeholder="Your password"></div>' +
          '<button class="btn btn-primary btn-block" type="submit" id="auth-submit">' + submitLabel + '</button>' +
          '<p class="form-msg" id="auth-msg" hidden></p>' +
        '</form>' +
        note +
      '</div>';

    Array.prototype.forEach.call(host.querySelectorAll("[data-mode]"), function (btn) {
      btn.addEventListener("click", function () {
        mode = btn.getAttribute("data-mode");
        renderForm();
      });
    });

    var form = document.getElementById("auth-form");
    var submitBtn = document.getElementById("auth-submit");
    var msgEl = document.getElementById("auth-msg");

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var email = (document.getElementById("auth-email").value || "").trim();
      var password = document.getElementById("auth-password").value || "";
      if (!email || !password) {
        showMsg(msgEl, "Enter both your email and password.", "error");
        return;
      }
      if (mode === "signup" && password.length < 6) {
        showMsg(msgEl, "Password must be at least 6 characters.", "error");
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = mode === "signup" ? "Creating account…" : "Signing in…";
      msgEl.hidden = true;

      var op;
      if (mode === "signup") {
        var name = (document.getElementById("auth-name").value || "").trim();
        var phone = (document.getElementById("auth-phone").value || "").trim();
        op = db.signUp(email, password, name, phone);
      } else {
        op = db.signIn(resolveSignInEmail(email), password);
      }

      op.then(function (prof) {
        if (wantsAdmin && (!prof || prof.role !== "admin")) {
          showMsg(msgEl, "Signed in as " + esc(prof && prof.email || email) + ", which is not a shop admin account.", "error");
          submitBtn.disabled = false;
          submitBtn.textContent = submitLabel;
          return;
        }
        showMsg(msgEl, "Signed in! Redirecting…", "ok");
        var dest = (prof && prof.role === "admin" && requestedNext === "") ? "admin.html" : nextUrl;
        window.location.href = dest;
      }, function (err) {
        var text = err && err.message ? err.message : "Could not sign in. Check your email and password.";
        showMsg(msgEl, text, "error");
        submitBtn.disabled = false;
        submitBtn.textContent = submitLabel;
      });
    });
  }

  if (!db || !db.enabled()) {
    renderOffline();
    return;
  }

  host.innerHTML = '<p class="empty-note">Checking your session…</p>';
  db.refreshSession().then(function () {
    if (db.user()) {
      renderSignedIn();
    } else {
      renderForm();
    }
  }, function () {
    renderForm();
  });
})();
