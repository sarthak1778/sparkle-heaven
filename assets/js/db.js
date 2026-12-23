/* ============================================================
   Sparkle Heaven - accounts, catalogue and orders
   Talks to the shop database (Supabase). Everything degrades
   gracefully: if the network or the database is down, the site
   still shows the catalogue from products.js and orders still
   go out on WhatsApp.
   ============================================================ */
(function () {
  "use strict";

  var CFG = window.SHOP_CONFIG || {};
  var SB = CFG.supabase || {};
  var PLACEHOLDER = "assets/img/favicon.svg";
  var client = null;

  if (window.supabase && SB.url && SB.anonKey) {
    client = window.supabase.createClient(SB.url, SB.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
  }

  var state = { products: null, session: null, profile: null };

  function mapProduct(row) {
    var photos = row.photo_url ? [row.photo_url] : [PLACEHOLDER];
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      category: row.category,
      price: row.price === null || row.price === undefined ? null : Number(row.price),
      photos: photos,
      blurb: row.blurb || "",
      description: row.description || "",
      details: row.details || [],
      colours: row.colours || [],
      instagram: row.instagram || CFG.instagramUrl || "#",
      stock: typeof row.stock === "number" ? row.stock : 0,
      availability: row.availability || "made_to_order"
    };
  }

  var ready = (function () {
    if (!client) return Promise.resolve(false);
    return client.from("products").select("*").order("sort_order", { ascending: true }).then(function (res) {
      if (res.error) return false;
      state.products = (res.data || [])
        .filter(function (r) { return r.availability !== "hidden"; })
        .map(mapProduct);
      return state.products.length > 0;
    }).then(null, function () { return false; });
  })();

  /* ---------------- products ---------------- */

  function products() { return state.products; }

  function soldOut(p) {
    if (!p) return false;
    if (p.availability === "sold_out") return true;
    if (p.availability === "in_stock" && p.stock <= 0) return true;
    return false;
  }

  function stockLabel(p) {
    if (!p) return "";
    if (p.availability === "sold_out") return "Sold out";
    if (p.availability === "in_stock") {
      if (p.stock <= 0) return "Sold out";
      if (p.stock <= 2) return "Only " + p.stock + " left";
      return "In stock";
    }
    return "Made to order";
  }

  /* ---------------- auth ---------------- */

  function session() { return state.session; }
  function user() { return state.session ? state.session.user : null; }
  function profile() { return state.profile; }
  function isAdmin() { return !!(state.profile && state.profile.role === "admin"); }
  function enabled() { return !!client; }

  function loadProfile() {
    if (!client) return Promise.resolve(null);
    var u = user();
    if (!u) { state.profile = null; return Promise.resolve(null); }
    return client.from("profiles").select("id,email,full_name,phone,role").eq("id", u.id).maybeSingle().then(function (res) {
      state.profile = res.error ? { id: u.id, email: u.email, role: "customer" } : (res.data || { id: u.id, email: u.email, role: "customer" });
      return state.profile;
    });
  }

  function refreshSession() {
    if (!client) return Promise.resolve(null);
    return client.auth.getSession().then(function (res) {
      state.session = res.data ? res.data.session : null;
      return loadProfile();
    }).then(function (p) { return p; });
  }

  function onChange(cb) {
    if (!client) return;
    client.auth.onAuthStateChange(function (event, sess) {
      state.session = sess;
      loadProfile().then(function () { cb(event); });
    });
  }

  function signIn(email, password) {
    if (!client) return Promise.reject(new Error("The database is not reachable right now."));
    return client.auth.signInWithPassword({ email: email, password: password }).then(function (res) {
      if (res.error) throw new Error(res.error.message);
      state.session = res.data.session;
      return loadProfile().then(function () { return state.profile; });
    });
  }

  function signUp(email, password, fullName, phone) {
    if (!client) return Promise.reject(new Error("The database is not reachable right now."));
    return client.auth.signUp({
      email: email,
      password: password,
      options: { data: { full_name: fullName || "", phone: phone || "" } }
    }).then(function (res) {
      if (res.error) throw new Error(res.error.message);
      if (!res.data.session) {
        return client.auth.signInWithPassword({ email: email, password: password }).then(function (r2) {
          if (r2.error) throw new Error(r2.error.message);
          state.session = r2.data.session;
          return loadProfile();
        });
      }
      state.session = res.data.session;
      return loadProfile();
    });
  }

  function signOut() {
    if (!client) return Promise.resolve();
    return client.auth.signOut().then(function () {
      state.session = null; state.profile = null;
    });
  }

  function updateProfile(fields) {
    var u = user();
    if (!client || !u) return Promise.reject(new Error("Sign in first."));
    return client.from("profiles").update(fields).eq("id", u.id).then(function (res) {
      if (res.error) throw new Error(res.error.message);
      return loadProfile();
    });
  }

  /* ---------------- orders ---------------- */

  function placeOrder(lines, details) {
    if (!client) return Promise.reject(new Error("offline"));
    var items = lines.map(function (l) { return { slug: l.product.slug, qty: l.qty }; });
    return client.rpc("place_order", {
      p_name: details.name || "",
      p_phone: details.phone || "",
      p_address: details.address || "",
      p_notes: details.notes || "",
      p_items: items
    }).then(function (res) {
      if (res.error) throw new Error(res.error.message);
      return res.data;
    });
  }

  function ordersQuery() {
    return client.from("orders")
      .select("id,order_no,created_at,status,items_total,customer_name,phone,address,notes,user_id,order_items(product_name,product_slug,qty,unit_price,line_total)")
      .order("created_at", { ascending: false });
  }

  function myOrders() {
    if (!client || !user()) return Promise.resolve([]);
    return ordersQuery().then(function (res) {
      if (res.error) throw new Error(res.error.message);
      return res.data || [];
    });
  }

  function allOrders() {
    if (!client) return Promise.resolve([]);
    return ordersQuery().then(function (res) {
      if (res.error) throw new Error(res.error.message);
      return res.data || [];
    });
  }

  function setOrderStatus(id, status) {
    return client.from("orders").update({ status: status }).eq("id", id).then(function (res) {
      if (res.error) throw new Error(res.error.message);
      return true;
    });
  }

  /* ---------------- admin: customers + catalogue ---------------- */

  function allProfiles() {
    if (!client) return Promise.resolve([]);
    return client.from("profiles").select("id,email,full_name,phone,role,created_at").order("created_at", { ascending: false })
      .then(function (res) {
        if (res.error) throw new Error(res.error.message);
        return res.data || [];
      });
  }

  function allProducts() {
    if (!client) return Promise.resolve([]);
    return client.from("products").select("*").order("sort_order", { ascending: true }).then(function (res) {
      if (res.error) throw new Error(res.error.message);
      return (res.data || []).map(mapProduct);
    });
  }

  function slugify(text) {
    return String(text || "").toLowerCase().trim()
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || ("piece-" + Date.now());
  }

  function saveProduct(p) {
    if (!client) return Promise.reject(new Error("offline"));
    var row = {
      slug: p.slug || slugify(p.name),
      name: p.name,
      category: p.category || "Bracelets",
      price: p.price === null || p.price === undefined || p.price === "" ? null : Number(p.price),
      stock: p.stock === "" || p.stock === undefined || p.stock === null ? 0 : Number(p.stock),
      availability: p.availability || "made_to_order",
      photo_url: p.photo_url || null,
      blurb: p.blurb || null,
      description: p.description || null,
      details: p.details || [],
      colours: p.colours || [],
      sort_order: p.sort_order === undefined ? 100 : Number(p.sort_order)
    };
    var q = p.id
      ? client.from("products").update(row).eq("id", p.id)
      : client.from("products").insert(row);
    return q.then(function (res) {
      if (res.error) throw new Error(res.error.message);
      return true;
    });
  }

  function deleteProduct(id) {
    return client.from("products").delete().eq("id", id).then(function (res) {
      if (res.error) throw new Error(res.error.message);
      return true;
    });
  }

  function uploadPhoto(file) {
    if (!client) return Promise.reject(new Error("offline"));
    var ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
    var path = "pieces/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + ext;
    return client.storage.from("product-photos").upload(path, file, { cacheControl: "31536000", upsert: false })
      .then(function (res) {
        if (res.error) throw new Error(res.error.message);
        var pub = client.storage.from("product-photos").getPublicUrl(path);
        return pub.data.publicUrl;
      });
  }

  window.SH_DB = {
    ready: ready,
    enabled: enabled,
    products: products,
    soldOut: soldOut,
    stockLabel: stockLabel,
    session: session,
    user: user,
    profile: profile,
    isAdmin: isAdmin,
    refreshSession: refreshSession,
    onChange: onChange,
    signIn: signIn,
    signUp: signUp,
    signOut: signOut,
    updateProfile: updateProfile,
    placeOrder: placeOrder,
    myOrders: myOrders,
    allOrders: allOrders,
    setOrderStatus: setOrderStatus,
    allProfiles: allProfiles,
    allProducts: allProducts,
    saveProduct: saveProduct,
    deleteProduct: deleteProduct,
    uploadPhoto: uploadPhoto,
    slugify: slugify
  };
})();
