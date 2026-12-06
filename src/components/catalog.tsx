"use client";

import {
  recommendationColor,
  hasCategory,
  type RecommendedBox,
} from "@/lib/box-recommendations";
import {
  SUITCASE_SIZES,
  suitcaseSizeValues,
  suitcaseSizeRank,
} from "@/lib/suitcase-sizes";
import { priceForVariant, hasPriceRange } from "@/lib/variant-prices";
import { type HomeTravel } from "@/lib/home-travel";
import { DeliveryOptions } from "./delivery";
import { standardDeliveryMessage } from "@/lib/delivery-settings";
import type { HomeHero } from "@/lib/home-hero";
import { seoCopy, homeHeading } from "@/lib/seo";
import { productCategories } from "@/lib/product-categories";
import { productText } from "@/lib/product-text";
import { useTranslate, LocalizedForm } from "@/components/localization";

import Image from "next/image";
import { ProductBadge } from "./product-badge";
import Link from "next/link";
import { PrivacyNotice } from "./compliance";
import { SocialLinks } from "./social-links";
import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import {
  Heart,
  Phone,
  ArrowRight,
  ArrowUpRight,
  Plus,
  Search,
  Check,
  SlidersHorizontal,
  X,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Minus,
  Star,
  Truck,
  Package,
  ShieldCheck,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useStore, api, useRemote } from "./store-provider";
import type { Product, Category } from "@/lib/types";
import { Button } from "./ui/button";
import { MobileCategoryNavigation, Panel, ServiceStrip } from "./shell";
import {
  collectionLabel,
  isStoreCategory,
  storeNavigation,
} from "@/lib/navigation";
import { money } from "@/lib/utils";
export function Reveal({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const tr = useTranslate();
  const reduced = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.08 }}
      transition={{ duration: 0.55, ease: [0.2, 0.65, 0.3, 1] }}
    >
      {tr(children)}
    </motion.div>
  );
}
function swatchBackground({ hex, secondHex }: Product["variants"][number]) {
  return secondHex
    ? `linear-gradient(to right, ${hex} 50%, ${secondHex} 50%)`
    : hex;
}

