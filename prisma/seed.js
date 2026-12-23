/* eslint-disable @typescript-eslint/no-require-imports */
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const DUMMY_IMAGE_PATH = "/images/dummy-product.png";

const CATEGORIES = [
  {
    name: "Electronics & Gadgets",
    slug: "electronics-gadgets",
    description: "Smart devices, audio gear, and everyday tech essentials.",
    priority: 1,
  },
  {
    name: "Fashion & Apparel",
    slug: "fashion-apparel",
    description: "Modern everyday wear, hoodies, footwear, and accessories.",
    priority: 2,
  },
  {
    name: "Home & Living",
    slug: "home-living",
    description: "Minimalist home decor, lighting, and kitchenware.",
    priority: 3,
  },
  {
    name: "Accessories & Lifestyle",
    slug: "accessories-lifestyle",
    description: "Bags, wallets, eyewear, and daily carry essentials.",
    priority: 4,
  },
];

const BRANDS = [
  { name: "Barvoco", slug: "barvoco", priority: 1 },
  { name: "Barvoco Studio", slug: "barvoco-studio", priority: 2 },
  { name: "Barvoco Essential", slug: "barvoco-essential", priority: 3 },
];

const TAGS = [
  {
    name: "Featured Products",
    slug: "featured-products",
    description: "Handpicked featured products from Barvoco.",
    show_on_home: true,
    display_order: 1,
    priority: 1,
    is_flash_sale: false,
  },
  {
    name: "New Arrivals",
    slug: "new-arrivals",
    description: "Latest arrivals freshly added to the store.",
    show_on_home: true,
    display_order: 2,
    priority: 2,
    is_flash_sale: false,
  },
  {
    name: "Best Sellers",
    slug: "best-sellers",
    description: "Most popular and top-rated items.",
    show_on_home: true,
    display_order: 3,
    priority: 3,
    is_flash_sale: false,
  },
  {
    name: "Flash Deals",
    slug: "flash-deals",
    description: "Limited-time special offers and discounts.",
    show_on_home: true,
    display_order: 4,
    priority: 4,
    is_flash_sale: true,
  },
  {
    name: "Trending Now",
    slug: "trending-now",
    description: "Trending picks loved by shoppers.",
    show_on_home: true,
    display_order: 5,
    priority: 5,
    is_flash_sale: false,
  },
];

