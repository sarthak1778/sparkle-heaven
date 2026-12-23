/* ============================================================
   Sparkle Heaven Accessories - the catalogue
   ------------------------------------------------------------
   One block per product. Copy a block to add a product, delete
   a block to remove one. The order here is the order on the
   shop page.

   price:  a number, for example 349. Leave it null and the site
           shows "Price on WhatsApp" and asks the buyer to confirm
           on WhatsApp. The moment you put a number in, that
           product shows a price and the cart starts adding up.
   photos: file names inside assets/img/. The first one is the
           card and product page image.
   colours: optional list, shown as small text on the product page.
   ============================================================ */

window.PRODUCTS = [
  {
    slug: "ocean-princess-charm-bracelet",
    name: "Ocean Princess Charm Bracelet",
    category: "Bracelets",
    price: null,
    photos: ["ocean-princess-charm-bracelet.jpg"],
    blurb: "Blue hour in bracelet form: pale blue beads, a silver butterfly, pearl hearts and a little shell.",
    description:
      "One half of a summer pair. Ocean Princess is the blue hour, with pale blue beads, a silver butterfly and pearl heart charms. Her yellow twin, Sunshine Shell, is in the same collection.",
    details: ["Handmade beaded bracelet", "Silver butterfly and pearl heart charms", "Adjustable chain fastening"],
    colours: ["Blue"],
    instagram: "https://www.instagram.com/sparkleheavenaccessories/p/DZpg0qVmvmw/"
  },
  {
    slug: "pastel-garden-charm-bracelet",
    name: "Pastel Garden Charm Bracelet",
    category: "Bracelets",
    price: null,
    photos: ["pastel-garden-charm-bracelet.jpg"],
    blurb: "Soft pastel beads with tiny butterflies, a little cat and lucky clovers.",
    description:
      "Everything sweet wrapped into one bracelet: soft pastel beads, tiny butterflies, a little cat and lucky clovers, finished with pearl hearts and bow charms.",
    details: ["Handmade beaded bracelet", "Butterfly, cat and clover charms", "Pastel lilac, blush and pearl"],
    colours: ["Pastel mix"],
    instagram: "https://www.instagram.com/sparkleheavenaccessories/p/DfvzVJJEkhd/"
  },
  {
    slug: "twin-heart-bracelet",
    name: "Twin Heart Beaded Bracelet",
    category: "Bracelets",
    price: null,
    photos: ["twin-heart-bracelet.jpg"],
    blurb: "A double strand of tiny beads with a silver heart charm, in four shades.",
    description:
      "Handmade double-strand bracelet with a silver heart charm. Small beads, big feelings. Made to be worn as a pair, or on its own.",
    details: ["Handmade double-strand bracelet", "Silver heart charm", "Adjustable chain fastening"],
    colours: ["Blue", "Pink", "Lilac", "Cream"],
    instagram: "https://www.instagram.com/sparkleheavenaccessories/p/DXo7eQGGkft/"
  },
  {
    slug: "disney-charm-bracelet",
    name: "Disney Charm Bracelet",
    category: "Bracelets",
    price: null,
    photos: ["disney-charm-bracelet.jpg"],
    blurb: "Disney-inspired charms, for the Disney adult who still believes in magic.",
    description:
      "A bracelet of Disney-inspired charms, each one telling its own story. Made for Disney days, everyday.",
    details: ["Handmade beaded bracelet", "Mixed Disney-inspired charms"],
    colours: [],
    instagram: "https://www.instagram.com/sparkleheavenaccessories/p/DXeiLOrGrX4/"
  },
  {
    slug: "charm-collector-bracelet",
    name: "Charm Collector Bracelet",
    category: "Bracelets",
    price: null,
    photos: ["charm-collector-bracelet.jpg"],
    blurb: "Eleven charms on one bracelet. Too many charms? Never heard of her.",
    description:
      "Charm overload: eleven charms on one handmade bracelet, for the charm collector. Fairycore meets Y2K.",
    details: ["Eleven mixed charms", "Handmade beaded bracelet"],
    colours: ["Green and lilac"],
    instagram: "https://www.instagram.com/sparkleheavenaccessories/p/DZAwD4Rvt3u/"
  },
  {
    slug: "charm-collection-bracelet",
    name: "Charm Collection Bracelet",
    category: "Bracelets",
    price: null,
    photos: ["charm-collection-bracelet.jpg"],
    blurb: "The new charm collection: bows, shells, butterflies and a tiny spider.",
    description:
      "From the new charm bracelet collection: glossy crackle beads with bow, shell, butterfly and spider charms, strung one charm at a time.",
    details: ["Handmade beaded bracelet", "Bow, shell, butterfly and spider charms"],
    colours: ["Cherry red"],
    instagram: "https://www.instagram.com/sparkleheavenaccessories/p/DZrKraNGhht/"
  },
  {
    slug: "butterfly-kisses-phone-charm",
    name: "Butterfly Kisses Phone Charm",
    category: "Phone Charms",
    price: null,
    photos: ["butterfly-kisses-phone-charm.jpg"],
    blurb: "A beaded heart hoop on a phone strap, with pearls and a butterfly.",
    description:
      "Butterfly kisses, pearl wishes. A beaded heart hoop charm on a phone strap, for the girlies who believe cute accessories beat everything else.",
    details: ["Beaded heart hoop", "Fits any phone case strap hole"],
    colours: ["Cherry red", "Pink"],
    instagram: "https://www.instagram.com/sparkleheavenaccessories/p/DX-vQ32mgca/"
  },
  {
    slug: "butterfly-dreams-pearl-charm",
    name: "Butterfly Dreams Pearl Charm",
    category: "Phone Charms",
    price: null,
    photos: ["butterfly-dreams-pearl-charm.jpg"],
    blurb: "Little pearls, tiny bows and a butterfly, made as a phone charm.",
    description:
      "Little pearls, tiny bows and a butterfly, gathered into a soft pink phone charm. Small enough to disappear in your hand, noticed every time you pick up your phone.",
    details: ["Pearl and bow detail", "Fits any phone case strap hole"],
    colours: ["Blush pink"],
    instagram: "https://www.instagram.com/sparkleheavenaccessories/p/DZFh8jpmnCx/"
  },
  {
    slug: "green-apple-phone-charm",
    name: "Green Apple Fairycore Phone Charm",
    category: "Phone Charms",
    price: null,
    photos: ["green-apple-phone-charm.jpg"],
    blurb: "A green heart, a butterfly and a bow charm. A limited piece.",
    description:
      "Green heart, butterfly and bow charm on a phone strap, for the girlies who love tiny details and big charm. A limited piece.",
    details: ["Green heart with pearl centre", "Butterfly and bow charm", "Fits any phone case strap hole"],
    colours: ["Lime green"],
    instagram: "https://www.instagram.com/sparkleheavenaccessories/p/DXo9H6hGp2K/"
  },
  {
    slug: "cherry-heart-pop-keychain",
    name: "Cherry Heart Pop Keychain",
    category: "Keychains",
    price: null,
    photos: ["cherry-heart-pop-keychain.jpg"],
    blurb: "A glossy cherry charm on a silver ring. For keys, bags, or just because.",
    description:
      "Juicy, glossy, obsessed. A cherry charm on a silver ring, for your keys or your bag, or just because red is your power colour.",
    details: ["Cherry charm on a silver ring", "Clip it to keys or a bag"],
    colours: ["Cherry red"],
    instagram: "https://www.instagram.com/sparkleheavenaccessories/p/DX-tJzpGpR_/"
  },
  {
    slug: "balloon-dog-keychain",
    name: "Balloon Dog Keychain",
    category: "Keychains",
    price: null,
    photos: ["balloon-dog-keychain.jpg"],
    blurb: "Balloon dog energy that never pops, on a gold ring. Seven colours.",
    description:
      "The cutest keychain on the block: a balloon dog that never pops, on a gold ring. Collect them all or gift one to your bestie.",
    details: ["Balloon dog charm on a gold ring", "Seven colours to choose from"],
    colours: ["Yellow", "Pink", "Purple", "and four more"],
    instagram: "https://www.instagram.com/sparkleheavenaccessories/p/DXo_az7GoyD/"
  }
];