export function ProductCard({
  product: p,
  eager = false,
}: {
  product: Product;
  eager?: boolean;
}) {
  const tr = useTranslate();
  const s = useStore();
  const suitcaseSizes = hasCategory(p, "suitcases")
    ? [
        ...new Set(
          p.variants
            .map((v) => {
              const size = v.size.trim();
              const standard = suitcaseSizeValues(size)[0];
              return SUITCASE_SIZES.includes(
                standard as (typeof SUITCASE_SIZES)[number],
              )
                ? standard
                : productText(v, tr.locale, "size").trim();
            })
            .filter(Boolean),
        ),
      ].sort((a, b) => {
        const order = (size: string) => {
          const index = SUITCASE_SIZES.indexOf(
            size as (typeof SUITCASE_SIZES)[number],
          );
          return index < 0 ? SUITCASE_SIZES.length : index;
        };
        return order(a) - order(b);
      })
    : [];
  const cardColors = [
    ...new Set(p.variants.map((v) => v.color.trim().toLowerCase())),
  ].map((color) => {
    const choices = p.variants.filter(
      (v) => v.color.trim().toLowerCase() === color,
    );
    return choices.find((v) => v.inventory?.quantity) || choices[0];
  });
  const [busy, setBusy] = useState(false),
    [saved, setSaved] = useState(false);
  const expandedPhoto = ["107-20a455f2", "107-0fd7063d"].includes(p.slug);
  const containedPhoto = [
    "211-fd8b0ded",
    "107-4e232551",
    "107-20a455f2",
  ].includes(p.slug);
  const variant =
    p.variants.find(
      (v) => v.sku.endsWith("-01") && (v.inventory?.quantity || 0) > 0,
    ) || p.variants.find((v) => (v.inventory?.quantity || 0) > 0);
  async function save() {
    if (!s.user) {
      s.toast(tr("Sign in to keep your favourite pieces."));
      return;
    }
    try {
      const r = await api("wishlist", { productId: p.id });
      setSaved(r.saved);
      s.toast(
        r.saved
          ? tr("Saved to your wishlist.")
          : tr("Removed from your wishlist."),
      );
    } catch (e) {
      s.toast((e as Error).message);
    }
  }
  return (
    <article className="product-card">
      <div
        className={`product-photo${expandedPhoto ? " product-photo-expanded" : ""}${containedPhoto ? " product-photo-contained" : ""}`}
        data-portrait={p.slug === "107-20a455f2" || undefined}
      >
        <Link prefetch={false} href={`/product/${p.slug}`}>
          <Image
            src={p.images[0]?.url || "/images/handbag-gpm.jpg"}
            alt={
              p.images[0]?.alt
                ? productText(p.images[0], tr.locale, "alt")
                : productText(p, tr.locale, "name")
            }
            fill
            style={
              containedPhoto
                ? {
                    transform:
                      p.slug === "107-20a455f2"
                        ? "scale(1.6)"
                        : p.slug === "211-fd8b0ded"
                          ? "translateY(-4%) scale(1.4)"
                          : undefined,
                  }
                : undefined
            }
            loading={eager ? "eager" : "lazy"}
            fetchPriority={eager ? "high" : "auto"}
            sizes="(max-width:600px) 48vw, (max-width:1000px) 32vw, 24vw"
          />
        </Link>
        <ProductBadge badge={p.badge} />
        <button
          className={`product-heart ${saved ? "saved" : ""}`}
          aria-label={tr(
            `Save ${productText(p, tr.locale, "name")} to wishlist`,
          )}
          aria-pressed={saved}
          onClick={save}
        >
          <Heart
            size={18}
            strokeWidth={1.3}
            fill={saved ? "currentColor" : "none"}
          />
        </button>
      </div>
      <div className="product-meta">
        <span>
          {productCategories(p)
            .map((category) => productText(category, tr.locale, "name"))
            .join(" · ")}
        </span>
        <div className="product-card-summary">
          <Link prefetch={false} href={`/product/${p.slug}`}>
            {productText(p, tr.locale, "name")}
          </Link>
          <div className="product-card-prices">
            {p.comparePrice != null && p.comparePrice > p.price && (
              <del>{tr(s.price(p.comparePrice))}</del>
            )}
            <strong>
              {hasPriceRange(p) && `${tr("From")} `}
              {tr(s.price(p.price))}
            </strong>
          </div>
        </div>
        {suitcaseSizes.length > 0 && (
          <p className="product-card-sizes">
            {tr(suitcaseSizes.length === 1 ? "Size" : "Sizes")}:{" "}
            {suitcaseSizes.map((size) => tr(size)).join(" · ")}
          </p>
        )}
        <div className="product-bottom">
          <div className="swatches">
            {tr(
              cardColors.map((v) => (
                <span
                  key={v.id}
                  title={tr(
                    `${productText(v, tr.locale, "color")}${v.inventory?.quantity ? "" : " (unavailable)"}`,
                  )}
                  style={{
                    background: swatchBackground(v),
                    opacity: v.inventory?.quantity ? 1 : 0.25,
                  }}
                />
              )),
            )}
            <small>{tr.count(cardColors.length, "colours")}</small>
          </div>
          {tr(
            p.reviews.length > 0 && (
              <span className="rating">
                <Star size={12} fill="currentColor" />
                {tr(
                  (
                    p.reviews.reduce((a, r) => a + r.rating, 0) /
                    p.reviews.length
                  ).toFixed(1),
                )}
              </span>
            ),
          )}
        </div>
        {hasCategory(p, "suitcases") && suitcaseSizes.length > 1 ? (
          <Link
            prefetch={false}
            className="quick-add"
            href={`/product/${p.slug}`}
          >
            {tr("Choose size")} <ArrowRight size={16} />
          </Link>
        ) : (
          <button
            className="quick-add"
            aria-busy={busy}
            disabled={busy || !variant}
            onClick={async () => {
              if (!variant) return;
              setBusy(true);
              try {
                await s.add(variant.id);
              } catch {
              } finally {
                setBusy(false);
              }
            }}
          >
            <span>
              {tr(
                busy ? "Adding…" : !variant ? "Currently unavailable" : s.t.add,
              )}
            </span>
            <Plus size={16} />
          </button>
        )}
      </div>
    </article>
  );
}
export function Home({
  categories,
  homeHero: hero,
  homeTravel,
}: {
  categories: Category[];
  homeHero: HomeHero;
  homeTravel: HomeTravel;
}) {
  const tr = useTranslate();
  const s = useStore();
  const travelText = homeTravel.text[tr.locale];
  const heroText = hero.text[tr.locale];
  const heroHref = hero.productSlug ? `/product/${hero.productSlug}` : "/shop";
  const categoryOrder = [
    "suitcases",
    "backpacks",
    "hand-luggage",
    "sports-bags",
    "travel-bags",
  ];
  const cats = categories.filter(isStoreCategory);
  const categoryRank = (slug: string) => {
    const index = categoryOrder.indexOf(slug);
    return index < 0 ? categoryOrder.length : index;
  };
  cats.sort((a, b) => categoryRank(a.slug) - categoryRank(b.slug));
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65 }}
          >
            <span className="eyebrow">
              <span className="short-line" />
              {tr("GPM · THE EVERYDAY COLLECTION")}{" "}
            </span>
            <SocialLinks />
            <a
              className="hero-phone"
              href="tel:+37376691179"
              aria-label={`${tr("Call GPM")}: 076691179`}
            >
              <Phone size={18} aria-hidden="true" />
              <span>076691179</span>
            </a>
            <h1>
              {homeHeading(heroText.heading)}
              {heroText.accent && (
                <>
                  <br />
                  <em>{heroText.accent}</em>
                </>
              )}
            </h1>
            {heroText.description && <p>{heroText.description}</p>}
            <Button asChild>
              <Link prefetch={false} href="/shop">
                {tr(s.t.collection)}
                <ArrowRight size={17} />
              </Link>
            </Button>
            <Link prefetch={false} className="hero-story" href="/about">
              {heroText.aboutLabel}
              <ArrowUpRight size={14} />
            </Link>
          </motion.div>
          <div className="hero-caption">
            <span>{tr("CONSIDERED DESIGN")}</span>
            <i />
            <span>{tr("ENDLESS JOURNEYS")}</span>
          </div>
        </div>
        <div className="hero-visual">
          <Image
            src={hero.image}
            alt={heroText.photoAlt}
            fill
            priority
            fetchPriority="high"
            sizes="(max-width:760px) 100vw, 60vw"
          />
          <Link prefetch={false} className="hero-product" href={heroHref}>
            <span>
              {heroText.photoTitle}
              {heroText.photoSubtitle && (
                <small>{heroText.photoSubtitle}</small>
              )}
            </span>
            <ArrowUpRight size={22} />
          </Link>
          <span className="hero-number">{tr("01 — THE EVERYDAY EDIT")}</span>
        </div>
      </section>
      <MobileCategoryNavigation categories={categories} />
      <div className="intro-line wrap">
        <span>{tr("Beautifully made. Effortlessly yours.")}</span>
        <p>{tr("From the daily commute to the long way home.")}</p>
      </div>
      <section className="section wrap categories-section">
        <Reveal>
          <div className="section-heading">
            <div>
              <span className="eyebrow">{tr("A PLACE FOR EVERYTHING")}</span>
              <h2>{seoCopy[tr.locale].catalogHeading}</h2>
            </div>
            <Link prefetch={false} className="text-link" href="/shop">
              {tr("Explore all")} <ArrowRight size={17} />
            </Link>
          </div>
        </Reveal>
        <div className="category-grid">
          {tr(
            cats.map((c, i) => (
              <Reveal key={c.id}>
                <Link
                  prefetch={false}
                  className="category-card"
                  href={`/shop?category=${c.slug}`}
                >
                  <div className="category-photo">
                    <Image
                      src={c.image}
                      alt={productText(c, tr.locale, "name")}
                      fill
                      sizes="(max-width:600px) 45vw, 20vw"
                    />
                  </div>
                  <span>
                    <small>0{tr(i + 1)}</small>
                    {productText(c, tr.locale, "name")}
                    <ArrowUpRight size={15} />
                  </span>
                </Link>
              </Reveal>
            )),
          )}
        </div>
      </section>
      {homeTravel.active && (
        <Reveal className="editorial-section">
          <div className="editorial-image">
            <Image
              src={homeTravel.image}
              alt={travelText.photoAlt}
              fill
              sizes="(max-width:760px) 100vw, 50vw"
            />
          </div>
          <div className="editorial-copy">
            {travelText.eyebrow && (
              <span className="eyebrow">{travelText.eyebrow}</span>
            )}
            <h2>{travelText.title}</h2>
            {travelText.description && <p>{travelText.description}</p>}
            <Link prefetch={false} href={homeTravel.href} className="text-link">
              {travelText.button} <ArrowRight size={18} />
            </Link>
            <span className="editorial-index">{tr("GPM JOURNAL / 001")}</span>
          </div>
        </Reveal>
      )}
      <ServiceStrip />
      <section className="section wrap story-section">
        <span className="eyebrow">{tr("WE CHOOSE EVERY DETAIL")}</span>
        <h2>
          {tr("For what you carry.")} <br />
          <em>{tr("For where you’re going.")}</em>
        </h2>
        <p>
          {tr(
            "We believe the things you take with you should earn their place.",
          )}{" "}
          <br className="desktop-only" />{" "}
          {tr(
            "Through thoughtful design, everyday usefulness, and a character all their own.",
          )}{" "}
        </p>
        <Link prefetch={false} href="/about" className="text-link">
          {tr("A closer look at GPM")} <ArrowRight size={17} />
        </Link>
      </section>
    </>
  );
}
export function Loading() {
  const tr = useTranslate();
  return (
    <div className="loading-state" role="status">
      <span className="loader" />
      {tr("Finding your next favourite…")}{" "}
    </div>
  );
}
export function ErrorState({
  message,
  retry,
}: {
  message: string;
  retry?: () => void;
}) {
  const tr = useTranslate();
  return (
    <div className="empty-state">
      <h2>{tr("A small detour.")}</h2>
      <p role="alert">{tr(message)}</p>
      {tr(retry && <Button onClick={retry}>{tr("Try again")}</Button>)}
      <Link prefetch={false} className="text-link" href="/shop">
        {tr("Return to the collection")}{" "}
      </Link>
    </div>
  );
}
export function Shop() {
  const tr = useTranslate();
  const params = new URLSearchParams(useSearchParams().toString());
  for (const key of ["color", "material", "brand"]) params.delete(key);
  if (
    params.get("category") === "suitcases" &&
    params.get("size") === "Cabin"
  ) {
    params.set("category", "hand-luggage");
    params.delete("size");
  }
  if (
    params.get("category") !== "suitcases" ||
    !["Cabin", ...SUITCASE_SIZES].includes(params.get("size") || "")
  )
    params.delete("size");
  const s = useStore();
  const [filters, setFilters] = useState(false);
  const page = params.get("page") || "1";
  const previousPage = useRef(page);
  useEffect(() => {
    if (previousPage.current === page) return;
    previousPage.current = page;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [page]);
  const query = params.toString();
  const { data, error, loading, reload } = useRemote<{
    products: Product[];
    total: number;
    categories: Category[];
    page: number;
    pages: number;
  }>(`products?${query}`, true);
  const setFiltersUrl = (next = new URLSearchParams()) => {
    const search = next.toString();
    window.history.pushState(null, "", search ? `/shop?${search}` : "/shop");
  };
  const update = (key: string, value: string) => {
    const p = new URLSearchParams(params.toString());
    if (value) p.set(key, value);
    else p.delete(key);
    if (key !== "page") p.delete("page");
    if (key === "category") p.delete("size");
    setFiltersUrl(p);
  };
  const category = data?.categories.find(
    (c) => c.slug === params.get("category"),
  );
  const showSuitcaseSizes =
    params.get("category") === "suitcases" && params.get("size") !== "Cabin";
  const mdlRate = 1;
  const collectionParams = (href: string) =>
    new URLSearchParams(href.split("?")[1] || "");
  const isCollectionActive = (href: string) => {
    const target = collectionParams(href);
    return (
      params.get("category") === target.get("category") &&
      (SUITCASE_SIZES.some((size) => size === params.get("size"))
        ? null
        : params.get("size")) === target.get("size")
    );
  };
  const categories = data?.categories ?? [];
  const customCollections = categories
    .filter(isStoreCategory)
    .flatMap((item) => {
      const href = `/shop?category=${item.slug}`;
      return storeNavigation.some(([, destination]) => destination === href)
        ? []
        : [[item.name, href] as const];
    });
  const collections = [...storeNavigation, ...customCollections];
  const selectedCollection = collections.find(([, href]) =>
    isCollectionActive(href),
  );
  const chooseCollection = (href: string) => {
    const next = new URLSearchParams(params.toString());
    for (const key of ["category", "size", "page"]) next.delete(key);
    collectionParams(href).forEach((value, key) => next.set(key, value));
    setFiltersUrl(next);
  };
  const filterControls = (
    <div className="filter-controls">
      <div className="filter-heading">
        {tr("Refine your collection")}{" "}
        <button className="text-link" onClick={() => setFiltersUrl()}>
          {tr("Reset")}{" "}
        </button>
      </div>
      <Filter label={tr("Collection")}>
        <div className="filter-links">
          {collections.map(([label, href]) => (
            <button
              key={href}
              className={isCollectionActive(href) ? "active" : ""}
              onClick={() => chooseCollection(href)}
            >
              {collectionLabel(label, href, categories, tr.locale)}
            </button>
          ))}
        </div>
      </Filter>
      {showSuitcaseSizes && (
        <Filter label={tr("Sizes")}>
          <div className="filter-links">
            {SUITCASE_SIZES.map((size) => (
              <button
                key={size}
                type="button"
                className={params.get("size") === size ? "active" : ""}
                aria-pressed={params.get("size") === size}
                onClick={() =>
                  update("size", params.get("size") === size ? "" : size)
                }
              >
                {size}
              </button>
            ))}
          </div>
        </Filter>
      )}
      <Filter label={tr("Price")}>
        <label className="field">
          <span>
            {tr("Maximum price (")}
            {"MDL"})
          </span>
          <input
            type="number"
            min="0"
            step="1"
            placeholder={tr("Any price")}
            value={
              params.get("max")
                ? Math.round((Number(params.get("max")) / 100) * mdlRate)
                : ""
            }
            onChange={(e) =>
              update(
                "max",
                e.target.value
                  ? String(Math.floor((Number(e.target.value) * 100) / mdlRate))
                  : "",
              )
            }
          />
        </label>
      </Filter>
      <label className="check-label">
        <input
          type="checkbox"
          checked={!!params.get("stock")}
          onChange={(e) => update("stock", e.target.checked ? "1" : "")}
        />
        {tr("In stock only")}{" "}
      </label>
    </div>
  );
  return (
    <div
      className={`wrap shop-page${params.has("category") ? " shop-page--category" : ""}`}
    >
      <div className="breadcrumb">
        <Link prefetch={false} href="/">
          {tr("Home")}
        </Link>
        <span>/</span>
        {tr("Collection")}{" "}
      </div>
      <div className="shop-heading">
        <div>
          <span className="eyebrow">{tr("THE GPM COLLECTION")}</span>
          <h1>
            {params.get("q")
              ? tr(`Results for “${params.get("q")}”`)
              : params.get("category") === "suitcases" &&
                  params.get("size") === "Cabin"
                ? tr("Hand luggage")
                : category
                  ? productText(category, tr.locale, "name")
                  : seoCopy[tr.locale].catalogHeading}
          </h1>
        </div>
        <p>
          {error
            ? null
            : loading
              ? tr("Finding your pieces…")
              : tr("A world of possibilities.")}
        </p>
      </div>
      <div className="shop-toolbar">
        <button className="filter-toggle" onClick={() => setFilters(true)}>
          <SlidersHorizontal size={16} />
          {tr("Filters")}
          {tr(query && <span className="filter-dot" />)}
        </button>
        <div className="active-filters">
          {tr(
            [
              "category",
              "q",
              "max",
              "stock",
              ...(showSuitcaseSizes ? ["size"] : []),
            ]
              .filter((k) => params.has(k))
              .map((k) => (
                <button key={k} onClick={() => update(k, "")}>
                  {k === "category"
                    ? selectedCollection
                      ? collectionLabel(
                          ...selectedCollection,
                          categories,
                          tr.locale,
                        )
                      : params.get(k)
                    : tr(
                        k === "stock"
                          ? "In stock"
                          : k === "max"
                            ? `Under ${money(Math.round((Number(params.get(k)) / 100) * mdlRate) * 100, "MDL", tr.locale)}`
                            : params.get(k),
                      )}
                  <X size={12} />
                </button>
              )),
          )}
        </div>
        <select
          aria-label={tr("Sort products")}
          value={params.get("sort") || "recommended"}
          onChange={(e) => update("sort", e.target.value)}
        >
          <option value="recommended">{tr("Recommended")}</option>
          <option value="newest">{tr("Newest first")}</option>
          <option value="price-low">{tr("Price: low to high")}</option>
          <option value="price-high">{tr("Price: high to low")}</option>
          <option value="popular">{tr("Most reviewed")}</option>
        </select>
      </div>
      <div className="shop-layout">
        <aside className="desktop-filters">{tr(filterControls)}</aside>
        <div>
          {tr(
            loading ? (
              <div className="product-grid shop-products">
                {tr(
                  [1, 2, 3, 4, 5, 6].map((n) => (
                    <div className="skeleton" key={n} />
                  )),
                )}
              </div>
            ) : error ? (
              <ErrorState message={error} retry={reload} />
            ) : data?.products.length ? (
              <>
                <div className="product-grid shop-products">
                  {tr(
                    data.products.map((p, index) => (
                      <ProductCard key={p.id} product={p} eager={index < 2} />
                    )),
                  )}
                </div>
                {tr(
                  data.pages > 1 && (
                    <div className="pagination">
                      <Button
                        variant="outline"
                        disabled={data.page <= 1}
                        onClick={() => update("page", String(data.page - 1))}
                      >
                        {tr("Previous")}{" "}
                      </Button>
                      <span>
                        {tr(data.page)} / {tr(data.pages)}
                      </span>
                      <Button
                        variant="outline"
                        disabled={data.page >= data.pages}
                        onClick={() => update("page", String(data.page + 1))}
                      >
                        {tr("Next")}{" "}
                      </Button>
                    </div>
                  ),
                )}
              </>
            ) : (
              <div className="empty-state">
                <h2>{tr("No pieces found.")}</h2>
                <p>
                  {tr(
                    "Try a different search or give your filters a little room.",
                  )}
                </p>
                <Button onClick={() => setFiltersUrl()}>
                  {tr("Clear filters")}{" "}
                </Button>
              </div>
            ),
          )}
        </div>
      </div>
      <Panel
        open={filters}
        onOpenChange={setFilters}
        title={tr("Find your piece")}
      >
        {tr(filterControls)}
        <Button className="full" onClick={() => setFilters(false)}>
          {tr("View")} <ArrowRight size={16} />
        </Button>
      </Panel>
    </div>
  );
}
function Filter({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const tr = useTranslate();
  return (
    <details className="filter-group" open>
      <summary>
        {tr(label)}
        <ChevronDown size={14} />
      </summary>
      {tr(children)}
    </details>
  );
}
export function ProductDetail({
  product: p,
  related,
  recommendedBoxes = [],
}: {
  product: Product;
  related: Product[];
  recommendedBoxes?: RecommendedBox[];
}) {
  const tr = useTranslate();
  const s = useStore();
  const searchParams = useSearchParams();
  const defaultOptions = hasCategory(p, "suitcases")
    ? [...p.variants].sort(
        (a, b) => suitcaseSizeRank(a.size) - suitcaseSizeRank(b.size),
      )
    : p.variants;
  const [selected, setSelected] = useState(
      p.variants.find((v) => v.id === searchParams.get("variant"))?.id ||
        (hasCategory(p, "suitcases")
          ? defaultOptions.find((v) => v.inventory?.quantity)
          : p.variants.find((v) => v.sku.endsWith("-01"))
        )?.id ||
        defaultOptions[0]?.id ||
        "",
    ),
    [quantity, setQuantity] = useState(1),
    [image, setImage] = useState(-1),
    [zoom, setZoom] = useState(false),
    [busy, setBusy] = useState(false);
  const variant = p.variants.find((v) => v.id === selected);
  const stock = variant?.inventory?.quantity || 0;
  const selectedPrice = priceForVariant(p, variant);
  const colorKey = (v: Product["variants"][number]) =>
    v.color.trim().toLowerCase();
  const colors = new Map<string, Product["variants"]>();
  for (const option of p.variants) {
    const key = colorKey(option);
    colors.set(key, [...(colors.get(key) ?? []), option]);
  }
  const selectedColor = variant ? colorKey(variant) : "";
  const sizes = colors.get(selectedColor) ?? [];
  const recommended = recommendedBoxes.find(
    (box) => recommendationColor(box.color) === selectedColor,
  );
  const boxVariant = recommended?.product.variants.find(
    (v) => v.id === recommended.variantId,
  );
  const colorGallery = variant?.gallery?.length
    ? variant.gallery
    : sizes.find((option) => option.gallery?.length)?.gallery;
  const gallery = colorGallery?.length
    ? [...new Set(colorGallery)].map((url) => ({
        ...p.images.find((photo) => photo.url === url),
        id: url,
        url,
      }))
    : p.images.filter(
        (img, i, all) => all.findIndex((other) => other.url === img.url) === i,
      );
  const variantCover = colorGallery?.length ? undefined : variant?.imageUrl;
  if (variantCover && !gallery.some((photo) => photo.url === variantCover))
    gallery.unshift({ id: variantCover, url: variantCover });
  const coverIndex = gallery.findIndex((photo) => photo.url === variantCover);
  const currentIndex =
    image >= 0 && image < gallery.length ? image : Math.max(0, coverIndex);
  const currentPhoto = gallery[currentIndex];
  const displayImage = currentPhoto?.url || "/images/handbag-gpm.jpg";
  const imageAlt =
    productText(currentPhoto ?? {}, tr.locale, "alt") ||
    productText(p, tr.locale, "name");
  const hasMultiplePhotos = gallery.length > 1;

  function movePhoto(direction: -1 | 1) {
    if (hasMultiplePhotos)
      setImage((currentIndex + direction + gallery.length) % gallery.length);
  }

  const description = productText(p, tr.locale, "description");
  return (
    <div className="wrap product-page">
      <div className="breadcrumb">
        <Link prefetch={false} href="/">
          {tr("Home")}
        </Link>
        <span>/</span>
        <Link prefetch={false} href={`/shop?category=${p.category.slug}`}>
          {productText(p.category, tr.locale, "name")}
        </Link>
        <span>/</span>
        {productText(p, tr.locale, "name")}
      </div>
      <div className="product-detail">
        <div
          className="product-gallery"
          onKeyDown={(event) => {
            if (
              !hasMultiplePhotos ||
              (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
            )
              return;
            event.preventDefault();
            movePhoto(event.key === "ArrowLeft" ? -1 : 1);
          }}
        >
          <div className="product-gallery-stage">
            <ProductBadge badge={p.badge} />
            <button
              type="button"
              className="main-product-image"
              onClick={() => setZoom(true)}
              aria-label={tr("Zoom product image")}
            >
              <Image
                src={displayImage}
                alt={imageAlt}
                fill
                priority
                sizes="(max-width:760px) 100vw, 55vw"
              />
              <Search className="zoom-icon" size={20} aria-hidden="true" />
            </button>
            {hasMultiplePhotos && (
              <>
                <button
                  type="button"
                  className="gallery-arrow gallery-arrow-prev"
                  onClick={() => movePhoto(-1)}
                  aria-label={tr("Previous photo")}
                >
                  <ChevronLeft size={22} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="gallery-arrow gallery-arrow-next"
                  onClick={() => movePhoto(1)}
                  aria-label={tr("Next photo")}
                >
                  <ChevronRight size={22} aria-hidden="true" />
                </button>
              </>
            )}
          </div>
          <div className="thumbnails">
            {tr(
              gallery.map((img, i) => (
                <button
                  key={img.id}
                  className={i === currentIndex ? "selected" : ""}
                  aria-pressed={i === currentIndex}
                  onClick={() => setImage(i)}
                  aria-label={tr(`View image ${i + 1}`)}
                >
                  <Image
                    src={img.url}
                    alt={
                      productText(img, tr.locale, "alt") ||
                      productText(p, tr.locale, "name")
                    }
                    width={88}
                    height={100}
                  />
                </button>
              )),
            )}
          </div>
        </div>
        <div className="product-info">
          <span className="eyebrow">
            {tr("GPM /")}{" "}
            {productCategories(p).map((category, index) => (
              <span key={category.id}>
                {index > 0 && " · "}
                <Link prefetch={false} href={`/shop?category=${category.slug}`}>
                  {productText(category, tr.locale, "name")}
                </Link>
              </span>
            ))}
          </span>
          <h1>{productText(p, tr.locale, "name")}</h1>
          <div className="detail-price">
            {tr(s.price(selectedPrice))}
            {p.comparePrice != null && p.comparePrice > selectedPrice && (
              <del>{tr(s.price(p.comparePrice))}</del>
            )}
          </div>
          {description && <p className="product-description">{description}</p>}
          <div className="variant-label">
            {tr("Colour:")}{" "}
            <strong>{productText(variant ?? {}, tr.locale, "color")}</strong>
          </div>
          <div className="variant-buttons">
            {tr(
              [...colors].map(([key, choices]) => {
                const available = choices.filter(
                  (option) => option.inventory?.quantity,
                );
                const choice =
                  available.find((option) => option.size === variant?.size) ||
                  available[0] ||
                  choices.find((option) => option.size === variant?.size) ||
                  choices[0];
                return (
                  <button
                    key={key}
                    className={key === selectedColor ? "selected" : ""}
                    onClick={() => {
                      setSelected(choice.id);
                      setQuantity(1);
                      setImage(-1);
                    }}
                    title={tr(
                      available.length
                        ? productText(choice, tr.locale, "color")
                        : `${productText(choice, tr.locale, "color")} is unavailable`,
                    )}
                    aria-label={tr(
                      `Select ${productText(choice, tr.locale, "color")}, ${productText(choice, tr.locale, "size")}`,
                    )}
                    aria-pressed={key === selectedColor}
                  >
                    <span style={{ background: swatchBackground(choice) }} />
                  </button>
                );
              }),
            )}
          </div>
          {hasCategory(p, "suitcases") ? (
            <fieldset className="suitcase-size-picker">
              <legend>{tr("Size")}</legend>
              <div role="group" aria-label={tr("Size")}>
                {[...sizes]
                  .sort((a, b) =>
                    suitcaseSizeValues(a.size)[0].localeCompare(
                      suitcaseSizeValues(b.size)[0],
                      undefined,
                      { numeric: true },
                    ),
                  )
                  .sort((a, b) => {
                    const rank = (size: string) => {
                      const i = SUITCASE_SIZES.indexOf(
                        suitcaseSizeValues(
                          size,
                        )[0] as (typeof SUITCASE_SIZES)[number],
                      );
                      return i < 0 ? 3 : i;
                    };
                    return rank(a.size) - rank(b.size);
                  })
                  .map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={selected === option.id}
                      aria-label={`${tr("Size")} ${productText(option, tr.locale, "size")}`}
                      onClick={() => {
                        setSelected(option.id);
                        setQuantity(1);
                        setImage(-1);
                      }}
                    >
                      <span>{productText(option, tr.locale, "size")}</span>
                      {!option.inventory?.quantity && (
                        <small>{tr("Out of stock")}</small>
                      )}
                    </button>
                  ))}
              </div>
            </fieldset>
          ) : (
            <label className="field">
              <span>{tr("Size")}</span>
              <select
                aria-label={tr("Size")}
                value={variant?.size || ""}
                onChange={(event) => {
                  const choice = sizes.find(
                    (option) => option.size === event.target.value,
                  );
                  if (choice) {
                    setSelected(choice.id);
                    setQuantity(1);
                    setImage(-1);
                  }
                }}
              >
                {sizes.map((option) => (
                  <option key={option.id} value={option.size}>
                    {productText(option, tr.locale, "size")}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="stock-status">
            <span className={stock ? "stock-dot" : "stock-dot unavailable"} />
            {tr(
              stock
                ? "In stock · ready for your next chapter"
                : "Currently unavailable",
            )}
          </div>
          <div className="buy-row">
            <div className="quantity">
              <button
                aria-label={tr("Decrease quantity")}
                disabled={quantity <= 1}
                onClick={() => setQuantity((q) => q - 1)}
              >
                <Minus size={14} />
              </button>
              <span>{tr(quantity)}</span>
              <button
                aria-label={tr("Increase quantity")}
                disabled={quantity >= Math.min(stock, 20)}
                onClick={() => setQuantity((q) => q + 1)}
              >
                <Plus size={14} />
              </button>
            </div>
            <Button
              disabled={!stock || busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await s.add(selected, quantity);
                } catch {
                } finally {
                  setBusy(false);
                }
              }}
            >
              {tr(busy ? "Adding…" : s.t.add)}
              <ShoppingBagIcon />
            </Button>
            <button
              className="wishlist-detail icon-button"
              aria-label={tr("Save to wishlist")}
              onClick={async () => {
                if (!s.user) {
                  s.toast(tr("Sign in to save your favourites."));
                  return;
                }
                try {
                  const r = await api("wishlist", { productId: p.id });
                  s.toast(
                    r.saved
                      ? tr("Saved to your wishlist.")
                      : tr("Removed from wishlist."),
                  );
                } catch (e) {
                  s.toast((e as Error).message);
                }
              }}
            >
              <Heart size={20} />
            </button>
          </div>
          <div className="product-assurances">
            <span>
              <Truck size={16} />
              {tr(standardDeliveryMessage(s.deliveryOptions, s.price))}{" "}
            </span>
            <span>
              <Package size={16} />
              {tr("Packed with care.")}{" "}
            </span>
            <span>
              <ShieldCheck size={16} />
              {tr("Secure checkout")}{" "}
            </span>
          </div>
          <Accordion title={tr("Delivery details")}>
            <DeliveryOptions />
            <Link prefetch={false} href="/shipping" className="text-link">
              {tr("Delivery details")} <ArrowRight size={14} />
            </Link>
          </Accordion>
          {recommended && boxVariant && (
            <section
              className="box-recommendation"
              aria-label={tr("A box to match your suitcase")}
            >
              <h3>{tr("A box to match your suitcase")}</h3>
              <Link
                prefetch={false}
                href={`/product/${recommended.product.slug}?variant=${boxVariant.id}`}
                className="box-recommendation-link"
              >
                <Image
                  src={
                    boxVariant.gallery?.[0] ||
                    boxVariant.imageUrl ||
                    recommended.product.images[0]?.url ||
                    "/images/luggage-gpm.jpg"
                  }
                  alt={productText(recommended.product, tr.locale, "name")}
                  width={88}
                  height={88}
                />
                <span className="box-recommendation-copy">
                  <strong>
                    {productText(recommended.product, tr.locale, "name")}
                  </strong>
                  <span className="muted">
                    {productText(boxVariant, tr.locale, "color")}
                  </span>
                  <span>{s.price(recommended.product.price)}</span>
                  {!boxVariant.inventory?.quantity && (
                    <span className="muted">{tr("Out of stock")}</span>
                  )}
                </span>
                <ArrowRight size={18} aria-hidden="true" />
              </Link>
            </section>
          )}
        </div>
      </div>
      <section className="section">
        <div className="section-heading">
          <h2>{tr("From those who carry it")}</h2>
          <span className="muted">{tr.count(p.reviews.length, "reviews")}</span>
        </div>
        {tr(
          p.reviews.length ? (
            p.reviews.map((r, i) => (
              <div className="review" key={i}>
                <strong>{r.user.name}</strong>
                <span aria-label={tr(`${r.rating} stars`)}>
                  {tr("★".repeat(r.rating))}
                </span>
                <p>{r.body}</p>
                {r.id && (
                  <button
                    onClick={async () => {
                      const reason = window.prompt(
                        tr("Describe the problem with this review"),
                      );
                      if (!reason) return;
                      try {
                        const response = await fetch(
                          "/api/compliance/review-report",
                          {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ reviewId: r.id, reason }),
                          },
                        );
                        if (!response.ok)
                          throw Error(tr("Unable to submit the report."));
                        s.toast(tr("Report received for moderation."));
                      } catch (e) {
                        s.toast((e as Error).message);
                      }
                    }}
                  >
                    {tr("Report review")}
                  </button>
                )}
              </div>
            ))
          ) : (
            <p className="muted">
              {tr(
                "A new piece, a new story. Reviews from verified buyers will appear here.",
              )}{" "}
            </p>
          ),
        )}
        {tr(s.user && <ReviewForm productId={p.id} />)}
      </section>
      {tr(
        related.length > 0 && (
          <section className="section">
            <div className="section-heading">
              <h2>{tr("Good company.")}</h2>
              <Link prefetch={false} href="/shop" className="text-link">
                {tr("Explore the collection")} <ArrowRight size={16} />
              </Link>
            </div>
            <div className="product-grid">
              {tr(related.map((p) => <ProductCard key={p.id} product={p} />))}
            </div>
          </section>
        ),
      )}
      <Panel
        open={zoom}
        onOpenChange={setZoom}
        title={productText(p, tr.locale, "name")}
        side={false}
      >
        <div className="zoom-view">
          <Image
            src={displayImage}
            alt={productText(p, tr.locale, "name")}
            fill
            sizes="90vw"
          />
        </div>
      </Panel>
    </div>
  );
}
function ShoppingBagIcon() {
  const tr = useTranslate();
  return <Plus size={17} />;
}
export function Accordion({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const tr = useTranslate();
  return (
    <details className="accordion">
      <summary>
        {tr(title)}
        <Plus size={17} />
      </summary>
      <div>{tr(children)}</div>
    </details>
  );
}
function ReviewForm({ productId }: { productId: string }) {
  const tr = useTranslate();
  const s = useStore();
  return (
    <LocalizedForm
      className="review-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        try {
          await api("reviews", {
            productId,
            rating: Number(f.get("rating")),
            body: f.get("body"),
          });
          s.toast(tr("Your review is saved. Thank you."));
          form.reset();
        } catch (e) {
          s.toast((e as Error).message);
        }
      }}
    >
      <label className="field">
        {tr("Your rating")}{" "}
        <select name="rating">
          {tr(
            [5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {tr.count(n, "stars")}{" "}
              </option>
            )),
          )}
        </select>
      </label>
      <label className="field">
        {tr("Your experience")}{" "}
        <textarea name="body" required minLength={10} maxLength={2000} />
      </label>
      <PrivacyNotice />
      <Button type="submit" variant="outline">
        {tr("Share a verified review")}{" "}
      </Button>
      <small>{tr("Available after your order has been delivered.")}</small>
    </LocalizedForm>
  );
}