const PRODUCTS = [
  {
    name: "Barvoco Wireless Noise-Canceling Earbuds",
    slug: "barvoco-wireless-noise-canceling-earbuds",
    categorySlug: "electronics-gadgets",
    brandSlug: "barvoco",
    tagSlugs: ["featured-products", "best-sellers", "trending-now"],
    cost_price: 1450,
    regular_price: 2990,
    sell_price: 2290,
    quantity: 45,
    short_description: "Active noise cancellation with 30-hour battery life and USB-C fast charging.",
    description:
      "<p>Experience crystal-clear sound with the Barvoco Wireless Noise-Canceling Earbuds. Designed for all-day comfort, featuring Bluetooth 5.3, low-latency mode, and IPX5 water resistance.</p>",
  },
  {
    name: "Barvoco Smart Fitness Watch Pro",
    slug: "barvoco-smart-fitness-watch-pro",
    categorySlug: "electronics-gadgets",
    brandSlug: "barvoco",
    tagSlugs: ["featured-products", "new-arrivals", "flash-deals"],
    cost_price: 2200,
    regular_price: 4500,
    sell_price: 3490,
    quantity: 30,
    short_description: "AMOLED display, heart-rate & SpO2 tracking, and 10-day battery life.",
    description:
      "<p>Stay on top of your health and notifications with the Barvoco Smart Fitness Watch Pro. Includes 100+ workout modes, sleep monitoring, and customizable watch faces.</p>",
  },
  {
    name: "Urban Minimalist Leather Backpack",
    slug: "urban-minimalist-leather-backpack",
    categorySlug: "accessories-lifestyle",
    brandSlug: "barvoco-studio",
    tagSlugs: ["featured-products", "best-sellers"],
    cost_price: 1600,
    regular_price: 3400,
    sell_price: 2650,
    quantity: 25,
    short_description: "Water-resistant vegan leather backpack with padded 15.6-inch laptop sleeve.",
    description:
      "<p>Crafted for daily commuters and travelers, this minimalist backpack combines sleek aesthetics with practical compartments for laptops, chargers, and notebooks.</p>",
  },
  {
    name: "Heavyweight Cotton Oversized Hoodie",
    slug: "heavyweight-cotton-oversized-hoodie",
    categorySlug: "fashion-apparel",
    brandSlug: "barvoco-studio",
    tagSlugs: ["new-arrivals", "trending-now"],
    cost_price: 850,
    regular_price: 1850,
    sell_price: 1490,
    quantity: 60,
    short_description: "400 GSM combed cotton fleece hoodie with relaxed fit.",
    description:
      "<p>Soft, breathable, and durable heavyweight cotton hoodie tailored for effortless everyday style across seasons.</p>",
  },
  {
    name: "Nordic Ceramic Coffee Mug Set (Set of 2)",
    slug: "nordic-ceramic-coffee-mug-set",
    categorySlug: "home-living",
    brandSlug: "barvoco-essential",
    tagSlugs: ["featured-products", "new-arrivals"],
    cost_price: 450,
    regular_price: 1100,
    sell_price: 850,
    quantity: 50,
    short_description: "Hand-glazed matte ceramic mugs, microwave and dishwasher safe.",
    description:
      "<p>Elevate your morning coffee ritual with our Nordic Ceramic Mug Set. Each 350ml mug features an ergonomic handle and minimalist matte finish.</p>",
  },
  {
    name: "LED Rechargeable Minimalist Desk Lamp",
    slug: "led-rechargeable-minimalist-desk-lamp",
    categorySlug: "home-living",
    brandSlug: "barvoco-essential",
    tagSlugs: ["best-sellers", "flash-deals"],
    cost_price: 780,
    regular_price: 1750,
    sell_price: 1290,
    quantity: 35,
    short_description: "3 color temperatures, touch dimming, and 18-hour cordless operation.",
    description:
      "<p>Designed for study desks and bedside tables, this aluminum LED lamp provides flicker-free warm and cool lighting with stepless touch dimming.</p>",
  },
  {
    name: "20000mAh 65W Fast Charge Power Bank",
    slug: "20000mah-65w-fast-charge-power-bank",
    categorySlug: "electronics-gadgets",
    brandSlug: "barvoco",
    tagSlugs: ["best-sellers", "flash-deals", "trending-now"],
    cost_price: 1700,
    regular_price: 3600,
    sell_price: 2790,
    quantity: 40,
    short_description: "Dual USB-C PD + USB-A ports capable of charging laptops and phones.",
    description:
      "<p>Never run out of battery on the go. Supports 65W Power Delivery fast charging with smart LED percentage display.</p>",
  },
  {
    name: "Classic Polarized UV400 Sunglasses",
    slug: "classic-polarized-uv400-sunglasses",
    categorySlug: "accessories-lifestyle",
    brandSlug: "barvoco-studio",
    tagSlugs: ["new-arrivals", "trending-now"],
    cost_price: 420,
    regular_price: 1200,
    sell_price: 890,
    quantity: 70,
    short_description: "Lightweight acetate frame with anti-glare polarized lenses.",
    description:
      "<p>Timeless silhouette offering 100% UVA/UVB protection and crisp glare-free vision for sunny days.</p>",
  },
  {
    name: "CloudStep Lightweight Running Sneakers",
    slug: "cloudstep-lightweight-running-sneakers",
    categorySlug: "fashion-apparel",
    brandSlug: "barvoco",
    tagSlugs: ["featured-products", "best-sellers"],
    cost_price: 1550,
    regular_price: 3200,
    sell_price: 2490,
    quantity: 38,
    short_description: "Breathable knit upper with cushioned EVA shock-absorbing sole.",
    description:
      "<p>Built for daily walks, gym sessions, and casual outings with ultra-lightweight cushioning and slip-resistant traction.</p>",
  },
  {
    name: "Slim RFID-Blocking Genuine Leather Wallet",
    slug: "slim-rfid-blocking-genuine-leather-wallet",
    categorySlug: "accessories-lifestyle",
    brandSlug: "barvoco-studio",
    tagSlugs: ["best-sellers", "trending-now"],
    cost_price: 480,
    regular_price: 1250,
    sell_price: 950,
    quantity: 65,
    short_description: "Full-grain leather bifold wallet holding up to 8 cards plus cash.",
    description:
      "<p>Slim pocket profile with built-in RFID shielding to keep your cards safe without bulk.</p>",
  },
  {
    name: "Insulated Stainless Steel Water Bottle (750ml)",
    slug: "insulated-stainless-steel-water-bottle-750ml",
    categorySlug: "home-living",
    brandSlug: "barvoco-essential",
    tagSlugs: ["new-arrivals", "flash-deals"],
    cost_price: 450,
    regular_price: 1050,
    sell_price: 790,
    quantity: 55,
    short_description: "Double-wall vacuum insulated bottle keeps drinks cold 24h or hot 12h.",
    description:
      "<p>BPA-free food-grade 304 stainless steel bottle with leak-proof cap and powder-coated matte grip.</p>",
  },
  {
    name: "Compact Wireless Mechanical Keyboard",
    slug: "compact-wireless-mechanical-keyboard",
    categorySlug: "electronics-gadgets",
    brandSlug: "barvoco",
    tagSlugs: ["featured-products", "trending-now"],
    cost_price: 2100,
    regular_price: 4200,
    sell_price: 3390,
    quantity: 22,
    short_description: "75% hot-swappable layout with tactile switches and multi-device Bluetooth.",
    description:
      "<p>Upgrade your workspace with crisp mechanical keystrokes, white backlight, and seamless switching across 3 devices.</p>",
  },
  {
    name: "Organic Canvas Everyday Tote Bag",
    slug: "organic-canvas-everyday-tote-bag",
    categorySlug: "accessories-lifestyle",
    brandSlug: "barvoco-essential",
    tagSlugs: ["new-arrivals"],
    cost_price: 320,
    regular_price: 850,
    sell_price: 650,
    quantity: 80,
    short_description: "Heavy-duty 16oz cotton canvas tote with zippered inner pocket.",
    description:
      "<p>Spacious, eco-friendly everyday tote bag ideal for groceries, books, or weekend errands.</p>",
  },
  {
    name: "Aromatic Lavender & Cedar Soy Candle",
    slug: "aromatic-lavender-cedar-soy-candle",
    categorySlug: "home-living",
    brandSlug: "barvoco-essential",
    tagSlugs: ["new-arrivals", "trending-now"],
    cost_price: 360,
    regular_price: 950,
    sell_price: 720,
    quantity: 48,
    short_description: "100% natural soy wax candle with 45-hour clean burn time.",
    description:
      "<p>Hand-poured calming blend of French lavender and warm cedarwood in a reusable amber glass jar.</p>",
  },
  {
    name: "Essential Crewneck Cotton T-Shirt (3-Pack)",
    slug: "essential-crewneck-cotton-tshirt-3-pack",
    categorySlug: "fashion-apparel",
    brandSlug: "barvoco-studio",
    tagSlugs: ["best-sellers", "flash-deals"],
    cost_price: 750,
    regular_price: 1650,
    sell_price: 1290,
    quantity: 50,
    short_description: "Pre-shrunk 180 GSM ringspun cotton tees in classic neutral tones.",
    description:
      "<p>Breathable everyday wardrobe staples designed for a clean tailored fit that holds its shape wash after wash.</p>",
  },
];

