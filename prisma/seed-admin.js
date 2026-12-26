/* eslint-disable @typescript-eslint/no-require-imports */
const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcrypt");

const prisma = new PrismaClient();

const ALL_ADMIN_PERMISSIONS = [
  "Dashboard",
  "Orders",
  "Products",
  "Catalog",
  "Inventory",
  "Customer & Review",
  "Website Content",
  "Campaign",
  "Settings",
  "Admin Control",
  "Auditlog",
];

async function main() {
  const adminPhone = process.env.SEED_ADMIN_PHONE || "01700000000";
  const adminEmail = process.env.SEED_ADMIN_EMAIL || "admin@barvoco.com";
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || "Barvoco@123";

  const existingAdmin = await prisma.user.findFirst({
    where: { role: "ADMIN" },
    select: { id: true, phone: true, email: true, name: true, permissions: true },
  });

  if (existingAdmin) {
    if (!existingAdmin.permissions || existingAdmin.permissions.length === 0) {
      await prisma.user.update({
        where: { id: existingAdmin.id },
        data: { permissions: ALL_ADMIN_PERMISSIONS },
      });
      console.log(
        `[Admin Seed] Granted all permissions to existing ADMIN -> Phone: ${existingAdmin.phone}`,
      );
    } else {
      console.log(
        `[Admin Seed] Existing ADMIN found -> Name: ${existingAdmin.name} | Phone: ${existingAdmin.phone} | Email: ${existingAdmin.email}`,
      );
    }
    return;
  }

  const hashedPassword = await bcrypt.hash(adminPassword, 10);

  await prisma.user.upsert({
    where: { phone: adminPhone },
    update: {
      password: hashedPassword,
      role: "ADMIN",
      status: "active",
      is_verified: true,
      permissions: ALL_ADMIN_PERMISSIONS,
    },
    create: {
      name: "Barvoco Admin",
      email: adminEmail,
      phone: adminPhone,
      password: hashedPassword,
      role: "ADMIN",
      status: "active",
      is_verified: true,
      permissions: ALL_ADMIN_PERMISSIONS,
    },
  });

  console.log(
    `[Admin Seed] Created local ADMIN with full permissions -> Phone: ${adminPhone} | Password: ${adminPassword}`,
  );
}

main()
  .catch((err) => {
    console.error("[Admin Seed] Error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
