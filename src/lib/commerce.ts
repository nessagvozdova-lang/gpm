import { Prisma } from "@prisma/client";
import { db } from "./db";
import { FIRST_PURCHASE_CODE, STORE_CURRENCY } from "./store-config";
import { calculateTotals } from "./pricing";
export class CouponError extends Error {}
export class CategorySelectionError extends Error {}

export async function resolveProductCategories(
  tx: Prisma.TransactionClient,
  categoryId: string,
  categoryIds?: string[],
  previous?: { categoryId: string; categories: { id: string }[] } | null,
) {
  const selected = [
    ...new Set(
      categoryIds ?? [
        categoryId,
        ...(previous?.categories ?? [])
          .filter((category) => category.id !== previous?.categoryId)
          .map((category) => category.id),
      ],
    ),
  ];
  const count = await tx.category.count({ where: { id: { in: selected } } });
  if (count !== selected.length)
    throw new CategorySelectionError(
      "One or more categories are no longer available. Refresh and try again.",
    );
  return selected;
}
export const productInclude = {
  category: true,
  categories: true,
  images: { orderBy: { position: "asc" as const } },
  variants: { orderBy: { sku: "asc" as const }, include: { inventory: true } },
  reviews: {
    where: { moderation: "APPROVED" },
    select: {
      id: true,
      rating: true,
      body: true,
      createdAt: true,
      user: { select: { name: true } },
    },
  },
};
export const cartInclude = {
  items: {
    include: {
      variant: {
        include: {
          inventory: true,
          product: {
            include: { images: { orderBy: { position: "asc" as const } } },
          },
        },
      },
    },
  },
};
export function currencyRate(currency: string) {
  if (currency !== STORE_CURRENCY) throw new Error("Only MDL is supported.");
  return 1;
}
export function quote(
  subtotal: number,
  delivery: string,
  discountPercent = 0,
  currency = STORE_CURRENCY as string,
) {
  return calculateTotals(
    [{ price: subtotal, quantity: 1 }],
    delivery,
    discountPercent,
    currencyRate(currency),
  );
}
export async function transaction<T>(
  run: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(run, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 10000,
        timeout: 10000,
      });
    } catch (error) {
      if (
        attempt >= 3 ||
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        !["P2034", "P2028", "P1008"].includes(error.code)
      )
        throw error;
      await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
    }
  }
}
export async function coupon(
  code: string | undefined,
  subtotal: number,
  tx: Prisma.TransactionClient = db,
  customer: { email?: string; userId?: string } = {},
) {
  if (!code) return null;
  const row = await tx.discount.findUnique({
    where: { code: code.trim().toUpperCase() },
  });
  if (
    !row ||
    !row.active ||
    row.uses >= row.maxUses ||
    (row.expiresAt && row.expiresAt < new Date()) ||
    subtotal < row.minimum
  )
    throw new CouponError(
      "This code is unavailable or the minimum order has not been reached.",
    );
  if (row.code === FIRST_PURCHASE_CODE) {
    const email = customer.email?.trim().toLowerCase();
    if (!email && !customer.userId)
      throw new CouponError(
        "Enter your email address to check your first-purchase discount.",
      );
    const previousOrder = await tx.order.findFirst({
      where: {
        status: { not: "CANCELLED" },
        OR: [
          ...(email ? [{ email }] : []),
          ...(customer.userId ? [{ userId: customer.userId }] : []),
        ],
      },
      select: { id: true },
    });
    if (previousOrder)
      throw new CouponError("GPM21 is available only for your first purchase.");
  }
  return row;
}
type ReleaseOptions = {
  onlyAwaitingPayment?: boolean;
  restoreCart?: boolean;
  allowProcessing?: boolean;
  paymentStatus?: string;
};
export async function releaseOrderInTransaction(
  tx: Prisma.TransactionClient,
  id: string,
  status = "CANCELLED",
  options: ReleaseOptions = {},
) {
  const order = await tx.order.findUnique({
    where: { id },
    include: { items: true, payment: true },
  });
  const allowed = options.onlyAwaitingPayment
    ? ["AWAITING_PAYMENT"]
    : [
        "PLACED",
        "AWAITING_PAYMENT",
        ...(options.allowProcessing ? ["PROCESSING"] : []),
      ];
  if (
    !order ||
    !allowed.includes(order.status) ||
    order.payment?.status === "PAID" ||
    order.payment?.status === "REFUNDED" ||
    order.payment?.status === "REFUND_PENDING"
  )
    return false;
  const changed = await tx.order.updateMany({
    where: { id, status: order.status },
    data: { status },
  });
  if (!changed.count) return false;
  for (const item of order.items)
    await tx.inventory.update({
      where: { variantId: item.variantId },
      data: { quantity: { increment: item.quantity } },
    });
  if (order.coupon)
    await tx.discount.updateMany({
      where: { code: order.coupon, uses: { gt: 0 } },
      data: { uses: { decrement: 1 } },
    });
  await tx.payment.updateMany({
    where: { orderId: id, status: "PENDING" },
    data: { status: options.paymentStatus || "CANCELLED" },
  });
  if (options.restoreCart) {
    const cartId = order.idempotencyKey.split(":")[0];
    if (
      /^[a-f0-9]{64}$/.test(cartId) &&
      (await tx.cart.findUnique({ where: { id: cartId } }))
    ) {
      for (const item of order.items) {
        const current = await tx.cartItem.findUnique({
            where: { cartId_variantId: { cartId, variantId: item.variantId } },
          }),
          inventory = await tx.inventory.findUnique({
            where: { variantId: item.variantId },
          });
        const quantity = Math.min(
          20,
          inventory?.quantity || 0,
          (current?.quantity || 0) + item.quantity,
        );
        if (quantity > 0)
          await tx.cartItem.upsert({
            where: { cartId_variantId: { cartId, variantId: item.variantId } },
            create: { cartId, variantId: item.variantId, quantity },
            update: { quantity },
          });
      }
    }
  }
  return true;
}
export async function releaseOrder(
  id: string,
  status = "CANCELLED",
  options: ReleaseOptions = {},
) {
  return transaction((tx) =>
    releaseOrderInTransaction(tx, id, status, options),
  );
}