const SEED_NAME = "barvoco_dummy_catalog_v1";

const ALL_OWNER_PERMISSIONS = [
  "*",
  "Admin Control",
  "Customer & Review",
  "dashboard_view",
  "order_view",
  "order_create",
  "order_update",
  "order_delete",
  "product_view",
  "product_create",
  "product_update",
  "product_delete",
  "category_view",
  "category_create",
  "category_update",
  "category_delete",
  "campaign_view",
  "campaign_create",
  "campaign_update",
  "campaign_delete",
  "content_view",
  "content_update",
  "review_view",
  "review_update",
  "review_delete",
  "settings_view",
  "settings_update",
  "analytics_view",
  "user_view",
  "user_update",
  "user_delete",
  "incomplete_order_view",
  "chat_view",
];

const OWNER_ADMIN = {
  name: "Arfat Hossain",
  email: "barvoco24@gmail.com",
  phone: "01895687474",
  // bcrypt hash (10 rounds) — plaintext is never stored in repo
  passwordHash: "$2b$10$HZ.bA04mdfQooBVrGg6Ql.IhNV6veh2e8KHh5CFYVnQkkKvgMepui",
  permissions: ALL_OWNER_PERMISSIONS,
};

async function ensureOwnerAdmin() {
  const existing = await prisma.user.findFirst({
    where: {
      OR: [{ email: OWNER_ADMIN.email }, { phone: OWNER_ADMIN.phone }],
    },
  });

  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: {
        name: OWNER_ADMIN.name,
        email: OWNER_ADMIN.email,
        phone: OWNER_ADMIN.phone,
        password: OWNER_ADMIN.passwordHash,
        role: "ADMIN",
        status: "active",
        is_verified: true,
        permissions: OWNER_ADMIN.permissions,
      },
    });
    console.log(`[Seed] Ensured Super Admin owner: ${OWNER_ADMIN.email}`);
  } else {
    await prisma.user.create({
      data: {
        name: OWNER_ADMIN.name,
        email: OWNER_ADMIN.email,
        phone: OWNER_ADMIN.phone,
        password: OWNER_ADMIN.passwordHash,
        role: "ADMIN",
        status: "active",
        is_verified: true,
        permissions: OWNER_ADMIN.permissions,
      },
    });
    console.log(`[Seed] Created Super Admin owner: ${OWNER_ADMIN.email}`);
  }
}

