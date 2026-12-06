import { withVariantPrices } from "@/lib/variant-prices-server";
import { getRecommendedBoxes } from "@/lib/box-recommendations-server";
import {
  ACCOUNT_PAGE_MEDIA_KEY,
  accountPageMediaSchema,
  defaultAccountPageMedia,
} from "@/lib/account-page-media";
import {
  ABOUT_PAGE_KEY,
  aboutPageSchema,
  defaultAboutPage,
} from "@/lib/about-page";
import {
  HOME_TRAVEL_KEY,
  homeTravelSchema,
  defaultHomeTravel,
} from "@/lib/home-travel";
import {
  HOME_HERO_KEY,
  defaultHomeHero,
  homeHeroSchema,
} from "@/lib/home-hero";
import { productText } from "@/lib/product-text";
import type { Metadata } from "next";
import Link from "next/link";
import { cache, Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { productInclude } from "@/lib/commerce";
import { Home, Shop, ProductDetail, Loading } from "@/components/catalog";
import {
  CartPage,
  Checkout,
  Account,
  Wishlist,
  OrderPage,
} from "@/components/customer";
import { About, Contact, InfoPage } from "@/components/information";
import {
  ComplianceLegal,
  PrivacyAccount,
  NewsletterManage,
} from "@/components/compliance";
import { Admin } from "@/components/admin";
import { currentUser } from "@/lib/auth";
import type { Product, Category } from "@/lib/types";
import { getLocale } from "@/lib/locale-server";
import { translate } from "@/lib/localization";
import { seoCopy, brandStructuredData, brandPreviewImage } from "@/lib/seo";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug?: string[] }> };
const serialise = <T,>(data: unknown): T => JSON.parse(JSON.stringify(data));
const getActiveProduct = cache(async (slug: string) => {
  const product = await db.product.findFirst({
    where: { slug, active: true },
    include: productInclude,
  });
  return product ? (await withVariantPrices([product]))[0] : null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await getLocale();
  const copy = seoCopy[locale];
  const { slug = [] } = await params;
  const route = slug.join("/");
  const canonicalRoute =
    {
      privacy: "privacy-policy",
      terms: "terms-and-conditions",
      cookies: "cookie-policy",
    }[route] || route;
  const canonical = `${process.env.APP_URL || "http://localhost:3000"}/${canonicalRoute}`;
  if (slug[0] === "product" && slug.length === 2) {
    const p = await getActiveProduct(slug[1]);
    return p
      ? {
          title: productText(p, locale, "name"),
          description:
            productText(p, locale, "description") ||
            `${productText(p, locale, "name")}. ${copy.catalogDescription}`,
          alternates: { canonical },
          openGraph: {
            title: productText(p, locale, "name"),
            description:
              productText(p, locale, "description") || copy.catalogDescription,
            siteName: "GPM bags",
            url: canonical,
            images: p.images[0]?.url ? [p.images[0].url] : [brandPreviewImage],
          },
        }
      : { title: translate(locale, "Piece not found") };
  }
  const searchPages: Record<string, { title: string; description: string }> = {
    "": { title: copy.homeTitle, description: copy.description },
    shop: { title: copy.catalogTitle, description: copy.catalogDescription },
    about: { title: copy.aboutTitle, description: copy.aboutDescription },
    contact: { title: copy.contactTitle, description: copy.contactDescription },
    shipping: {
      title: copy.shippingTitle,
      description: copy.shippingDescription,
    },
  };
  const searchPage = searchPages[route];
  if (searchPage) {
    return {
      title: { absolute: searchPage.title },
      description: searchPage.description,
      alternates: { canonical },
      openGraph: {
        ...searchPage,
        url: canonical,
        siteName: "GPM bags",
        type: "website",
        locale: locale === "ru" ? "ru_RU" : locale === "ro" ? "ro_MD" : "en_US",
        images: [brandPreviewImage],
      },
    };
  }
  const titles: Record<string, string> = {
    shop: "The collection",
    about: "Our story",
    contact: "Contact us",
    cart: "Your shopping bag",
    checkout: "Secure checkout",
    account: "Your account",
    login: "Sign in",
    register: "Create an account",
    wishlist: "Your favourites",
    admin: "GPM Studio",
    shipping: "Shipping & delivery",
    faq: "Frequently asked questions",
    privacy: "Privacy policy",
    terms: "Terms & conditions",
    cookies: "Cookie policy",
    "privacy-policy": "Privacy policy",
    "terms-and-conditions": "Terms & conditions",
    "returns-and-refunds": "Returns & statutory rights",
    "cookie-policy": "Cookie policy",
    "account/privacy": "Privacy & Data",
    "newsletter/manage": "Email preferences",
  };
  return {
    title: translate(locale, titles[route] || "Everyday. Everywhere."),
    alternates: { canonical },
    ...([
      "admin",
      "checkout",
      "account",
      "cart",
      "wishlist",
      "login",
      "register",
      "forgot-password",
      "reset-password",
    ].includes(route) ||
    slug[0] === "order" ||
    route.startsWith("account/") ||
    route === "newsletter/manage"
      ? { robots: { index: false, follow: false } }
      : {}),
  };
}
export default async function Page({ params }: Props) {
  const locale = await getLocale();
  const tr = <T,>(value: T) => translate(locale, value);
  const { slug = [] } = await params;
  const route = slug.join("/");
  const legalRoutes: Record<string, string> = {
    privacy: "privacy",
    "privacy-policy": "privacy",
    terms: "terms",
    "terms-and-conditions": "terms",
    cookies: "cookies",
    "cookie-policy": "cookies",
    "returns-and-refunds": "returns",
  };
  if (legalRoutes[route]) return <ComplianceLegal type={legalRoutes[route]} />;
  if (route === "newsletter/manage") return <NewsletterManage />;
  if (route === "account/privacy") {
    if (!(await currentUser())) redirect("/login?next=/account/privacy");
    return <PrivacyAccount />;
  }
  if (!route) {
    const [categories, settings, banner] = await Promise.all([
      db.category.findMany(),
      db.storeSetting.findMany({
        where: { key: { in: [HOME_HERO_KEY, HOME_TRAVEL_KEY] } },
      }),
      db.banner.findFirst({ where: { id: "home" } }),
    ]);
    const savedHero = homeHeroSchema.safeParse(
      settings.find(({ key }) => key === HOME_HERO_KEY)?.value,
    ).data;
    const heroSlug = savedHero ? savedHero.productSlug : "the-milano-tote";
    const heroProduct = await (heroSlug
      ? db.product.findFirst({
          where: { active: true, slug: heroSlug },
          select: {
            slug: true,
            name: true,
            nameEn: true,
            nameRo: true,
            nameRu: true,
          },
        })
      : null);
    const homeHero = savedHero
      ? { ...savedHero, productSlug: heroProduct?.slug ?? null }
      : defaultHomeHero(heroProduct ?? undefined);
    return (
      <>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(
              brandStructuredData(
                process.env.APP_URL || "http://localhost:3000",
                locale,
              ),
            ).replace(/</g, "\\u003c"),
          }}
        />
        <Home
          categories={serialise<Category[]>(categories)}
          homeHero={homeHero}
          homeTravel={
            homeTravelSchema.safeParse(
              settings.find(({ key }) => key === HOME_TRAVEL_KEY)?.value,
            ).data ?? defaultHomeTravel(banner)
          }
        />
      </>
    );
  }
  if (route === "shop")
    return (
      <Suspense fallback={<Loading />}>
        <Shop />
      </Suspense>
    );
  if (slug[0] === "product" && slug.length === 2) {
    const product = await getActiveProduct(slug[1]);
    if (!product) notFound();
    const related = await db.product.findMany({
      where: { active: true, id: { not: product.id } },
      include: productInclude,
      take: 4,
    });
    const structured = {
      "@context": "https://schema.org",
      "@type": "Product",
      name: productText(product, locale, "name"),
      description: productText(product, locale, "description"),
      image: product.images.map((i) => i.url),
      brand: { "@type": "Brand", name: "GPM" },
      offers: {
        "@type": "Offer",
        url: `${process.env.APP_URL || "http://localhost:3000"}/product/${product.slug}`,
        price: (product.price / 100).toFixed(2),
        priceCurrency: "MDL",
        availability: product.variants.some(
          (v) => (v.inventory?.quantity || 0) > 0,
        )
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
      },
    };
    return (
      <>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(structured).replace(/</g, "\\u003c"),
          }}
        />
        <ProductDetail
          key={product.id}
          product={serialise<Product>(product)}
          related={serialise<Product[]>(await withVariantPrices(related))}
          recommendedBoxes={serialise(await getRecommendedBoxes(product))}
        />
      </>
    );
  }
  if (route === "about") {
    const setting = await db.storeSetting.findUnique({
      where: { key: ABOUT_PAGE_KEY },
    });
    return (
      <About
        content={
          aboutPageSchema.safeParse(setting?.value).data ?? defaultAboutPage()
        }
      />
    );
  }
  if (route === "contact") return <Contact />;
  if (route === "cart") return <CartPage />;
  if (route === "checkout") return <Checkout />;
  if (
    [
      "account",
      "account/orders",
      "account/profile",
      "account/addresses",
      "wishlist",
    ].includes(route)
  ) {
    const u = await currentUser();
    if (!u) redirect(`/login?next=${encodeURIComponent("/" + route)}`);
    if (route === "wishlist") return <Wishlist />;
    return (
      <Suspense fallback={<Loading />}>
        <Account initialTab={slug[1] || "orders"} />
      </Suspense>
    );
  }
  if (
    ["login", "register", "forgot-password", "reset-password"].includes(route)
  ) {
    if (route === "reset-password" && !(await currentUser()))
      redirect("/login?error=recovery");
    const media = await db.storeSetting.findUnique({
      where: { key: ACCOUNT_PAGE_MEDIA_KEY },
    });
    return (
      <Suspense fallback={<Loading />}>
        <Account
          pageMedia={
            accountPageMediaSchema.safeParse(media?.value).data ??
            defaultAccountPageMedia()
          }
          initialMode={
            route === "register"
              ? "register"
              : route === "forgot-password"
                ? "forgot"
                : route === "reset-password"
                  ? "reset"
                  : "login"
          }
        />
      </Suspense>
    );
  }
  if (route === "admin") {
    const user = await currentUser();
    if (!user) redirect("/login?next=/admin");
    if (user.role !== "ADMIN")
      return (
        <div className="empty-state">
          <h1>{tr("This is a private studio.")}</h1>
          <p>{tr("Your account does not have administrator access.")}</p>
          <Link className="btn btn-outline" href="/account">
            {tr("Your account")}
          </Link>
        </div>
      );
    return <Admin />;
  }
  if (slug[0] === "order" && slug.length === 2)
    return <OrderPage id={slug[1]} />;
  if (["shipping", "faq"].includes(route)) return <InfoPage type={route} />;

  notFound();
}
