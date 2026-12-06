"use client";
import {
  defaultAccountPageMedia,
  type AccountPageMedia,
} from "@/lib/account-page-media";
import { productText } from "@/lib/product-text";
import { useTranslate, LocalizedForm } from "@/components/localization";

import Link from "next/link";
import { PrivacyNotice } from "./compliance";
import Image from "next/image";
import { useState, useEffect, useRef, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  ArrowLeft,
  Check,
  CheckCircle2,
  LockKeyhole,
  Package,
  Heart,
  LogOut,
  UserRound,
  MapPin,
  Truck,
  Plus,
} from "lucide-react";
import { Button } from "./ui/button";
import { api, useStore, useRemote } from "./store-provider";
import { CartContents } from "./shell";
import { Loading, ErrorState, ProductCard, Accordion } from "./catalog";
import type { Order, Product } from "@/lib/types";
import { money } from "@/lib/utils";
import { calculateTotals, deliveryFee } from "@/lib/pricing";
import {
  DELIVERY_COUNTRY,
  DELIVERY_OPTIONS,
  isExpressCity,
} from "@/lib/store-config";
import { safeNext } from "@/lib/supabase/config";
export function Field({
  label,
  name,
  type = "text",
  required = true,
  defaultValue,
  placeholder,
  minLength,
  maxLength,
  autoComplete,
  step,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  defaultValue?: string;
  placeholder?: string;
  minLength?: number;
  maxLength?: number;
  autoComplete?: string;
  step?: string;
}) {
  const tr = useTranslate();
  return (
    <label className="field">
      <span>
        {tr(label)}
        {tr(!required && <small> {tr("(optional)")}</small>)}
      </span>
      <input
        name={name}
        type={type}
        required={required}
        defaultValue={defaultValue}
        placeholder={tr(placeholder)}
        minLength={minLength}
        maxLength={maxLength}
        autoComplete={autoComplete}
        step={step}
      />
    </label>
  );
}
export function CartPage() {
  const tr = useTranslate();
  return (
    <div className="wrap page-space">
      <div className="breadcrumb">
        <Link href="/shop">{tr("Collection")}</Link>
        <span>/</span>
        {tr("Shopping bag")}{" "}
      </div>
      <div className="page-title">
        <span className="eyebrow">{tr("GOOD COMPANY FOR THE ROAD")}</span>
        <h1>{tr("Your shopping bag.")}</h1>
      </div>
      <CartContents />
    </div>
  );
}
export function Checkout() {
  const tr = useTranslate();
  const s = useStore(),
    router = useRouter();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [deliveryChoice, setDelivery] =
      useState<keyof typeof DELIVERY_OPTIONS>("standard"),
    [city, setCity] = useState(""),
    [payment, setPayment] = useState("cod"),
    [code, setCode] = useState(""),
    [discount, setDiscount] = useState({ code: "", percent: 0 }),
    [couponBusy, setCouponBusy] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const checkoutForm = useRef<HTMLFormElement>(null);
  const [addresses, setAddresses] = useState<any[]>([]),
    [addressIndex, setAddressIndex] = useState(-1);
  useEffect(() => {
    if (s.user)
      api("account")
        .then((d) =>
          setAddresses(
            d.addresses.filter(
              (address: { country: string }) =>
                address.country === DELIVERY_COUNTRY,
            ),
          ),
        )
        .catch(() => {});
  }, [s.user]);
  const items = s.cart?.items || [];
  const expressAvailable = isExpressCity(city);
  const delivery = expressAvailable ? deliveryChoice : "standard";
  const totals = calculateTotals(
    items.map((i) => ({
      price: i.variant.product.price,
      quantity: i.quantity,
    })),
    delivery,
    discount.percent,
    1,
    s.deliveryOptions,
  );
  const { subtotal, shipping, discount: discountAmount, total } = totals;
  async function apply() {
    setCouponBusy(true);
    try {
      const customerEmail = String(
        checkoutForm.current
          ? new FormData(checkoutForm.current).get("email") ||
              s.user?.email ||
              ""
          : s.user?.email || "",
      ).trim();
      setDiscount(
        await api("coupon", {
          code,
          ...(customerEmail ? { email: customerEmail } : {}),
        }),
      );
      s.toast(tr("Your discount has been applied."));
    } catch (e) {
      setDiscount({ code: "", percent: 0 });
      s.toast((e as Error).message);
    } finally {
      setCouponBusy(false);
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const f = new FormData(e.currentTarget);
    try {
      const result = await api("checkout", {
        email: f.get("email"),
        address: {
          name: f.get("name"),
          line1: f.get("line1"),
          city: f.get("city"),
          postalCode: f.get("postalCode"),
          country: f.get("country"),
          phone: f.get("phone"),
        },
        delivery,
        payment,
        currency: s.currency,
        coupon: discount.code || undefined,
        idempotencyKey: key,
        expectedTotal: total,
        termsAccepted: f.get("termsAccepted") === "on",
      });
      await s.refresh();
      if (result.url) window.location.assign(result.url);
      else router.push(`/order/${result.order.id}`);
    } catch (e) {
      setError((e as Error).message);
      if ((e as Error).message.includes("order total changed")) {
        await s.refresh().catch(() => {});
      }
      if ((e as Error).message.includes("Your order was cancelled")) {
        setKey(crypto.randomUUID());
        await s.refresh();
      }
    } finally {
      setBusy(false);
    }
  }
  if (!s.cart) return <Loading />;
  if (!items.length)
    return (
      <div className="wrap page-space">
        <CartContents />
      </div>
    );
  return (
    <div className="wrap checkout-page">
      <Link href="/cart" className="back-link">
        <ArrowLeft size={16} />
        {tr("Back to your bag")}{" "}
      </Link>
      <div className="page-title">
        <span className="eyebrow">
          {tr("A FEW DETAILS. THEN YOU’RE ON YOUR WAY.")}
        </span>
        <h1>{tr("Make it yours.")}</h1>
      </div>
      <div className="checkout-layout">
        <LocalizedForm
          ref={checkoutForm}
          className="checkout-form"
          onSubmit={submit}
          onChangeCapture={(event) => {
            const field = event.target;
            if (!(field instanceof HTMLInputElement)) return;
            if (field.name === "city") {
              setCity(field.value);
              if (!isExpressCity(field.value)) setDelivery("standard");
            }
            if (field.name === "email" && discount.code === "GPM21")
              setDiscount({ code: "", percent: 0 });
          }}
        >
          <div className="checkout-step">
            <span>01</span>
            <h2>{tr("Your details")}</h2>
            {tr(
              !s.user && (
                <Link href="/account?next=/checkout">
                  {tr("Already with us? Sign in")}{" "}
                </Link>
              ),
            )}
          </div>
          <Field
            label={tr("Email address")}
            name="email"
            type="email"
            defaultValue={s.user?.email}
            autoComplete="email"
          />
          {tr(
            addresses.length > 0 && (
              <label className="field">
                {tr("Use a saved address")}{" "}
                <select
                  value={addressIndex}
                  onChange={(e) => {
                    const index = Number(e.target.value);
                    const nextCity = addresses[index]?.city || "";
                    setAddressIndex(index);
                    setCity(nextCity);
                    if (!isExpressCity(nextCity)) setDelivery("standard");
                  }}
                >
                  <option value={-1}>{tr("Enter a new address")}</option>
                  {tr(
                    addresses.map((a, i) => (
                      <option key={a.id} value={i}>
                        {tr(a.line1)}, {tr(a.city)}
                      </option>
                    )),
                  )}
                </select>
              </label>
            ),
          )}
          <div key={addressIndex}>
            <Field
              label={tr("Full name")}
              name="name"
              defaultValue={addresses[addressIndex]?.name || s.user?.name}
              autoComplete="name"
              minLength={2}
            />
            <Field
              label={tr("Street address")}
              name="line1"
              defaultValue={addresses[addressIndex]?.line1}
              autoComplete="street-address"
              minLength={4}
            />
            <div className="form-row">
              <Field
                label={tr("City")}
                name="city"
                defaultValue={addresses[addressIndex]?.city}
                autoComplete="address-level2"
              />
              <Field
                label={tr("Postal code")}
                name="postalCode"
                defaultValue={addresses[addressIndex]?.postalCode}
                autoComplete="postal-code"
              />
            </div>
            <div className="form-row">
              <label className="field">
                {tr("Country")}{" "}
                <select name="country" autoComplete="country">
                  <option value={DELIVERY_COUNTRY}>{tr("Moldova")}</option>
                </select>
              </label>
              <Field
                label={tr("Phone number")}
                name="phone"
                type="tel"
                defaultValue={addresses[addressIndex]?.phone}
                autoComplete="tel"
              />
            </div>
          </div>
          <div className="checkout-step">
            <span>02</span>
            <h2>{tr("The journey to you")}</h2>
          </div>
          {(
            Object.keys(DELIVERY_OPTIONS) as (keyof typeof DELIVERY_OPTIONS)[]
          ).map((method) => {
            const option = s.deliveryOptions[method];
            const isDisabled = method === "express" && !expressAvailable;
            const fee = deliveryFee(subtotal, method, s.deliveryOptions);
            return (
              <label
                key={method}
                className={`choice-card ${delivery === method ? "selected" : ""} ${isDisabled ? "disabled" : ""}`}
              >
                <input
                  type="radio"
                  name="delivery"
                  value={method}
                  disabled={isDisabled}
                  checked={delivery === method}
                  onChange={() => setDelivery(method)}
                />
                <span>
                  <strong>{tr(option.title)}</strong>
                  <small>{tr(option.timing)}</small>
                  <small>
                    {option.fee === 0 || option.freeFrom === 0 ? (
                      tr("Complimentary")
                    ) : (
                      <>
                        {s.price(option.fee)}
                        {option.freeFrom !== null && (
                          <> · {tr(`Free from ${s.price(option.freeFrom)}`)}</>
                        )}
                      </>
                    )}
                  </small>
                  {isDisabled && (
                    <small>
                      {tr(
                        "Enter Chișinău as your city to select express delivery.",
                      )}
                    </small>
                  )}
                </span>
                <strong>{fee ? s.price(fee) : tr("Complimentary")}</strong>
              </label>
            );
          })}
          <p className="small muted">
            {tr(
              "Free delivery is based on the product subtotal before discounts.",
            )}
          </p>
          <div className="checkout-step">
            <span>03</span>
            <h2>{tr("A secure finish")}</h2>
          </div>
          {tr(
            s.config?.codEnabled && (
              <label
                className={`choice-card ${payment === "cod" ? "selected" : ""}`}
              >
                <input
                  type="radio"
                  name="payment"
                  value="cod"
                  checked={payment === "cod"}
                  onChange={() => setPayment("cod")}
                />
                <span>
                  <strong>{tr("Payment on delivery")}</strong>
                  <small>{tr("Pay when your order reaches you")}</small>
                </span>
                <Package size={20} />
              </label>
            ),
          )}
          {tr(
            s.config?.cardEnabled && (
              <label
                className={`choice-card ${payment === "card" ? "selected" : ""}`}
              >
                <input
                  type="radio"
                  name="payment"
                  value="card"
                  disabled={!s.config?.cardEnabled}
                  checked={payment === "card"}
                  onChange={() => setPayment("card")}
                />
                <span>
                  <strong>{tr("Credit or debit card")}</strong>
                  <small>{tr("Secure payment with Stripe")}</small>
                </span>
                <LockKeyhole size={19} />
              </label>
            ),
          )}
          <label className="check-label terms-check">
            <input type="checkbox" name="termsAccepted" required />
            {tr("I have read the")}
            {tr(" ")}
            <Link href="/terms" target="_blank">
              {tr("terms")}{" "}
            </Link>
            {tr(" ")}
            {tr("and")}
            {tr(" ")}
            <Link href="/privacy" target="_blank">
              {tr("privacy policy")}{" "}
            </Link>
            .
          </label>
          {tr(
            error && (
              <p className="form-error" role="alert">
                {tr(error)}
              </p>
            ),
          )}
          <Button
            className="full"
            disabled={busy || (!s.config?.codEnabled && !s.config?.cardEnabled)}
            type="submit"
          >
            {tr(
              busy
                ? "Placing your order…"
                : `Place order · ${money(total, s.currency, tr.locale)}`,
            )}
            <ArrowRight size={17} />
          </Button>
          <p className="secure-note">
            <LockKeyhole size={13} />
            {tr("Your details are handled securely.")}{" "}
          </p>
        </LocalizedForm>
        <aside className="order-summary">
          <h2>{tr("Coming along with you")}</h2>
          {tr(
            items.map((i) => (
              <div className="summary-item" key={i.id}>
                <Image
                  src={
                    i.variant.imageUrl ||
                    i.variant.product.images[0]?.url ||
                    "/images/handbag-gpm.jpg"
                  }
                  width={72}
                  height={86}
                  alt={productText(i.variant.product, tr.locale, "name")}
                />
                <div>
                  <strong>
                    {productText(i.variant.product, tr.locale, "name")}
                  </strong>
                  <small>
                    {productText(i.variant, tr.locale, "color")} /{" "}
                    {productText(i.variant, tr.locale, "size")}
                  </small>
                  <small>
                    {tr("Quantity")} {tr(i.quantity)}
                  </small>
                </div>
                <span>
                  {tr(
                    money(
                      i.variant.product.price * i.quantity,
                      s.currency,
                      tr.locale,
                    ),
                  )}
                </span>
              </div>
            )),
          )}
          <div className="coupon-input">
            <label className="sr-only" htmlFor="discount-code">
              {tr("Discount code")}{" "}
            </label>
            <input
              id="discount-code"
              placeholder={tr("A little something? Add your code")}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <Button
              size="sm"
              variant="outline"
              type="button"
              onClick={apply}
              disabled={couponBusy || !code.trim()}
            >
              {tr(couponBusy ? "…" : "Apply")}
            </Button>
          </div>
          {tr(
            discount.code && (
              <p className="coupon-success">
                <Check size={14} />
                {tr(discount.code)} · {tr(discount.percent)}
                {tr("% off")}{" "}
                <button onClick={() => setDiscount({ code: "", percent: 0 })}>
                  {tr("Remove")}{" "}
                </button>
              </p>
            ),
          )}
          <div className="summary-totals">
            <div>
              <span>{tr("Subtotal")}</span>
              <span>{tr(money(totals.subtotal, s.currency, tr.locale))}</span>
            </div>
            <div>
              <span>{tr("Delivery")}</span>
              <span>{tr(shipping ? s.price(shipping) : "Complimentary")}</span>
            </div>
            {tr(
              discountAmount > 0 && (
                <div>
                  <span>{tr("Your little extra")}</span>
                  <span>
                    −{tr(money(totals.discount, s.currency, tr.locale))}
                  </span>
                </div>
              ),
            )}
            <div className="grand-total">
              <strong>{tr("Total")}</strong>
              <strong>{tr(money(total, s.currency, tr.locale))}</strong>
            </div>
          </div>
          <div className="summary-note">
            <Truck size={22} strokeWidth={1.2} />
            <p>
              {tr("Packed with care.")} <br />
              {tr("Sent with a little GPM spirit.")}{" "}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
export function OrderPage({ id }: { id: string }) {
  const tr = useTranslate();
  const {
    data: order,
    error,
    loading,
    reload,
  } = useRemote<Order>(`orders/${id}`);
  const s = useStore();
  if (loading) return <Loading />;
  if (error || !order)
    return (
      <ErrorState message={error || tr("Order not found")} retry={reload} />
    );
  const pending = order.status === "AWAITING_PAYMENT",
    cancelled = order.status === "CANCELLED";
  return (
    <div className="wrap order-page">
      <div className="order-success">
        <CheckCircle2 size={46} strokeWidth={1} />
        <span className="eyebrow">
          {tr(
            cancelled
              ? "ORDER CANCELLED"
              : pending
                ? "PAYMENT IN PROGRESS"
                : "A NEW JOURNEY BEGINS",
          )}
        </span>
        <h1>
          {tr(
            cancelled
              ? "Until next time."
              : pending
                ? "One more step."
                : "It’s coming along with you.",
          )}
        </h1>
        <p>
          {tr(
            cancelled
              ? "This order has been cancelled."
              : pending
                ? "Your order is reserved while your payment is completed."
                : "Your order is saved. Thank you for choosing GPM.",
          )}
        </p>
        <strong>{tr(order.number)}</strong>
      </div>
      <div className="order-detail-grid">
        <div>
          <h2>{tr("Your order")}</h2>
          {tr(
            order.items.map((i) => (
              <div className="summary-item" key={i.id}>
                <Image src={i.image} alt={tr(i.name)} width={70} height={85} />
                <div>
                  <strong>{tr(i.name)}</strong>
                  <small>
                    {tr("Quantity")} {tr(i.quantity)}
                  </small>
                </div>
                <span>
                  {tr(money(i.price * i.quantity, order.currency, tr.locale))}
                </span>
              </div>
            )),
          )}
          <div className="total-row">
            <span>{tr("Total")}</span>
            <strong>{tr(money(order.total, order.currency, tr.locale))}</strong>
          </div>
        </div>
        <div>
          <h2>{tr("The details")}</h2>
          <dl>
            <div>
              <dt>{tr("Status")}</dt>
              <dd>{tr(order.status.replaceAll("_", " ").toLowerCase())}</dd>
            </div>
            <div>
              <dt>{tr("Payment")}</dt>
              <dd>
                {tr(
                  order.payment?.provider === "cod"
                    ? "On delivery"
                    : order.payment?.status.toLowerCase(),
                )}
              </dd>
            </div>
            <div>
              <dt>{tr("Deliver to")}</dt>
              <dd>
                {order.name}
                <br />
                {order.address.line1}
                <br />
                {order.address.city}, {tr(order.address.postalCode)}
                <br />
                {tr(order.address.country)}
              </dd>
            </div>
            {tr(
              order.tracking && (
                <div>
                  <dt>{tr("Tracking")}</dt>
                  <dd>{tr(order.tracking)}</dd>
                </div>
              ),
            )}
          </dl>
          {tr(
            ["PLACED", "AWAITING_PAYMENT"].includes(order.status) && (
              <Button
                variant="outline"
                onClick={async () => {
                  if (!window.confirm(tr("Cancel this order?"))) return;
                  try {
                    await api(`orders/${id}`, {}, "DELETE");
                    reload();
                  } catch (e) {
                    s.toast((e as Error).message);
                  }
                }}
              >
                {tr("Cancel order")}{" "}
              </Button>
            ),
          )}
          {tr(
            pending && (
              <Button variant="ghost" onClick={reload}>
                {tr("Refresh payment status")}{" "}
              </Button>
            ),
          )}
        </div>
      </div>
      <Button asChild>
        <Link href="/shop">
          {tr("Keep exploring")} <ArrowRight size={16} />
        </Link>
      </Button>
    </div>
  );
}
export function Account({
  initialMode,
  initialTab = "orders",
  pageMedia = defaultAccountPageMedia(),
}: {
  initialMode?: "login" | "register" | "forgot" | "reset";
  pageMedia?: AccountPageMedia;
  initialTab?: string;
} = {}) {
  const tr = useTranslate();
  const s = useStore(),
    params = useSearchParams(),
    router = useRouter();
  const [mode, setMode] = useState<"login" | "register" | "forgot" | "reset">(
      initialMode || (params.has("reset") ? "reset" : "login"),
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(
      params.get("error")
        ? tr(
            "This confirmation link could not be verified. Request a fresh link and try again.",
          )
        : "",
    ),
    [message, setMessage] = useState(
      params.has("updated")
        ? tr("Your password has been changed. Please sign in.")
        : "",
    );
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const f = Object.fromEntries(new FormData(e.currentTarget));
    try {
      if (mode === "reset") {
        await api("auth/reset", f);
        await s.refresh();
        setMessage(tr("Your password has been changed. Please sign in."));
        setMode("login");
        router.replace("/login?updated=1");
      } else if (mode === "forgot") {
        const r = await api("auth/forgot", f);
        setMessage(r.message);
      } else {
        const result = await api(`auth/${mode}`, f);
        if (result.requiresConfirmation) {
          setMessage(result.message);
          setMode("login");
          return;
        }
        await s.refresh();
        router.replace(safeNext(params.get("next")));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (s.user && mode !== "reset")
    return <AccountDashboard initialTab={initialTab} />;
  return (
    <div
      className={
        pageMedia.image ? "auth-page" : "auth-page auth-page-without-image"
      }
    >
      {pageMedia.image && (
        <div className="auth-image">
          <Image
            src={pageMedia.image}
            alt={pageMedia.alt}
            fill
            sizes="(max-width: 760px) 100vw, 50vw"
          />
        </div>
      )}
      <div className="auth-content">
        <span className="eyebrow">{tr("YOUR GPM WORLD")}</span>
        <h1>
          {tr(
            mode === "register"
              ? "A new chapter."
              : mode === "forgot" || mode === "reset"
                ? "Let’s get you back."
                : "Sign in or register",
          )}
        </h1>
        <p>
          {tr(
            mode === "register"
              ? "Keep your favourites, follow your orders, and feel at home."
              : mode === "forgot"
                ? "We’ll send a link to reset your password."
                : mode === "reset"
                  ? "Choose a new password for your account."
                  : "Your favourite pieces and your next journeys, all in one place.",
          )}
        </p>
        <LocalizedForm onSubmit={submit}>
          {tr(
            mode === "register" && (
              <Field
                label={tr("Your name")}
                name="name"
                autoComplete="name"
                minLength={2}
              />
            ),
          )}
          {tr(" ")}
          {tr(
            mode !== "reset" && (
              <Field
                label={tr("Email address")}
                name="email"
                type="email"
                autoComplete="email"
              />
            ),
          )}
          {tr(
            mode !== "forgot" && (
              <Field
                label={tr("Password")}
                name="password"
                type="password"
                minLength={mode === "login" ? 1 : 10}
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
              />
            ),
          )}
          {tr(" ")}
          {tr(
            mode === "register" && (
              <p className="small muted">
                {tr(
                  "Use at least 10 characters. By registering, you agree to our",
                )}
                {tr(" ")}
                <Link href="/terms">{tr("terms")}</Link> {tr("and")}
                {tr(" ")}
                <Link href="/privacy">{tr("privacy policy")}</Link>.
              </p>
            ),
          )}
          {tr(
            error && (
              <p className="form-error" role="alert">
                {tr(error)}
              </p>
            ),
          )}
          {tr(
            message && (
              <p className="form-success" role="status">
                {tr(message)}
              </p>
            ),
          )}
          <Button type="submit" className="full" disabled={busy}>
            {tr(
              busy
                ? "One moment…"
                : mode === "register"
                  ? "Create your account"
                  : mode === "forgot"
                    ? "Send reset link"
                    : mode === "reset"
                      ? "Save new password"
                      : "Sign in",
            )}
            <ArrowRight size={16} />
          </Button>
        </LocalizedForm>
        <div className="auth-links">
          {tr(
            mode === "login" && (
              <button
                onClick={() => {
                  setMode("forgot");
                  setError("");
                }}
              >
                {tr("Forgot your password?")}{" "}
              </button>
            ),
          )}
          <button
            onClick={() => {
              setMode(mode === "login" ? "register" : "login");
              setError("");
              setMessage("");
            }}
          >
            {tr(
              mode === "login"
                ? "New here? Create an account"
                : "Already with us? Sign in",
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
function AccountDashboard({ initialTab = "orders" }: { initialTab?: string }) {
  const tr = useTranslate();
  const s = useStore();
  const { data, error, loading, reload } = useRemote<any>("account");
  const [tab, setTab] = useState(initialTab);
  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} retry={reload} />;
  return (
    <div className="wrap page-space">
      <div className="page-title">
        <span className="eyebrow">{tr("YOUR GPM WORLD")}</span>
        <h1>{s.user?.name}.</h1>
      </div>
      <div className="account-layout">
        <aside className="account-nav">
          {tr(
            [
              ["orders", "Your orders", Package],
              ["profile", "Your details", UserRound],
              ["addresses", "Saved addresses", MapPin],
            ].map(([key, label, Icon]) => {
              const I = Icon as typeof Package;
              return (
                <button
                  key={key as string}
                  className={tab === key ? "active" : ""}
                  onClick={() => setTab(key as string)}
                >
                  <I size={17} />
                  {tr(label as string)}
                </button>
              );
            }),
          )}
          <Link href="/wishlist">
            <Heart size={17} />
            {tr("Your wishlist")}{" "}
          </Link>
          {tr(
            s.user?.role === "ADMIN" && (
              <Link href="/admin">
                {tr("Open the studio")} <ArrowRight size={16} />
              </Link>
            ),
          )}
          <button
            onClick={async () => {
              await api("auth/logout", {});
              await s.refresh();
            }}
          >
            <LogOut size={17} />
            {tr("Sign out")}{" "}
          </button>
        </aside>
        <div className="account-content">
          {tr(
            tab === "orders" && (
              <>
                <h2>{tr("Your journeys with GPM")}</h2>
                {tr(
                  !data.orders.length ? (
                    <div className="empty-state">
                      <Package size={35} strokeWidth={1} />
                      <h3>{tr("Your first chapter is waiting.")}</h3>
                      <p>{tr("Your orders will appear here.")}</p>
                      <Button asChild>
                        <Link href="/shop">{tr("Explore the collection")}</Link>
                      </Button>
                    </div>
                  ) : (
                    data.orders.map((o: Order) => (
                      <Link
                        className="order-list-item"
                        key={o.id}
                        href={`/order/${o.id}`}
                      >
                        <div>
                          <strong>{tr(o.number)}</strong>
                          <small>
                            {tr(
                              new Date(o.createdAt).toLocaleDateString(
                                tr.locale,
                              ),
                            )}
                          </small>
                        </div>
                        <span>
                          {tr(o.status.replaceAll("_", " ").toLowerCase())}
                        </span>
                        <strong>
                          {tr(money(o.total, o.currency, tr.locale))}
                        </strong>
                        <ArrowRight size={16} />
                      </Link>
                    ))
                  ),
                )}
              </>
            ),
          )}
          {tr(
            tab === "profile" && (
              <LocalizedForm
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api(
                      "account",
                      { name: new FormData(e.currentTarget).get("name") },
                      "PATCH",
                    );
                    await s.refresh();
                    s.toast(tr("Your details are saved."));
                  } catch (e) {
                    s.toast((e as Error).message);
                  }
                }}
              >
                <h2>{tr("The details that make it yours")}</h2>
                <Field
                  label={tr("Full name")}
                  name="name"
                  defaultValue={s.user?.name}
                />
                <label className="field">
                  {tr("Email address")}{" "}
                  <input value={s.user?.email || ""} readOnly />
                </label>
                <PrivacyNotice />
                <Button type="submit">{tr("Save your details")}</Button>
              </LocalizedForm>
            ),
          )}
          {tr(
            tab === "addresses" && (
              <>
                <h2>{tr("A place to come home to")}</h2>
                <div className="saved-addresses">
                  {tr(
                    data.addresses.map((a: any) => (
                      <div className="saved-address" key={a.id}>
                        <strong>{a.name}</strong>
                        <p>
                          {tr(a.line1)}
                          <br />
                          {tr(a.city)}, {tr(a.postalCode)}
                          <br />
                          {tr(a.country)} · {tr(a.phone)}
                        </p>
                        <button
                          className="text-link"
                          onClick={async () => {
                            await api(`addresses/${a.id}`, {}, "DELETE");
                            reload();
                          }}
                        >
                          {tr("Remove address")}{" "}
                        </button>
                      </div>
                    )),
                  )}
                </div>
                <AddressForm onSave={reload} />
              </>
            ),
          )}
        </div>
      </div>
    </div>
  );
}
export function AddressForm({ onSave }: { onSave: () => void }) {
  const tr = useTranslate();
  const s = useStore();
  return (
    <LocalizedForm
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        try {
          await api("addresses", Object.fromEntries(new FormData(form)));
          form.reset();
          onSave();
          s.toast(tr("Address saved."));
        } catch (e) {
          s.toast((e as Error).message);
        }
      }}
    >
      <h3>{tr("Add an address")}</h3>
      <Field label={tr("Full name")} name="name" />
      <Field label={tr("Street address")} name="line1" />
      <div className="form-row">
        <Field label={tr("City")} name="city" />
        <Field label={tr("Postal code")} name="postalCode" />
      </div>
      <div className="form-row">
        <label className="field">
          {tr("Country")}{" "}
          <select name="country">
            <option value={DELIVERY_COUNTRY}>{tr("Moldova")}</option>
          </select>
        </label>
        <Field label={tr("Phone")} name="phone" type="tel" />
      </div>
      <PrivacyNotice />
      <Button type="submit">{tr("Save address")}</Button>
    </LocalizedForm>
  );
}
export function Wishlist() {
  const tr = useTranslate();
  const s = useStore();
  const { data, error, loading, reload } = useRemote<
    { id: string; product: Product }[]
  >(s.user ? "wishlist" : null);
  if (!s.user)
    return (
      <div className="wrap empty-state">
        <Heart size={38} strokeWidth={1} />
        <h1>{tr("Keep the pieces you love.")}</h1>
        <p>{tr("Sign in to make a little room for your favourites.")}</p>
        <Button asChild>
          <Link href="/account?next=/wishlist">
            {tr("Sign in")} <ArrowRight size={16} />
          </Link>
        </Button>
      </div>
    );
  return (
    <div className="wrap page-space">
      <div className="page-title">
        <span className="eyebrow">{tr("A LITTLE SOMETHING FOR LATER")}</span>
        <h1>{tr("Your favourites.")}</h1>
      </div>
      {tr(
        loading ? (
          <Loading />
        ) : error ? (
          <ErrorState message={error} retry={reload} />
        ) : data?.length ? (
          <div className="product-grid">
            {tr(
              data.map((i) => (
                <div key={i.id}>
                  <ProductCard product={i.product} />
                  <button
                    className="text-link"
                    onClick={async () => {
                      await api("wishlist", { productId: i.product.id });
                      reload();
                    }}
                  >
                    {tr("Remove from favourites")}{" "}
                  </button>
                </div>
              )),
            )}
          </div>
        ) : (
          <div className="empty-state">
            <Heart size={35} strokeWidth={1} />
            <h2>{tr("Something will catch your eye.")}</h2>
            <p>{tr("Save it here when it does.")}</p>
            <Button asChild>
              <Link href="/shop">{tr("Explore the collection")}</Link>
            </Button>
          </div>
        ),
      )}
    </div>
  );
}
