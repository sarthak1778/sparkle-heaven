/* ============================================================
   Sparkle Heaven Accessories - shop settings
   Everything a non-developer needs to change lives in this file.
   Open it in any text editor, change the text inside the quotes,
   save, and upload the folder again. Nothing else needs touching.
   ============================================================ */

window.SHOP_CONFIG = {
  /* The brand, as it appears across the site. */
  brand: "Sparkle Heaven Accessories",
  shortName: "Sparkle Heaven",
  tagline: "Handmade beaded jewellery, one piece at a time.",
  city: "Dehradun",
  instagramHandle: "sparkleheavenaccessories",
  instagramUrl: "https://www.instagram.com/sparkleheavenaccessories/",

  /* ----------------------------------------------------------
     HOW ORDERS WORK
     WhatsApp is the only order route. The bag builds the whole
     order and opens WhatsApp with it already typed, so the buyer
     only taps send. Instagram is a social link only.

     whatsapp: the shop's number in international form, digits
     only, no plus and no spaces. +91 63985 48306 becomes
     "916398548306".
     ---------------------------------------------------------- */
  whatsapp: "916398548306",

  /* Shown on every page, in the footer and the contact block. */
  contact: {
    email: "sparkleheavenaccessories@gmail.com",
    phoneDisplay: "63985 48306",
    phoneTel: "+916398548306",
    address: "Suddhowala, Dehradun, Uttarakhand - 248007"
  },

  /* ----------------------------------------------------------
     UPI - optional, OFF by default.
     Leave upiId empty ("") and no UPI block appears anywhere.
     If the shop ever wants buyers to pay by UPI from the bag,
     put the UPI ID in the quotes below. upiQr is optional: drop
     a QR image at assets/img/upi-qr.png and set it here.
     ---------------------------------------------------------- */
  upi: {
    upiId: "",
    payeeName: "Sparkle Heaven Accessories",
    qrImage: ""
  },

  /* ----------------------------------------------------------
     RAZORPAY - a documented slot, not a live integration.
     The site does not sign you up and does not take card
     payments today. To switch it on later see README.md
     ("Wiring in Razorpay"). Leave enabled false until then.
     ---------------------------------------------------------- */
  razorpay: {
    enabled: false,
    keyId: "",
    checkoutScript: "https://checkout.razorpay.com/v1/checkout.js"
  },

  /* Shop rules, printed in the footer and on every product page.
     These come from the Instagram bio. */
  policies: [
    "No COD",
    "No returns or refunds",
    "A freebie with every order"
  ],

  /* Shown on the cart page under the total. */
  orderNote: "Prices, delivery charge and payment are confirmed on WhatsApp before you pay.",

  /* ----------------------------------------------------------
     SHOP DATABASE - accounts, stock and orders.
     These two values are the public connection details for the
     shop's database. The key is safe in a browser because the
     database rules only let it read the catalogue and place an
     order; nothing else. Never paste the service key here.
     ---------------------------------------------------------- */
  supabase: {
    url: "https://uazndqcqfvpngqhdlycq.supabase.co",
    anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVhem5kcWNxZnZwbmdxaGRseWNxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc4NDE0NjQsImV4cCI6MjExMzQxNzQ2NH0.F4cx9G8CbL9Yrrz1SRAxMwdtVzewyVuu0Pd-srC8p2s"
  },

  /* Currency symbol for prices, once you add them in products.js. */
  currency: "\u20B9"
};
