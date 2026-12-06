import { withVariantPrices, priceCart } from "@/lib/variant-prices-server";
import { variantPricesKey } from "@/lib/variant-prices";
import {
  BOX_RECOMMENDATION_PREFIX,
  boxRecommendationKey,
  readBoxRules,
} from "@/lib/box-recommendations";
import {
  getRecommendedBoxes,
  saveBoxRecommendations,
  BoxRecommendationError,
} from "@/lib/box-recommendations-server";
import {
  ACCOUNT_PAGE_MEDIA_KEY,
  accountPageMediaSchema,
} from "@/lib/account-page-media";
import { ABOUT_PAGE_KEY, aboutPageSchema } from "@/lib/about-page";
import { arrangeCatalog } from "@/lib/catalog-arrangement";
import { catalogSearchCategorySlugs } from "@/lib/catalog-search";
import { HOME_TRAVEL_KEY, homeTravelSchema } from "@/lib/home-travel";
import { DELIVERY_COUNTRY, isExpressCity } from "@/lib/store-config";
import { HOME_HERO_KEY, homeHeroSchema } from "@/lib/home-hero";
import { getLocale } from "@/lib/locale-server";
import { productText } from "@/lib/product-text";
import { translateProduct } from "@/lib/translate-product";
import {
  ComplianceError,
  POLICY_VERSION,
  subscribeNewsletter,
} from "@/lib/compliance";
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import Stripe from "stripe";
import { uploadImage, MAX_IMAGE_BYTES } from "@/lib/upload";
import { localIntegrationEndpoint } from "@/lib/integration-endpoint";
import { db } from "@/lib/db";
import { calculateTotals } from "@/lib/pricing";
import {
  DELIVERY_SETTINGS_KEY,
  deliverySettingsSchema,
  resolveDeliveryOptions,
} from "@/lib/delivery-settings";
import { getDeliverySettings } from "@/lib/delivery-server";
import { suitcaseSizeValues } from "@/lib/suitcase-sizes";
import { currentUser, cartId, cookieOptions, secret, limit } from "@/lib/auth";
import {
  productInclude,
  cartInclude,
  coupon,
  CouponError,
  CategorySelectionError,
  resolveProductCategories,
  releaseOrder,
  currencyRate,
  transaction,
  releaseOrderInTransaction,
} from "@/lib/commerce";
import {
  catalogQuerySchema,
  catalogEditorSchema,
  productTranslationSchema,
  checkoutSchema,
  productSchema,
  productSaveSchema,
  email,
  password,
  addressSchema,
} from "@/lib/validation";
import { sendEmail } from "@/lib/email";
import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { supabaseConfigured } from "@/lib/supabase/config";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const ok = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
const publicUser = (
  u: { id: string; name: string; email: string; role: string } | null,
) => u && { id: u.id, name: u.name, email: u.email, role: u.role };
class HttpError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
const stripeClient = () => {
  if (!process.env.STRIPE_SECRET_KEY)
    throw new HttpError(
      "Card payments are not configured. Please choose payment on delivery.",
      503,
    );
  const endpoint = localIntegrationEndpoint(
    process.env.STRIPE_API_BASE_URL,
    process.env.STRIPE_SECRET_KEY.startsWith("sk_test_"),
  );
  return new Stripe(process.env.STRIPE_SECRET_KEY, {
    httpClient: Stripe.createFetchHttpClient(),
    ...(endpoint
      ? {
          host: endpoint.hostname,
          port: Number(endpoint.port || 80),
          protocol: endpoint.protocol.slice(0, -1) as "http" | "https",
          maxNetworkRetries: 0,
        }
      : {}),
  });
};
async function handler(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  try {
    const { path } = await context.params;
    const route = path.join("/");
    const method = req.method;
    const mutation = method !== "GET";
    if (mutation && route !== "payments/webhook") {
      const origin = req.headers.get("origin");
      const expected = new URL(process.env.APP_URL || req.url).origin;
      if (
        origin &&
        origin !== expected &&
        !(
          process.env.NODE_ENV !== "production" &&
          /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
        )
      )
        throw new HttpError("Request origin rejected", 403);
      if (!origin && req.headers.get("sec-fetch-site") === "cross-site")
        throw new HttpError("Request origin rejected", 403);
      if (
        Number(req.headers.get("content-length") || 0) >
        (route === "admin/upload" ? MAX_IMAGE_BYTES + 65536 : 150000)
      )
        throw new HttpError("Request too large", 413);
    }
    const user = await currentUser();
    const requireUser = () => {
      if (!user) throw new HttpError("Please sign in to continue.", 401);
      return user;
    };
    const requireAdmin = () => {
      if (requireUser().role !== "ADMIN")
        throw new HttpError("Administrator access required.", 403);
    };
    const body = async () => {
      const raw = await req.text();
      if (raw.length > 150000) throw new HttpError("Request too large", 413);
      try {
        return JSON.parse(raw);
      } catch {
        throw new HttpError("Invalid JSON");
      }
    };
    if (route === "config" && method === "GET")
      return ok({
        cardEnabled: !!process.env.STRIPE_SECRET_KEY,
        codEnabled: process.env.ALLOW_COD !== "false",
        development: process.env.NODE_ENV !== "production",
        currency: "MDL",
        countries: [DELIVERY_COUNTRY],
        deliverySettings: await getDeliverySettings(),
        deliveryNow: Date.now(),
      });
    if (route === "products" && method === "GET") {
      const p = req.nextUrl.searchParams;
      const legacyCabin =
        p.get("category") === "suitcases" && p.get("size") === "Cabin";
      const category = legacyCabin ? "hand-luggage" : p.get("category");
      const size = legacyCabin ? null : p.get("size");
      const search = p.get("q")?.slice(0, 100).trim();
      const categories = await db.category.findMany();
      const searchCategories =
        search && catalogSearchCategorySlugs(search, categories);
      const query = catalogQuerySchema.parse(Object.fromEntries(p));
      const sort = query.sort;
      const price = { gte: query.min ?? 0, lte: query.max ?? 10000000 };
      const where: Prisma.ProductWhereInput = {
        active: true,
        price,
        ...(category
          ? {
              AND: [
                {
                  OR: [
                    { category: { slug: category } },
                    { categories: { some: { slug: category } } },
                  ],
                },
              ],
            }
          : {}),
        ...(searchCategories
          ? {
              OR: [
                { category: { slug: { in: searchCategories } } },
                { categories: { some: { slug: { in: searchCategories } } } },
              ],
            }
          : search
            ? {
                OR: [
                  { name: { contains: search } },
                  { description: { contains: search } },
                  { nameRu: { contains: search } },
                  { nameRo: { contains: search } },
                  { nameEn: { contains: search } },
                  { descriptionRu: { contains: search } },
                  { descriptionRo: { contains: search } },
                  { descriptionEn: { contains: search } },
                  {
                    variants: {
                      some: {
                        OR: [
                          { color: { contains: search } },
                          { colorRu: { contains: search } },
                          { colorRo: { contains: search } },
                          { colorEn: { contains: search } },
                        ],
                      },
                    },
                  },
                ],
              }
            : {}),
        ...(p.get("material") ? { material: p.get("material")! } : {}),
        ...(p.get("brand") ? { brand: p.get("brand")! } : {}),
        ...(p.get("featured") ? { featured: true } : {}),
        ...(p.get("color") || size || p.get("stock")
          ? {
              variants: {
                some: {
                  ...(p.get("color") ? { color: p.get("color")! } : {}),
                  ...(size
                    ? {
                        size:
                          category === "suitcases"
                            ? { in: suitcaseSizeValues(size) }
                            : size,
                      }
                    : {}),
                  ...(p.get("stock")
                    ? { inventory: { quantity: { gt: 0 } } }
                    : {}),
                },
              },
            }
          : {}),
      };
      const take = 12,
        page = query.page;
      const orderBy: Prisma.ProductOrderByWithRelationInput =
        sort === "price-low"
          ? { price: "asc" }
          : sort === "price-high"
            ? { price: "desc" }
            : sort === "popular"
              ? { reviews: { _count: "desc" } }
              : { createdAt: "desc" };
      const [products, total] = await Promise.all([
        db.product.findMany({
          where,
          include: productInclude,
          orderBy: [orderBy, { id: "asc" }],
          ...(sort === "recommended" ? {} : { skip: (page - 1) * take, take }),
        }),
        db.product.count({ where }),
      ]);
      return ok({
        products: await withVariantPrices(
          sort === "recommended"
            ? arrangeCatalog(products).slice((page - 1) * take, page * take)
            : products,
        ),
        total,
        page,
        pages: Math.ceil(total / take),
        categories,
      });
    }
    if (path[0] === "products" && path[1] && method === "GET") {
      const product = await db.product.findFirst({
        where: { slug: path[1], active: true },
        include: productInclude,
      });
      if (!product) throw new HttpError("Product not found", 404);
      const related = await db.product.findMany({
        where: {
          active: true,
          OR: [
            {
              categoryId: {
                in: [
                  product.categoryId,
                  ...product.categories.map((category) => category.id),
                ],
              },
            },
            {
              categories: {
                some: {
                  id: {
                    in: [
                      product.categoryId,
                      ...product.categories.map((category) => category.id),
                    ],
                  },
                },
              },
            },
          ],
          id: { not: product.id },
        },
        include: productInclude,
        take: 4,
      });
      return ok({
        product: (await withVariantPrices([product]))[0],
        related: await withVariantPrices(related),
        recommendedBoxes: await getRecommendedBoxes(product),
      });
    }
    if (route === "categories" && method === "GET")
      return ok(
        await db.category.findMany({
          include: { _count: { select: { products: true } } },
        }),
      );
    if (route === "banners" && method === "GET")
      return ok(await db.banner.findMany({ where: { active: true } }));
    if (route === "auth/me" && method === "GET") return ok(publicUser(user));
    if (route === "auth/register" && method === "POST") {
      if (!supabaseConfigured())
        throw new HttpError("Account registration is not configured.", 503);
      const data = z
        .object({ name: z.string().trim().min(2).max(120), email, password })
        .parse(await body());
      await limit(`register:${data.email}`, 4, 3600000);
      const supabase = await createSupabaseClient();
      const origin = process.env.APP_URL || req.nextUrl.origin;
      const { data: result, error } = await supabase.auth.signUp({
        email: data.email,
        password: data.password,
        options: {
          data: { full_name: data.name },
          emailRedirectTo: `${origin}/auth/callback?next=/account`,
        },
      });
      if (error)
        throw new HttpError(error.message, error.status === 429 ? 429 : 400);
      if (!result.session)
        return ok(
          {
            requiresConfirmation: true,
            message:
              "Check your inbox and confirm your email address to finish creating your account.",
          },
          201,
        );
      return ok(publicUser(await currentUser()), 201);
    }
    if (route === "auth/login" && method === "POST") {
      const data = z
        .object({ email, password: z.string().max(128) })
        .parse(await body());
      await limit(`login:${data.email}`, 10, 900000);
      const supabase = await createSupabaseClient();
      const { error } = await supabase.auth.signInWithPassword(data);
      if (error)
        throw new HttpError(
          error.code === "email_not_confirmed"
            ? "Please confirm your email address before signing in."
            : "The email or password is incorrect.",
          401,
        );
      return ok(publicUser(await currentUser()));
    }
    if (route === "auth/logout" && method === "POST") {
      const supabase = await createSupabaseClient();
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw new HttpError("Sign out failed. Please try again.");
      (await cookies()).set("gpm_session", "", { ...cookieOptions, maxAge: 0 });
      return ok({ success: true });
    }
    if (route === "auth/forgot" && method === "POST") {
      const data = z.object({ email }).parse(await body());
      await limit(`reset:${data.email}`, 3, 3600000);
      const supabase = await createSupabaseClient();
      const { error } = await supabase.auth.resetPasswordForEmail(data.email, {
        redirectTo: `${process.env.APP_URL || req.nextUrl.origin}/auth/callback?next=/reset-password`,
      });
      if (error && error.status === 429)
        throw new HttpError("Please wait before requesting another link.", 429);
      return ok({
        message:
          "If an account exists, a password reset link has been sent. Please check your inbox.",
      });
    }
    if (route === "auth/reset" && method === "POST") {
      const data = z.object({ password }).parse(await body());
      requireUser();
      const supabase = await createSupabaseClient();
      const { error } = await supabase.auth.updateUser({
        password: data.password,
      });
      if (error) throw new HttpError(error.message);
      await supabase.auth.signOut({ scope: "global" });
      return ok({ success: true });
    }
    if (route === "account" && method === "GET") {
      const u = requireUser();
      return ok({
        user: publicUser(u),
        addresses: await db.address.findMany({ where: { userId: u.id } }),
        orders: await db.order.findMany({
          where: { userId: u.id },
          include: { items: true, payment: true },
          orderBy: { createdAt: "desc" },
        }),
      });
    }
    if (route === "account" && method === "PATCH") {
      const u = requireUser();
      const data = z
        .object({ name: z.string().trim().min(2).max(120) })
        .parse(await body());
      const supabase = await createSupabaseClient();
      const { error } = await supabase
        .from("gpm_profiles")
        .update({ display_name: data.name })
        .eq("user_id", u.supabaseId!);
      if (error) throw new HttpError("Your profile could not be saved.");
      return ok(
        publicUser(await db.user.update({ where: { id: u.id }, data })),
      );
    }
    if (route === "addresses" && method === "POST") {
      const u = requireUser();
      const address = addressSchema.parse(await body());
      if (address.country !== DELIVERY_COUNTRY)
        throw new HttpError("Delivery is not available to this country.");
      return ok(
        await db.address.create({
          data: { ...address, userId: u.id },
        }),
        201,
      );
    }
    if (path[0] === "addresses" && path[1] && method === "DELETE") {
      const u = requireUser();
      await db.address.deleteMany({ where: { id: path[1], userId: u.id } });
      return ok({ success: true });
    }
    if (route === "cart") {
      const id = await cartId();
      if (method === "GET")
        return ok(
          await priceCart(
            await db.cart.findUniqueOrThrow({
              where: { id },
              include: cartInclude,
            }),
          ),
        );
      if (method === "POST" || method === "PATCH") {
        const data = z
          .object({
            variantId: z.string(),
            quantity: z.number().int().min(0).max(20),
          })
          .parse(await body());
        await transaction(async (tx) => {
          const variant = await tx.productVariant.findUnique({
            where: { id: data.variantId },
            include: { inventory: true, product: true },
          });
          if (!variant?.product.active)
            throw new HttpError("This item is no longer available.");
          const existing = await tx.cartItem.findUnique({
            where: {
              cartId_variantId: { cartId: id, variantId: data.variantId },
            },
          });
          const quantity =
            method === "POST"
              ? (existing?.quantity || 0) + data.quantity
              : data.quantity;
          if (quantity > 20 || quantity > (variant.inventory?.quantity || 0))
            throw new HttpError("The requested quantity is not in stock.");
          if (quantity === 0)
            await tx.cartItem.deleteMany({
              where: { cartId: id, variantId: data.variantId },
            });
          else
            await tx.cartItem.upsert({
              where: {
                cartId_variantId: { cartId: id, variantId: data.variantId },
              },
              create: { cartId: id, variantId: data.variantId, quantity },
              update: { quantity },
            });
        });
        return ok(
          await priceCart(
            await db.cart.findUniqueOrThrow({
              where: { id },
              include: cartInclude,
            }),
          ),
        );
      }
    }
    if (route === "coupon" && method === "POST") {
      const data = z
        .object({ code: z.string().max(40), email: email.optional() })
        .parse(await body());
      const cart = await priceCart(
        await db.cart.findUniqueOrThrow({
          where: { id: await cartId() },
          include: cartInclude,
        }),
      );
      const subtotal = cart.items.reduce(
        (s, i) => s + i.quantity * i.variant.product.price,
        0,
      );
      const discount = await coupon(data.code, subtotal, db, {
        email: data.email || user?.email,
        userId: user?.id,
      });
      return ok({ percent: discount?.percent || 0, code: discount?.code });
    }
    if (route === "wishlist" && method === "GET") {
      const u = requireUser();
      return ok(
        await db.wishlist.findMany({
          where: { userId: u.id },
          include: { product: { include: productInclude } },
        }),
      );
    }
    if (route === "wishlist" && method === "POST") {
      const u = requireUser();
      const data = z.object({ productId: z.string() }).parse(await body());
      const p = await db.product.findFirst({
        where: { id: data.productId, active: true },
      });
      if (!p) throw new HttpError("Product not found", 404);
      const where = {
        userId_productId: { userId: u.id, productId: data.productId },
      };
      const found = await db.wishlist.findUnique({ where });
      if (found) await db.wishlist.delete({ where });
      else
        await db.wishlist.create({
          data: { userId: u.id, productId: data.productId },
        });
      return ok({ saved: !found });
    }
    if (route === "reviews" && method === "POST") {
      const u = requireUser();
      const data = z
        .object({
          productId: z.string(),
          rating: z.number().int().min(1).max(5),
          body: z.string().trim().min(10).max(2000),
        })
        .parse(await body());
      await limit(`reviews:${u.id}`, 10, 3600000);
      const purchased = await db.orderItem.findFirst({
        where: {
          variant: { productId: data.productId },
          order: { userId: u.id, status: "DELIVERED" },
        },
      });
      if (!purchased)
        throw new HttpError(
          "Reviews are available after your order has been delivered.",
        );
      return ok(
        await db.review.upsert({
          where: {
            userId_productId: { userId: u.id, productId: data.productId },
          },
          create: { ...data, userId: u.id },
          update: {
            rating: data.rating,
            body: data.body,
            moderation: "PENDING",
          },
        }),
      );
    }
    if (route === "contact" && method === "POST") {
      const data = z
        .object({
          name: z.string().trim().min(2).max(120),
          email,
          phone: z.string().trim().min(3).max(30),
          subject: z.string().trim().min(3).max(150).default("General enquiry"),
          message: z.string().trim().min(10).max(5000),
          website: z.string().max(0).optional(),
        })
        .parse(await body());
      await limit(`contact:${data.email}`, 5, 3600000);
      const { website: _, ...message } = data;
      await db.contactMessage.create({ data: message });
      return ok(
        {
          message: "Your message has reached our team. We will reply by email.",
        },
        201,
      );
    }
    if (route === "newsletter" && method === "POST") {
      const data = z
        .object({ email, consent: z.literal(true) })
        .parse(await body());
      await limit(`newsletter:${data.email}`, 5, 3600000);
      return ok(await subscribeNewsletter(data.email));
    }
    if (route === "checkout" && method === "POST") {
      const data = checkoutSchema.parse(await body());
      const locale = await getLocale();
      const id = await cartId();
      await limit(`checkout:${id}`, 15, 3600000);
      if (data.payment === "cod" && process.env.ALLOW_COD === "false")
        throw new HttpError("Payment on delivery is unavailable.");
      if (data.payment === "card") stripeClient();
      const key = `${id}:${data.idempotencyKey}`;
      const previous = await db.order.findUnique({
        where: { idempotencyKey: key },
        include: { payment: true },
      });
      if (previous)
        return ok({
          order: previous,
          url:
            previous.payment?.provider === "stripe" &&
            previous.payment.reference
              ? (
                  await stripeClient().checkout.sessions.retrieve(
                    previous.payment.reference,
                  )
                ).url
              : null,
        });
      if (data.address.country !== DELIVERY_COUNTRY)
        throw new HttpError("Delivery is not available to this country.");
      if (data.delivery === "express" && !isExpressCity(data.address.city))
        throw new HttpError("Express delivery is available only in Chișinău.");
      const order = await transaction(async (tx) => {
        const existing = await tx.order.findUnique({
          where: { idempotencyKey: key },
          include: { items: true, payment: true },
        });
        if (existing) return existing;
        const cart = await priceCart(
          await tx.cart.findUniqueOrThrow({
            where: { id },
            include: cartInclude,
          }),
          tx,
        );
        if (!cart.items.length)
          throw new HttpError("Your shopping bag is empty.");
        const subtotal = cart.items.reduce(
          (s, i) => s + i.quantity * i.variant.product.price,
          0,
        );
        const discount = await coupon(data.coupon, subtotal, tx, {
          email: data.email,
          userId: user?.id,
        });
        const totals = calculateTotals(
          cart.items.map((i) => ({
            price: i.variant.product.price,
            quantity: i.quantity,
          })),
          data.delivery,
          discount?.percent || 0,
          currencyRate(data.currency),
          resolveDeliveryOptions(await getDeliverySettings(tx)),
        );
        if (data.expectedTotal !== totals.total)
          throw new HttpError(
            "The order total changed. Review your bag before placing the order.",
            409,
          );
        for (const item of cart.items) {
          if (!item.variant.product.active)
            throw new HttpError(`${item.variant.product.name} is unavailable.`);
          const updated = await tx.inventory.updateMany({
            where: {
              variantId: item.variantId,
              quantity: { gte: item.quantity },
            },
            data: { quantity: { decrement: item.quantity } },
          });
          if (!updated.count)
            throw new HttpError(
              `${item.variant.product.name} is no longer available in that quantity.`,
            );
        }
        if (discount) {
          const used = await tx.discount.updateMany({
            where: {
              id: discount.id,
              uses: { lt: discount.maxUses },
              active: true,
            },
            data: { uses: { increment: 1 } },
          });
          if (!used.count)
            throw new HttpError("This discount code has reached its limit.");
        }
        const created = await tx.order.create({
          data: {
            number: `GPM-${Date.now().toString(36).toUpperCase()}-${secret().slice(0, 4).toUpperCase()}`,
            userId: user?.id,
            email: data.email,
            name: data.address.name,
            phone: data.address.phone,
            address: data.address,
            delivery: data.delivery,
            currency: data.currency,
            ...totals,
            coupon: discount?.code,
            idempotencyKey: key,
            status: data.payment === "card" ? "AWAITING_PAYMENT" : "PLACED",
            items: {
              create: cart.items.map((i) => ({
                variantId: i.variantId,
                name: productText(i.variant.product, locale, "name"),
                image:
                  i.variant.imageUrl || i.variant.product.images[0]?.url || "",
                price: Math.round(
                  i.variant.product.price * currencyRate(data.currency),
                ),
                quantity: i.quantity,
              })),
            },
            payment: {
              create: {
                provider: data.payment === "card" ? "stripe" : "cod",
                amount: totals.total,
              },
            },
          },
          include: { items: true, payment: true },
        });
        const publishedTerms = await tx.storeSetting.findUnique({
          where: { key: "legal-published:terms" },
        });
        await tx.storeSetting.create({
          data: {
            key: `purchase-acceptance:${created.id}`,
            value: {
              orderId: created.id,
              termsVersion:
                (publishedTerms?.value as any)?.id || POLICY_VERSION,
              at: new Date().toISOString(),
              total: totals.total,
              currency: "MDL",
              termsAccepted: true,
            },
          },
        });
        await tx.cartItem.deleteMany({ where: { cartId: id } });
        return created;
      });
      if (data.payment === "card") {
        try {
          const origin = process.env.APP_URL || req.nextUrl.origin;
          const session = await stripeClient().checkout.sessions.create(
            {
              mode: "payment",
              customer_email: order.email,
              client_reference_id: order.id,
              metadata: { orderId: order.id },
              line_items: [
                {
                  price_data: {
                    currency: order.currency.toLowerCase(),
                    unit_amount: order.total,
                    product_data: { name: `GPM order ${order.number}` },
                  },
                  quantity: 1,
                },
              ],
              success_url: `${origin}/order/${order.id}`,
              cancel_url: `${origin}/order/${order.id}`,
              expires_at: Math.floor(order.createdAt.getTime() / 1000) + 1800,
            },
            { idempotencyKey: order.id },
          );
          await db.payment.update({
            where: { orderId: order.id },
            data: { reference: session.id },
          });
          return ok({ order, url: session.url }, 201);
        } catch {
          await releaseOrder(order.id, "CANCELLED", {
            restoreCart: true,
            paymentStatus: "FAILED",
            onlyAwaitingPayment: true,
          });
          await db.payment.update({
            where: { orderId: order.id },
            data: { status: "FAILED" },
          });
          throw new HttpError(
            "The payment service is unavailable. Your order was cancelled and no payment was taken.",
            503,
          );
        }
      }
      try {
        await sendEmail(
          order.email,
          `Your GPM order ${order.number}`,
          `Thank you, ${order.name}. Your order total is ${(order.total / 100).toFixed(2)} ${order.currency}. You selected payment on delivery.`,
        );
      } catch {
        console.error("Order confirmation email delivery failed", order.id);
      }
      return ok({ order }, 201);
    }
    if (path[0] === "orders" && path[1]) {
      const id = await cartId();
      const order = await db.order.findFirst({
        where: {
          id: path[1],
          OR: [
            { idempotencyKey: { startsWith: `${id}:` } },
            ...(user ? [{ userId: user.id }] : []),
          ],
        },
        include: { items: true, payment: true },
      });
      if (!order) throw new HttpError("Order not found", 404);
      if (method === "GET") return ok(order);
      if (method === "DELETE") {
        if (order.payment?.provider === "stripe" && order.payment.reference) {
          const session = await stripeClient().checkout.sessions.retrieve(
            order.payment.reference,
          );
          if (session.status === "complete")
            throw new HttpError(
              "This payment is complete. Please contact support for a refund.",
            );
          if (session.status === "open")
            await stripeClient().checkout.sessions.expire(session.id);
        }
        if (!(await releaseOrder(order.id)))
          throw new HttpError(
            "This order can no longer be cancelled here. Contact support.",
          );
        return ok({ success: true });
      }
    }
    if (route === "payments/webhook" && method === "POST") {
      if (!process.env.STRIPE_WEBHOOK_SECRET)
        throw new HttpError("Webhook unavailable", 503);
      let event: Stripe.Event;
      try {
        event = stripeClient().webhooks.constructEvent(
          await req.text(),
          req.headers.get("stripe-signature") || "",
          process.env.STRIPE_WEBHOOK_SECRET,
        );
      } catch {
        throw new HttpError("Invalid webhook signature", 400);
      }
      if (
        ["refund.updated", "refund.failed", "refund.created"].includes(
          event.type,
        )
      ) {
        const refund = event.data.object as Stripe.Refund;
        const orderId = refund.metadata?.orderId;
        if (!orderId) return ok({ received: true });
        await transaction(async (tx) => {
          const order = await tx.order.findUnique({
            where: { id: orderId },
            include: { payment: true },
          });
          if (
            !order ||
            order.payment?.refundReference !== refund.id ||
            refund.amount !== order.total ||
            refund.currency !== order.currency.toLowerCase()
          )
            throw new HttpError("Refund mismatch", 400);
          if (order.payment.status === "REFUNDED") return;
          if (refund.status === "succeeded") {
            await tx.payment.update({
              where: { orderId },
              data: { status: "REFUNDED" },
            });
            await tx.order.update({
              where: { id: orderId },
              data: { status: "REFUNDED" },
            });
          } else if (refund.status === "failed" || refund.status === "canceled")
            await tx.payment.update({
              where: { orderId },
              data: { status: "REFUND_FAILED" },
            });
        });
        return ok({ received: true });
      }
      const relevant = [
        "checkout.session.completed",
        "checkout.session.async_payment_succeeded",
        "checkout.session.expired",
        "checkout.session.async_payment_failed",
      ];
      if (!relevant.includes(event.type)) return ok({ received: true });
      const session = event.data.object as Stripe.Checkout.Session;
      const orderId = session.metadata?.orderId;
      if (!orderId) return ok({ received: true });
      await transaction(async (tx) => {
        const order = await tx.order.findUnique({
          where: { id: orderId },
          include: { payment: true },
        });
        if (
          !order ||
          order.payment?.provider !== "stripe" ||
          session.id !== order.payment.reference
        )
          throw new HttpError("Payment session mismatch", 400);
        if (
          order.total !== session.amount_total ||
          order.currency.toLowerCase() !== session.currency
        )
          throw new HttpError("Payment amount mismatch", 400);
        const paid =
          [
            "checkout.session.completed",
            "checkout.session.async_payment_succeeded",
          ].includes(event.type) && session.payment_status === "paid";
        if (paid) {
          if (order.payment.status === "PAID") return;
          if (
            order.status !== "AWAITING_PAYMENT" ||
            order.payment.status !== "PENDING"
          )
            throw new HttpError(
              "Payment arrived after this order was closed. Reconciliation required.",
              409,
            );
          await tx.payment.update({
            where: { orderId },
            data: { status: "PAID" },
          });
          await tx.order.update({
            where: { id: orderId },
            data: { status: "PLACED" },
          });
        } else if (
          [
            "checkout.session.expired",
            "checkout.session.async_payment_failed",
          ].includes(event.type)
        ) {
          await releaseOrderInTransaction(tx, orderId, "CANCELLED", {
            onlyAwaitingPayment: true,
            restoreCart: true,
            paymentStatus: "FAILED",
          });
        }
      });
      return ok({ received: true });
    }
    if (route === "legal" && method === "GET")
      return ok(
        (await db.storeSetting.findUnique({ where: { key: "legal" } }))
          ?.value || { approved: false },
      );
    if (path[0] === "admin") {
      requireAdmin();
      if (route === "admin/delivery-settings" && method === "GET") {
        return ok(await getDeliverySettings());
      }
      if (route === "admin/delivery-settings" && method === "PUT") {
        const value = deliverySettingsSchema.parse(await body());
        await db.storeSetting.upsert({
          where: { key: DELIVERY_SETTINGS_KEY },
          create: { key: DELIVERY_SETTINGS_KEY, value },
          update: { value },
        });
        return ok(value);
      }
      if (route === "admin/account-page-media" && method === "PUT") {
        const value = accountPageMediaSchema.parse(await body());
        await db.storeSetting.upsert({
          where: { key: ACCOUNT_PAGE_MEDIA_KEY },
          create: { key: ACCOUNT_PAGE_MEDIA_KEY, value },
          update: { value },
        });
        return ok(value);
      }
      if (route === "admin/about-page" && method === "PUT") {
        const value = aboutPageSchema.parse(await body());
        await db.storeSetting.upsert({
          where: { key: ABOUT_PAGE_KEY },
          create: { key: ABOUT_PAGE_KEY, value },
          update: { value },
        });
        return ok(value);
      }
      if (route === "admin/home-hero" && method === "PUT") {
        const value = homeHeroSchema.parse(await body());
        await db.storeSetting.upsert({
          where: { key: HOME_HERO_KEY },
          create: { key: HOME_HERO_KEY, value },
          update: { value },
        });
        return ok(value);
      }
      if (route === "admin/home-travel" && method === "PUT") {
        const value = homeTravelSchema.parse(await body());
        await db.storeSetting.upsert({
          where: { key: HOME_TRAVEL_KEY },
          create: { key: HOME_TRAVEL_KEY, value },
          update: { value },
        });
        return ok(value);
      }
      if (route === "admin/overview" && method === "GET") {
        const [
          orders,
          customers,
          products,
          messages,
          discounts,
          banners,
          categories,
          inventory,
          homeHero,
          homeTravel,
          aboutPage,
          accountPageMedia,
          boxSettings,
        ] = await Promise.all([
          db.order.findMany({
            include: { items: true, payment: true },
            orderBy: { createdAt: "desc" },
            take: 100,
          }),
          db.user.findMany({
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              createdAt: true,
              _count: { select: { orders: true } },
            },
            take: 100,
          }),
          db.product.findMany({
            include: productInclude,
            orderBy: { createdAt: "desc" },
          }),
          db.contactMessage.findMany({
            orderBy: { createdAt: "desc" },
            take: 100,
          }),
          db.discount.findMany(),
          db.banner.findMany(),
          db.category.findMany(),
          db.inventory.findMany({
            include: {
              variant: { include: { product: { select: { name: true } } } },
            },
          }),
          db.storeSetting.findUnique({ where: { key: HOME_HERO_KEY } }),
          db.storeSetting.findUnique({ where: { key: HOME_TRAVEL_KEY } }),
          db.storeSetting.findUnique({ where: { key: ABOUT_PAGE_KEY } }),
          db.storeSetting.findUnique({
            where: { key: ACCOUNT_PAGE_MEDIA_KEY },
          }),
          db.storeSetting.findMany({
            where: { key: { startsWith: BOX_RECOMMENDATION_PREFIX } },
          }),
        ]);
        const [orderCount, customerCount, revenue, stages] = await Promise.all([
          db.order.count({
            where: { status: { notIn: ["CANCELLED", "REFUNDED"] } },
          }),
          db.user.count({ where: { role: "CUSTOMER" } }),
          db.order.groupBy({
            by: ["currency"],
            where: {
              payment: { status: "PAID" },
              status: { notIn: ["CANCELLED", "REFUNDED"] },
            },
            _sum: { total: true },
          }),
          db.order.groupBy({ by: ["status"], _count: { id: true } }),
        ]);
        return ok({
          orders,
          customers,
          products: (await withVariantPrices(products)).map((product) => ({
            ...product,
            boxRecommendations: readBoxRules(
              boxSettings.find(
                (row) => row.key === boxRecommendationKey(product.id),
              )?.value,
            ),
          })),
          messages,
          discounts,
          banners,
          categories,
          inventory,
          homeHero: homeHero?.value ?? null,
          homeTravel: homeTravel?.value ?? null,
          aboutPage: aboutPage?.value ?? null,
          accountPageMedia: accountPageMedia?.value ?? null,
          metrics: { orderCount, customerCount, revenue, stages },
          compliancePending: (
            await db.storeSetting.findMany({
              where: {
                OR: [
                  { key: { startsWith: "privacy-request:" } },
                  { key: { startsWith: "return-request:" } },
                ],
              },
            })
          ).filter((row) =>
            [
              "RECEIVED",
              "IDENTITY_VERIFICATION_REQUIRED",
              "UNDER_REVIEW",
              "IN_PROGRESS",
            ].includes((row.value as any).status),
          ).length,
        });
      }
      if (route === "admin/product-translation" && method === "POST") {
        const source = productTranslationSchema
          .extend({
            name: z.string().trim().min(2).max(150),
          })
          .parse(await body());
        const apiKey = process.env.OPENAI_API_KEY?.trim();
        if (!apiKey)
          throw new HttpError(
            "Automatic translation is not configured. Enter translations manually.",
            503,
          );
        await limit(`product-translation:${requireUser().id}`, 30, 3600000);
        try {
          return ok(await translateProduct(apiKey, source));
        } catch {
          throw new HttpError(
            "Automatic translation failed. Try again or enter translations manually.",
            503,
          );
        }
      }
      if (
        path[1] === "product-editor" &&
        ((path.length === 2 && method === "POST") ||
          (path.length === 3 && method === "PATCH"))
      ) {
        const {
          photos: submittedPhotos,
          variants,
          translations,
          categoryIds,
          ...product
        } = catalogEditorSchema.parse(await body());
        const text = translations && {
          nameRu: translations.ru.name || null,
          nameRo: translations.ro.name || null,
          nameEn: translations.en.name || null,
          descriptionRu: translations.ru.description || null,
          descriptionRo: translations.ro.description || null,
          descriptionEn: translations.en.description || null,
          materialRu: translations.ru.material?.trim() || null,
          materialRo: translations.ro.material?.trim() || null,
          materialEn: translations.en.material?.trim() || null,
          dimensionsRu: translations.ru.dimensions?.trim() || null,
          dimensionsRo: translations.ro.dimensions?.trim() || null,
          dimensionsEn: translations.en.dimensions?.trim() || null,
        };
        const cover = variants.find(
          (variant) => variant.gallery?.length || variant.imageUrl,
        );
        const coverUrl = cover?.gallery?.[0] ?? cover?.imageUrl;
        const photos =
          submittedPhotos.length || !coverUrl
            ? submittedPhotos
            : [{ url: coverUrl, alt: "" }];
        const id = path[2];
        if (product.active && !photos.length)
          throw new HttpError("Add a product photo before publishing.");
        if (
          new Set(
            variants.map((v) =>
              JSON.stringify([v.color.toLowerCase(), v.size.toLowerCase()]),
            ),
          ).size !== variants.length
        )
          throw new HttpError(
            "Use each colour and size combination only once.",
          );

        const result = await transaction(async (tx) => {
          const previous = id
            ? await tx.product.findUniqueOrThrow({
                where: { id },
                include: {
                  variants: { include: { inventory: true } },
                  categories: { select: { id: true } },
                },
              })
            : null;
          const selectedCategories = await resolveProductCategories(
            tx,
            product.categoryId,
            categoryIds,
            previous,
          );
          const basePrice = product.price;
          const priced = variants.some((v) => v.price !== undefined);
          if (priced) {
            const effective = variants.map((v) => v.price ?? basePrice);
            if (
              product.badge === "sale" &&
              effective.some(
                (price) =>
                  !product.comparePrice || price >= product.comparePrice,
              )
            )
              throw new HttpError(
                "Every size price must be lower than the old price.",
              );
            product.price = Math.min(...effective);
          }
          const prices: Record<string, number> = {};
          const connections = selectedCategories.map((id) => ({ id }));
          const existing = new Map(previous?.variants.map((v) => [v.id, v]));
          const submittedIds = variants.flatMap((v) => (v.id ? [v.id] : []));
          if (
            submittedIds.length !== existing.size ||
            new Set(submittedIds).size !== existing.size ||
            submittedIds.some((variantId) => !existing.has(variantId))
          )
            throw new HttpError(
              "The product changed. Reopen it and try again.",
              409,
            );

          const saved = id
            ? await tx.product.update({
                where: { id },
                data: {
                  ...product,
                  ...text,
                  categoryId: selectedCategories[0],
                  categories: { set: connections },
                },
              })
            : await tx.product.create({
                data: {
                  ...product,
                  ...text,
                  categoryId: selectedCategories[0],
                  categories: { connect: connections },
                },
              });
          await tx.productImage.deleteMany({ where: { productId: saved.id } });
          if (photos.length)
            await tx.productImage.createMany({
              data: photos.map((photo, position) => ({
                productId: saved.id,
                ...photo,
                alt: photo.alt || product.name,
                position,
              })),
            });

          // Free the old combinations before applying renames, including swaps.
          for (const variant of variants) {
            if (!variant.id) continue;
            const before = existing.get(variant.id)!;
            if (before.color !== variant.color || before.size !== variant.size)
              await tx.productVariant.update({
                where: { id: variant.id },
                data: { color: secret() },
              });
          }
          for (const {
            id: variantId,
            stock,
            previousStock,
            price: variantPrice,
            recommendedBoxVariantId: _recommendedBoxVariantId,
            ...fields
          } of variants) {
            if (!variantId) {
              const created = await tx.productVariant.create({
                data: {
                  ...fields,
                  productId: saved.id,
                  sku: `GPM-${secret().slice(0, 12)}`,
                  inventory: { create: { quantity: stock } },
                },
              });
              prices[created.id] = variantPrice ?? basePrice;
              continue;
            }
            prices[variantId] = variantPrice ?? basePrice;
            await tx.productVariant.update({
              where: { id: variantId },
              data: fields,
            });
            if (stock !== previousStock) {
              const current = existing.get(variantId)?.inventory?.quantity ?? 0;
              if (current !== previousStock)
                throw new HttpError(
                  "Stock changed. Reopen the product to see the latest quantity.",
                  409,
                );
              await tx.inventory.upsert({
                where: { variantId },
                create: { variantId, quantity: stock },
                update: { quantity: stock },
              });
            }
          }
          if (priced)
            await tx.storeSetting.upsert({
              where: { key: variantPricesKey(saved.id) },
              create: { key: variantPricesKey(saved.id), value: prices },
              update: { value: prices },
            });
          await saveBoxRecommendations(
            tx,
            saved.id,
            selectedCategories,
            variants,
          );
          return tx.product.findUniqueOrThrow({
            where: { id: saved.id },
            include: productInclude,
          });
        });
        return ok(result, id ? 200 : 201);
      }
      if (route === "admin/products" && method === "POST") {
        const data = productSaveSchema.parse(await body());
        const { image, alt, color, hex, size, stock, categoryIds, ...product } =
          data;
        const result = await transaction(async (tx) => {
          const selected = await resolveProductCategories(
            tx,
            product.categoryId,
            categoryIds,
          );
          return tx.product.create({
            data: {
              ...product,
              categoryId: selected[0],
              categories: { connect: selected.map((id) => ({ id })) },
              images: { create: { url: image, alt: alt || product.name } },
              variants: {
                create: {
                  color,
                  hex,
                  size,
                  imageUrl: image,
                  sku: `GPM-${secret().slice(0, 12)}`,
                  inventory: { create: { quantity: stock } },
                },
              },
            },
          });
        });
        return ok(result, 201);
      }
      if (path[1] === "products" && path[2] && method === "PATCH") {
        const data = productSaveSchema.parse(await body());
        const { image, alt, color, hex, size, stock, categoryIds, ...product } =
          data;
        return ok(
          await db.$transaction(async (tx) => {
            const previous = await tx.product.findUniqueOrThrow({
              where: { id: path[2] },
              include: { categories: { select: { id: true } } },
            });
            const selected = await resolveProductCategories(
              tx,
              product.categoryId,
              categoryIds,
              previous,
            );
            await tx.product.update({
              where: { id: path[2] },
              data: {
                ...product,
                categoryId: selected[0],
                categories: { set: selected.map((id) => ({ id })) },
              },
            });
            const first = await tx.productImage.findFirst({
              where: { productId: path[2] },
              orderBy: { position: "asc" },
            });
            if (first)
              await tx.productImage.update({
                where: { id: first.id },
                data: { url: image, alt: alt || product.name },
              });
            else
              await tx.productImage.create({
                data: {
                  productId: path[2],
                  url: image,
                  alt: alt || product.name,
                },
              });
            const primary = await tx.productVariant.findFirst({
              where: { productId: path[2] },
              orderBy: { sku: "asc" },
            });
            if (primary)
              await tx.productVariant.update({
                where: { id: primary.id },
                data: { color, hex, size, imageUrl: image },
              });
            return tx.product.findUnique({
              where: { id: path[2] },
              include: productInclude,
            });
          }),
        );
      }
      if (path[1] === "products" && path[2] && method === "DELETE") {
        await db.product.update({
          where: { id: path[2] },
          data: { active: false },
        });
        return ok({ success: true });
      }
      if (route === "admin/variants" && method === "POST") {
        const data = z
          .object({
            productId: z.string(),
            color: z.string().min(1),
            hex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
            size: z.string().min(1),
            imageUrl: productSchema.shape.image.nullable().optional(),
            quantity: z.number().int().min(0).max(100000),
          })
          .parse(await body());
        const { quantity, ...variant } = data;
        return ok(
          await db.productVariant.create({
            data: {
              ...variant,
              sku: `GPM-${secret().slice(0, 12)}`,
              inventory: { create: { quantity } },
            },
          }),
          201,
        );
      }
      if (route === "admin/inventory" && method === "PATCH") {
        const data = z
          .object({
            variantId: z.string(),
            quantity: z.number().int().min(0).max(100000),
          })
          .parse(await body());
        return ok(
          await db.inventory.update({
            where: { variantId: data.variantId },
            data: { quantity: data.quantity },
          }),
        );
      }
      if (path[1] === "orders" && path[2] && method === "PATCH") {
        const data = z
          .object({
            status: z.enum([
              "PLACED",
              "PROCESSING",
              "SHIPPED",
              "DELIVERED",
              "CANCELLED",
              "REFUNDED",
            ]),
            tracking: z.string().trim().max(150).optional(),
            offlineRefundConfirmed: z.boolean().optional(),
          })
          .parse(await body());
        const order = await db.order.findUniqueOrThrow({
          where: { id: path[2] },
          include: { payment: true },
        });
        if (data.status === "CANCELLED") {
          if (order.payment?.status === "PAID")
            throw new HttpError("Refund the paid order before cancellation.");
          if (order.payment?.provider === "stripe")
            throw new HttpError(
              "Pending card orders are cancelled by the customer or payment provider.",
            );
          if (
            !(await releaseOrder(order.id, "CANCELLED", {
              allowProcessing: true,
            }))
          )
            throw new HttpError("This order cannot be cancelled.");
          return ok({ success: true });
        }
        if (data.status === "REFUNDED") {
          const payment = order.payment;
          if (!payment || ["REFUNDED", "CANCELLED"].includes(order.status))
            throw new HttpError(
              "This order is already closed or has no payment.",
            );
          if (payment.provider === "cod") {
            if (payment.status !== "PAID" || !data.offlineRefundConfirmed)
              throw new HttpError(
                "Confirm that the cash refund has been settled before recording it.",
              );
            await transaction(async (tx) => {
              await tx.payment.update({
                where: { orderId: order.id },
                data: { status: "REFUNDED" },
              });
              await tx.order.update({
                where: { id: order.id },
                data: { status: "REFUNDED" },
              });
            });
            return ok({ message: "Settled cash refund recorded." });
          }
          if (
            payment.provider !== "stripe" ||
            !payment.reference ||
            !["PAID", "REFUND_PENDING", "REFUND_FAILED"].includes(
              payment.status,
            )
          )
            throw new HttpError("There is no paid payment to refund.");
          const stripe = stripeClient();
          let refund: Stripe.Refund;
          if (payment.refundReference && payment.status === "REFUND_PENDING")
            refund = await stripe.refunds.retrieve(payment.refundReference);
          else {
            const session = await stripe.checkout.sessions.retrieve(
              payment.reference,
            );
            if (typeof session.payment_intent !== "string")
              throw new HttpError("Payment cannot be refunded.");
            refund = await stripe.refunds.create(
              {
                payment_intent: session.payment_intent,
                metadata: { orderId: order.id },
              },
              {
                idempotencyKey: `refund:${order.id}:${payment.refundReference || "initial"}`,
              },
            );
          }
          const succeeded = refund.status === "succeeded",
            failed = refund.status === "failed" || refund.status === "canceled";
          await transaction(async (tx) => {
            await tx.payment.update({
              where: { orderId: order.id },
              data: {
                status: succeeded
                  ? "REFUNDED"
                  : failed
                    ? "REFUND_FAILED"
                    : "REFUND_PENDING",
                refundReference: refund.id,
              },
            });
            if (succeeded)
              await tx.order.update({
                where: { id: order.id },
                data: { status: "REFUNDED" },
              });
          });
          return ok(
            {
              message: succeeded
                ? "Refund completed."
                : failed
                  ? "The provider could not complete this refund. You can retry."
                  : "Refund requested. It is awaiting confirmation from the payment provider.",
            },
            succeeded ? 200 : failed ? 502 : 202,
          );
        }
        const allowed: Record<string, string[]> = {
          PLACED: ["PROCESSING", "SHIPPED", "DELIVERED"],
          PROCESSING: ["SHIPPED", "DELIVERED"],
          SHIPPED: ["DELIVERED"],
        };
        if (!allowed[order.status]?.includes(data.status))
          throw new HttpError("Invalid order status transition.");
        await transaction(async (tx) => {
          const updated = await tx.order.updateMany({
            where: { id: order.id, status: order.status },
            data: {
              status: data.status,
              ...(data.tracking ? { tracking: data.tracking } : {}),
            },
          });
          if (!updated.count)
            throw new HttpError("Order changed. Refresh and retry.", 409);
          if (data.status === "DELIVERED" && order.payment?.provider === "cod")
            await tx.payment.update({
              where: { orderId: order.id },
              data: { status: "PAID" },
            });
        });
        return ok({ success: true });
      }
      if (route === "admin/discounts" && method === "POST") {
        const data = z
          .object({
            code: z.string().regex(/^[A-Z0-9_-]{3,40}$/),
            percent: z.number().int().min(1).max(90),
            minimum: z.number().int().min(0),
            maxUses: z.number().int().min(1),
          })
          .parse(await body());
        return ok(await db.discount.create({ data }), 201);
      }
      if (path[1] === "discounts" && path[2] && method === "PATCH") {
        const data = z.object({ active: z.boolean() }).parse(await body());
        return ok(await db.discount.update({ where: { id: path[2] }, data }));
      }
      if (route === "admin/banners" && method === "POST") {
        const data = z
          .object({
            title: z.string().min(1).max(120),
            text: z.string().max(250),
            href: z
              .string()
              .startsWith("/")
              .refine((s) => !s.startsWith("//")),
            active: z.boolean(),
          })
          .parse(await body());
        return ok(
          await db.banner.upsert({
            where: { id: "home" },
            create: { id: "home", ...data },
            update: data,
          }),
        );
      }
      if (
        (route === "admin/categories" && method === "POST") ||
        (path[1] === "categories" && path.length === 3 && method === "PATCH")
      ) {
        const { slug, ...data } = z
          .object({
            name: z.string().trim().min(2).max(80),
            nameRu: z.string().trim().min(2).max(80).nullable().optional(),
            nameRo: z.string().trim().min(2).max(80).nullable().optional(),
            nameEn: z.string().trim().min(2).max(80).nullable().optional(),
            image: productSchema.shape.image.max(2048),
            slug: z
              .string()
              .regex(/^[a-z0-9-]+$/)
              .max(150)
              .optional(),
          })
          .parse(await body());
        if (method === "PATCH")
          return ok(await db.category.update({ where: { id: path[2] }, data }));

        if (slug)
          return ok(
            await db.category.upsert({
              where: { slug },
              create: { ...data, slug },
              update: data,
            }),
          );
        return ok(
          await db.category.create({
            data: { ...data, slug: `collection-${secret().slice(0, 16)}` },
          }),
          201,
        );
      }
      if (path[1] === "messages" && path[2] && method === "PATCH")
        return ok(
          await db.contactMessage.update({
            where: { id: path[2] },
            data: {
              resolved: z.object({ resolved: z.boolean() }).parse(await body())
                .resolved,
            },
          }),
        );
      if (route === "admin/legal" && method === "PUT") {
        const data = z
          .object({
            approved: z.boolean(),
            privacy: z.string().min(20).max(30000),
            terms: z.string().min(20).max(30000),
            cookies: z.string().min(20).max(30000),
          })
          .parse(await body());
        return ok(
          await db.storeSetting.upsert({
            where: { key: "legal" },
            create: { key: "legal", value: data },
            update: { value: data },
          }),
        );
      }
      if (route === "admin/upload" && method === "POST") {
        let file: FormDataEntryValue | null;
        try {
          file = (await req.formData()).get("file");
        } catch {
          throw new HttpError("Choose a valid image file.", 400);
        }
        if (!(file instanceof File))
          throw new HttpError("Choose an image file.", 400);
        try {
          return ok(await uploadImage(file));
        } catch (error) {
          const message = (error as Error).message;
          throw new HttpError(
            message,
            /valid|between|Choose/.test(message) ? 400 : 503,
          );
        }
      }
    }
    throw new HttpError("Not found", 404);
  } catch (error) {
    if (error instanceof z.ZodError)
      return ok(
        { error: error.issues[0]?.message || "Please check your details." },
        400,
      );
    if (
      error instanceof CouponError ||
      error instanceof CategorySelectionError ||
      error instanceof BoxRecommendationError
    )
      return ok({ error: error.message }, 400);
    if (error instanceof HttpError || error instanceof ComplianceError)
      return ok({ error: error.message }, error.status);
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002")
        return ok(
          {
            error: "This record already exists. Please refresh and try again.",
          },
          409,
        );
      if (["P2003", "P2004"].includes(error.code))
        return ok(
          {
            error:
              "The record violates a store constraint or refers to a missing related record.",
          },
          400,
        );
      if (error.code === "P2025")
        return ok({ error: "The record could not be found." }, 404);
      if (error.code === "P2034")
        return ok(
          { error: "Another update is in progress. Please retry." },
          409,
        );
    }
    if (error instanceof Error && error.message.startsWith("Too many"))
      return ok({ error: error.message }, 429);
    if (error instanceof Error && /code is unavailable/.test(error.message))
      return ok({ error: error.message }, 400);
    console.error("Store request failed", error);
    return ok({ error: "Something went wrong. Please try again." }, 500);
  }
}
export {
  handler as GET,
  handler as POST,
  handler as PATCH,
  handler as DELETE,
  handler as PUT,
};
