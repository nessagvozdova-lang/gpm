import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
async function main() {
  for (const [id, supabaseId, email, name, role] of [
    [
      "qa-customer",
      "11111111-1111-4111-8111-111111111111",
      "customer@example.test",
      "QA Customer",
      "CUSTOMER",
    ],
    [
      "qa-admin",
      "22222222-2222-4222-8222-222222222222",
      "admin@example.test",
      "QA Administrator",
      "ADMIN",
    ],
    [
      "qa-other",
      "33333333-3333-4333-8333-333333333333",
      "other@example.test",
      "QA Other",
      "CUSTOMER",
    ],
  ])
    await db.user.upsert({
      where: { id },
      update: {},
      create: { id, supabaseId, email, name, role },
    });
  const p = await db.product.findUniqueOrThrow({
    where: { slug: "the-milano-tote" },
    include: { variants: true },
  });
  await db.order.upsert({
    where: { id: "qa-delivered-order" },
    update: {},
    create: {
      id: "qa-delivered-order",
      number: "GPM-QA-DELIVERED",
      userId: "qa-customer",
      name: "QA Customer",
      email: "customer@example.test",
      phone: "+37360000123",
      address: {
        name: "QA Customer",
        line1: "QA Street 12",
        city: "Chisinau",
        postalCode: "MD-2001",
        country: "MD",
      },
      status: "DELIVERED",
      subtotal: p.price,
      shipping: 0,
      discount: 0,
      total: p.price,
      currency: "MDL",
      delivery: "standard",
      tracking: "QA-TRACKING-1",
      idempotencyKey: "qa-historical-order",
      items: {
        create: {
          name: p.name,
          image: "/images/handbag-gpm.jpg",
          price: p.price,
          quantity: 1,
          variantId: p.variants[0].id,
        },
      },
      payment: { create: { provider: "cod", status: "PAID", amount: p.price } },
    },
  });
  console.log(
    "Isolated synthetic customer, admin and delivered-order fixtures ready.",
  );
}
main().finally(() => db.$disconnect());