async function main() {
  await ensureOwnerAdmin();

  const force = process.argv.includes("--force");

  const alreadySeeded = await prisma.seedHistory.findUnique({
    where: { name: SEED_NAME },
  });

  if (alreadySeeded && !force) {
    console.log(
      `[Seed] Skipping seed: "${SEED_NAME}" was already applied on ${alreadySeeded.applied_at.toISOString()}.`,
    );
    return;
  }

  const existingCount = await prisma.products.count();
  if (existingCount > 0 && !force) {
    await prisma.seedHistory.upsert({
      where: { name: SEED_NAME },
      update: {},
      create: { name: SEED_NAME },
    });
    console.log(
      `[Seed] Skipping seed: ${existingCount} products already exist. Marked "${SEED_NAME}" as applied.`,
    );
    return;
  }

  console.log("[Seed] Seeding Barvoco categories, brands, tags, and dummy products...");

  // 1. Unit
  const unit = await prisma.unit.upsert({
    where: { slug: "pcs" },
    update: {},
    create: { name: "Pcs", slug: "pcs", priority: 1, status: "active" },
  });

  // 2. Categories
  const categoryMap = new Map();
  for (const cat of CATEGORIES) {
    const saved = await prisma.categories.upsert({
      where: { slug: cat.slug },
      update: {
        name: cat.name,
        description: cat.description,
        priority: cat.priority,
        status: "active",
      },
      create: {
        name: cat.name,
        slug: cat.slug,
        description: cat.description,
        priority: cat.priority,
        image_url: DUMMY_IMAGE_PATH,
        status: "active",
      },
    });
    categoryMap.set(cat.slug, saved.id);
  }

  // 3. Brands
  const brandMap = new Map();
  for (const brand of BRANDS) {
    const saved = await prisma.brands.upsert({
      where: { slug: brand.slug },
      update: { name: brand.name, priority: brand.priority, status: "active" },
      create: {
        name: brand.name,
        slug: brand.slug,
        logo_url: DUMMY_IMAGE_PATH,
        priority: brand.priority,
        status: "active",
      },
    });
    brandMap.set(brand.slug, saved.id);
  }

  // 4. Tags
  const now = new Date();
  const nextMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const tagMap = new Map();
  for (const tag of TAGS) {
    const saved = await prisma.tags.upsert({
      where: { slug: tag.slug },
      update: {
        name: tag.name,
        description: tag.description,
        show_on_home: tag.show_on_home,
        display_order: tag.display_order,
        priority: tag.priority,
        is_flash_sale: tag.is_flash_sale,
        start_date: tag.is_flash_sale ? now : null,
        end_date: tag.is_flash_sale ? nextMonth : null,
        status: "active",
      },
      create: {
        name: tag.name,
        slug: tag.slug,
        description: tag.description,
        image_url: DUMMY_IMAGE_PATH,
        show_on_home: tag.show_on_home,
        display_order: tag.display_order,
        priority: tag.priority,
        is_flash_sale: tag.is_flash_sale,
        start_date: tag.is_flash_sale ? now : null,
        end_date: tag.is_flash_sale ? nextMonth : null,
        status: "active",
      },
    });
    tagMap.set(tag.slug, saved.id);
  }

  // 5. Products
  for (let i = 0; i < PRODUCTS.length; i++) {
    const p = PRODUCTS[i];
    const categoryId = categoryMap.get(p.categorySlug) || null;
    const brandId = brandMap.get(p.brandSlug) || null;
    const sku = `BRV-${String(i + 1).padStart(4, "0")}`;
    const uid = `barvoco-prod-${i + 1}`;

    const imagePayload = [
      {
        url: DUMMY_IMAGE_PATH,
        title: p.name,
        alt_text: p.name,
        caption: p.name,
      },
    ];

    const product = await prisma.products.upsert({
      where: { slug: p.slug },
      update: {
        name: p.name,
        short_description: p.short_description,
        description: p.description,
        cost_price: p.cost_price,
        regular_price: p.regular_price,
        sell_price: p.sell_price,
        quantity: p.quantity,
        status: "PUBLISHED",
        images: imagePayload,
        category_id: categoryId,
        brand_id: brandId,
        unit_id: unit.id,
      },
      create: {
        uid,
        name: p.name,
        slug: p.slug,
        short_description: p.short_description,
        description: p.description,
        cost_price: p.cost_price,
        regular_price: p.regular_price,
        sell_price: p.sell_price,
        quantity: p.quantity,
        unit_name: "Pcs",
        unit_id: unit.id,
        category_id: categoryId,
        brand_id: brandId,
        sku,
        priority: i + 1,
        status: "PUBLISHED",
        images: imagePayload,
        real_images: [DUMMY_IMAGE_PATH],
        meta_title: `${p.name} | Barvoco`,
        meta_description: p.short_description,
        search_tags: p.tagSlugs.join(", "),
      },
    });

    if (categoryId) {
      await prisma.productCategories.upsert({
        where: {
          product_id_category_id: {
            product_id: product.id,
            category_id: categoryId,
          },
        },
        update: {},
        create: {
          product_id: product.id,
          category_id: categoryId,
          position: i,
        },
      });
    }

    for (const tagSlug of p.tagSlugs) {
      const tagId = tagMap.get(tagSlug);
      if (!tagId) continue;
      await prisma.productTags.upsert({
        where: {
          product_id_tag_id: {
            product_id: product.id,
            tag_id: tagId,
          },
        },
        update: {},
        create: {
          product_id: product.id,
          tag_id: tagId,
          position: i,
        },
      });
    }
  }

  await prisma.seedHistory.upsert({
    where: { name: SEED_NAME },
    update: { applied_at: new Date() },
    create: { name: SEED_NAME },
  });

  console.log(
    `[Seed] Successfully seeded ${CATEGORIES.length} categories, ${BRANDS.length} brands, ${TAGS.length} tags, and ${PRODUCTS.length} dummy products.`,
  );
}

main()
  .catch((err) => {
    console.error("[Seed] Error seeding database:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
