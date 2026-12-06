"use client";
import { productText } from "@/lib/product-text";
import { useTranslate, LocalizedForm } from "@/components/localization";

import Link from "next/link";
import { CookieConsent } from "./cookie-consent";
import { StoreLocation } from "./store-location";
import { CompanyDetails } from "./compliance";
import type { Category } from "@/lib/types";
import { collectionLabel, storeNavigation } from "@/lib/navigation";
import Image from "next/image";
import { useState, useEffect, type FormEvent } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Search,
  UserRound,
  Heart,
  ShoppingBag,
  Menu,
  X,
  ArrowRight,
  Minus,
  Plus,
  Truck,
  ShieldCheck,
  Package,
  ArrowUpRight,
} from "lucide-react";
import { useStore, api } from "./store-provider";
import { Button } from "./ui/button";
import { calculateTotals } from "@/lib/pricing";
import { standardDeliveryMessage } from "@/lib/delivery-settings";
import { money } from "@/lib/utils";
export function Panel({
  open,
  onOpenChange,
  title,
  children,
  side = true,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  children: React.ReactNode;
  side?: boolean;
}) {
  const tr = useTranslate();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className={side ? "dialog-panel" : "dialog-modal"}>
          <div className="panel-heading">
            <Dialog.Title>{tr(title)}</Dialog.Title>
            <Dialog.Close className="icon-button" aria-label={tr("Close")}>
              <X size={22} />
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">
            {tr(title)} {tr("options and details")}{" "}
          </Dialog.Description>
          {tr(children)}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function MobileCategoryNavigation({
  categories,
  activeCategory,
}: {
  categories: Category[];
  activeCategory?: string | null;
}) {
  const tr = useTranslate();
  return (
    <nav className="mobile-category-nav" aria-label={tr("Categories")}>
      <p>{tr("Categories")}</p>
      <div className="mobile-category-grid">
        {storeNavigation.map(([label, href]) => {
          const targetCategory = new URLSearchParams(
            href.split("?")[1] || "",
          ).get("category");
          const active =
            activeCategory !== undefined && activeCategory === targetCategory;
          return (
            <Link
              prefetch={false}
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
            >
              {collectionLabel(label, href, categories, tr.locale)}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
export function Header({ categories }: { categories: Category[] }) {
  const tr = useTranslate();
  const s = useStore(),
    router = useRouter(),
    pathname = usePathname();
  const searchParams = useSearchParams();
  const category = searchParams.get("category");
  const activeCategory =
    category === "suitcases" && searchParams.get("size") === "Cabin"
      ? "hand-luggage"
      : category;
  const [search, setSearch] = useState(false),
    [menu, setMenu] = useState(false),
    [query, setQuery] = useState("");
  useEffect(() => {
    if (s.locale === s.initialLocale) return;
    document.cookie = `gpm_locale=${s.locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
    router.refresh();
  }, [s.locale, s.initialLocale, router]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setMenu(false);
      setSearch(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname]);
  const count = s.cart?.items.reduce((n, i) => n + i.quantity, 0) || 0;
  return (
    <>
      <div className="announcement">
        {tr("A little something for your first journey.")}
        {tr(" ")}
        <span>{tr("5% off your first purchase with GPM21")}</span>
        <ArrowRight size={13} />
      </div>
      <header className="site-header">
        <div className="header-main wrap">
          <div className="header-left">
            <button
              className="icon-button mobile-only"
              aria-label={tr("Open menu")}
              onClick={() => setMenu(true)}
            >
              <Menu />
            </button>
            <button
              className="header-search"
              aria-label={tr(s.t.search)}
              onClick={() => setSearch(true)}
            >
              <Search size={18} />
              <span>{tr(s.t.search)}</span>
            </button>
            <span className="desktop-only header-note">
              {tr("BAGS FOR A LIFE WELL TRAVELLED")}{" "}
            </span>
          </div>
          <Link
            prefetch={false}
            className="wordmark"
            href="/"
            aria-label={tr("GPM Everyday. Everywhere. — Home")}
          >
            {tr("gpm")}
            <span aria-hidden="true">{tr("EVERYDAY. EVERYWHERE.")}</span>
          </Link>
          <div className="header-actions">
            <select
              aria-label={tr("Language")}
              value={s.locale}
              onChange={(e) => {
                s.setLocale(e.target.value as "en" | "ro" | "ru");
              }}
            >
              <option value="en">{tr("EN")}</option>
              <option value="ro">{tr("RO")}</option>
              <option value="ru">{tr("RU")}</option>
            </select>
            <Link
              prefetch={false}
              className="icon-button account-icon"
              href="/account"
              aria-label={tr(s.t.account)}
            >
              <UserRound size={20} />
            </Link>
            <Link
              prefetch={false}
              className="icon-button desktop-only"
              href="/wishlist"
              aria-label={tr(s.t.wishlist)}
            >
              <Heart size={20} />
            </Link>
            <Link
              className="icon-button bag-icon"
              prefetch={false}
              href="/cart"
              aria-label={tr(`${s.t.bag}, ${count} items`)}
            >
              <ShoppingBag size={20} />
              {tr(count > 0 && <span className="cart-count">{tr(count)}</span>)}
            </Link>
          </div>
        </div>
        {pathname === "/shop" && (
          <MobileCategoryNavigation
            categories={categories}
            activeCategory={activeCategory}
          />
        )}
        <nav className="desktop-nav" aria-label={tr("Main navigation")}>
          {storeNavigation.map(([label, href]) => (
            <Link
              prefetch={false}
              key={href}
              href={href}
              aria-current={
                pathname === "/shop" &&
                activeCategory ===
                  new URLSearchParams(href.split("?")[1] || "").get("category")
                  ? "page"
                  : undefined
              }
            >
              {collectionLabel(label, href, categories, tr.locale)}
            </Link>
          ))}
          <span aria-hidden="true">/</span>
          <Link prefetch={false} href="/about">
            {tr("About GPM")}
          </Link>
        </nav>
      </header>
      <Panel
        open={search}
        onOpenChange={setSearch}
        title={tr("Find your next companion")}
        side={false}
      >
        <LocalizedForm
          className="search-form"
          onSubmit={(e) => {
            e.preventDefault();
            router.push(`/shop?q=${encodeURIComponent(query)}`);
            setSearch(false);
          }}
        >
          <label className="sr-only" htmlFor="site-search">
            {tr("Search products")}{" "}
          </label>
          <input
            id="site-search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr("Try a tote, backpack or suitcase")}
          />
          <Button type="submit" size="icon" aria-label={tr("Search")}>
            <Search />
          </Button>
        </LocalizedForm>
        <div className="search-suggestions">
          {tr("A few places to start")}{" "}
          {tr(
            [
              ["Everyday bags", "womens-bags"],
              ["Your next getaway", "travel-bags"],
              ["The daily commute", "backpacks"],
            ].map(([name, slug]) => (
              <Link
                prefetch={false}
                key={slug}
                href={`/shop?category=${slug}`}
                onClick={() => setSearch(false)}
              >
                {tr(name)}
                <ArrowRight size={16} />
              </Link>
            )),
          )}
        </div>
      </Panel>
      <Panel open={menu} onOpenChange={setMenu} title={tr("Explore GPM")}>
        <nav className="mobile-nav">
          {tr(
            [
              ...storeNavigation,
              ["About GPM", "/about"],
              [s.t.wishlist, "/wishlist"],
              ["Contact", "/contact"],
            ].map(([name, href]) => (
              <Link
                prefetch={false}
                key={href}
                href={href}
                onClick={() => setMenu(false)}
              >
                {collectionLabel(name, href, categories, tr.locale)}
                <ArrowRight size={18} />
              </Link>
            )),
          )}
        </nav>
      </Panel>
    </>
  );
}
export function CartContents() {
  const tr = useTranslate();
  const s = useStore();
  const items = s.cart?.items || [];
  const subtotal = items.reduce(
    (n, i) => n + i.quantity * i.variant.product.price,
    0,
  );
  const totals = calculateTotals(
    items.map((i) => ({
      price: i.variant.product.price,
      quantity: i.quantity,
    })),
    "standard",
    0,
    1,
    s.deliveryOptions,
  );
  if (!s.cart)
    return (
      <div className="loading-state" role="status">
        <span className="loader" />
        {tr("Loading…")}
      </div>
    );
  if (!items.length)
    return (
      <div className="empty-state">
        <ShoppingBag size={36} strokeWidth={1} />
        <h2>{tr("Your next journey starts here.")}</h2>
        <p>{tr("Your bag is waiting for something special.")}</p>
        <Button asChild>
          <Link prefetch={false} href="/shop">
            {tr("Explore the collection")} <ArrowRight size={16} />
          </Link>
        </Button>
      </div>
    );
  return (
    <div className="cart-layout">
      <div className="cart-items">
        {tr(
          items.map((i) => (
            <article className="cart-item" key={i.id}>
              <Link
                prefetch={false}
                href={`/product/${i.variant.product.slug}`}
              >
                <Image
                  src={
                    i.variant.imageUrl ||
                    i.variant.product.images[0]?.url ||
                    "/images/handbag-gpm.jpg"
                  }
                  alt={productText(i.variant.product, tr.locale, "name")}
                  width={130}
                  height={160}
                />
              </Link>
              <div>
                <Link
                  prefetch={false}
                  href={`/product/${i.variant.product.slug}`}
                  className="item-name"
                >
                  {productText(i.variant.product, tr.locale, "name")}
                </Link>
                <p>
                  {productText(i.variant, tr.locale, "color")} /{" "}
                  {productText(i.variant, tr.locale, "size")}
                </p>
                <strong>{tr(s.price(i.variant.product.price))}</strong>
                <div className="cart-item-controls">
                  <div className="quantity">
                    <button
                      aria-label={tr(
                        `Decrease ${productText(i.variant.product, tr.locale, "name")}`,
                      )}
                      onClick={() => s.quantity(i.variantId, i.quantity - 1)}
                    >
                      <Minus size={13} />
                    </button>
                    <span>{tr(i.quantity)}</span>
                    <button
                      aria-label={tr(
                        `Increase ${productText(i.variant.product, tr.locale, "name")}`,
                      )}
                      onClick={() => s.quantity(i.variantId, i.quantity + 1)}
                      disabled={i.quantity >= 20}
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                  <button
                    className="text-link"
                    onClick={() => s.quantity(i.variantId, 0)}
                  >
                    {tr("Remove")}{" "}
                  </button>
                </div>
              </div>
            </article>
          )),
        )}
      </div>
      <div className="cart-bottom">
        <p className="shipping-progress">
          {tr(
            totals.shipping === 0
              ? "Your order qualifies for free standard delivery."
              : s.deliveryOptions.standard.freeFrom === null
                ? `Standard delivery: ${s.price(s.deliveryOptions.standard.fee)}`
                : `${s.price(s.deliveryOptions.standard.freeFrom - subtotal)} away from free standard delivery.`,
          )}
        </p>
        {s.deliveryOptions.standard.freeFrom !== null && (
          <div className="progress-track">
            <span
              style={{
                width: `${totals.shipping === 0 ? 100 : Math.min(100, (subtotal / (s.deliveryOptions.standard.freeFrom || 1)) * 100)}%`,
              }}
            />
          </div>
        )}
        <div className="total-row">
          <span>{tr("Subtotal")}</span>
          <strong>{tr(money(totals.subtotal, s.currency, tr.locale))}</strong>
        </div>
        <p className="muted small">
          {tr("Delivery and discounts calculated at checkout.")}{" "}
        </p>
        <Button asChild className="full">
          <Link prefetch={false} href="/checkout">
            {tr(s.t.checkout)}
            <ArrowRight size={16} />
          </Link>
        </Button>
        <div className="secure-note">
          <ShieldCheck size={15} />
          {tr("Secure checkout. Thoughtful delivery.")}{" "}
        </div>
      </div>
    </div>
  );
}
export function Footer() {
  const tr = useTranslate();
  const s = useStore();
  const [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const form = e.currentTarget;
    try {
      const r = await api("newsletter", {
        email: new FormData(form).get("email"),
        consent,
      });
      s.toast(r.message);
      form.reset();
      setConsent(false);
    } catch (e) {
      s.toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <footer>
      <section className="newsletter wrap">
        <div>
          <span className="eyebrow">{tr("LET’S STAY IN TOUCH")}</span>
          <h2>{tr(s.t.newsletter)}</h2>
          <p>{tr(s.t.newsletterText)}</p>
        </div>
        <LocalizedForm onSubmit={submit}>
          <div className="newsletter-input">
            <label className="sr-only" htmlFor="newsletter-email">
              {tr(s.t.email)}
            </label>
            <input
              id="newsletter-email"
              name="email"
              type="email"
              required
              placeholder={tr(s.t.email)}
            />
            <button disabled={busy} aria-label={tr(s.t.subscribe)}>
              {tr(busy ? "Joining…" : s.t.subscribe)}
              <ArrowRight size={18} />
            </button>
          </div>
          <label className="consent">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              required
            />
            {tr("I agree to receive GPM emails.")}
            {tr(" ")}
            <Link prefetch={false} href="/privacy">
              {tr("Privacy policy")}
            </Link>
          </label>
        </LocalizedForm>
      </section>
      <div className="footer-main wrap">
        <div className="footer-brand">
          <Link prefetch={false} href="/" className="wordmark">
            {tr("gpm")}{" "}
          </Link>
          <p>
            {tr("For the everyday.")} <br />
            {tr("For the extraordinary.")} <br />
            {tr("For wherever comes next.")}{" "}
          </p>
          <Link prefetch={false} href="/about" className="footer-story">
            {tr("Our story")}
          </Link>
        </div>
        <StoreLocation />
        <div className="footer-help">
          <h3>{tr("Here to help")}</h3>
          <nav className="footer-help-links" aria-label={tr("Here to help")}>
            <Link prefetch={false} href="/contact">
              {tr("Contact us")}
            </Link>
            <Link prefetch={false} href="/shipping">
              {tr("Shipping & delivery")}
            </Link>
            <Link prefetch={false} href="/faq">
              {tr("Frequently asked questions")}
            </Link>
            <Link prefetch={false} href="/account">
              {tr("Your account & orders")}
            </Link>
          </nav>
        </div>
        <div className="footer-note">
          <h3>{tr("A considered companion.")}</h3>
          <p>
            {tr("Pieces chosen for their form,")} <br />
            {tr("their function, and the places")} <br />
            {tr("they’ll go with you.")}{" "}
          </p>
          <Link prefetch={false} href="/contact" className="text-link">
            {tr("Let’s talk")} <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>
      <div className="footer-bottom wrap">
        <span>
          © {tr(new Date().getFullYear())} {tr("GPM. All rights reserved.")}
        </span>
      </div>
      <div className="wrap">
        <CompanyDetails />
      </div>
      <CookieConsent />
    </footer>
  );
}
export function ServiceStrip() {
  const tr = useTranslate();
  const s = useStore();
  return (
    <div className="service-strip wrap">
      {tr(
        [
          [
            Truck,
            "A thoughtful delivery",
            standardDeliveryMessage(s.deliveryOptions, s.price),
          ],
          [Package, "Packed with care.", "Sent with a little GPM spirit."],
          [
            ShieldCheck,
            "Made to go with you",
            "Considered materials. Lasting design.",
          ],
        ].map(([Icon, title, text]) => {
          const I = Icon as typeof Truck;
          return (
            <div key={title as string}>
              <I size={26} strokeWidth={1.2} />
              <span>
                <strong>{tr(title as string)}</strong>
                <small>{tr(text as string)}</small>
              </span>
            </div>
          );
        }),
      )}
    </div>
  );
}
