"use client";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { Cart, User } from "@/lib/types";
import { messages, type Locale } from "@/lib/i18n";
import { translate } from "@/lib/localization";
import { money } from "@/lib/utils";
import { STORE_CURRENCY } from "@/lib/store-config";
import {
  defaultDeliverySettings,
  resolveDeliveryOptions,
  type DeliverySettings,
  type DeliveryOptions,
} from "@/lib/delivery-settings";
const requestFailed = "Something went wrong. Please try again.";

class StoreApiError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

export async function api<T = any>(
  path: string,
  data?: unknown,
  method = data ? "POST" : "GET",
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/store/${path}`, {
      method,
      credentials: "same-origin",
      headers: data ? { "Content-Type": "application/json" } : {},
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
  } catch {
    throw new StoreApiError(requestFailed, true);
  }
  const retryable = response.status >= 500 && response.status < 600;
  let json;
  try {
    json = await response.json();
  } catch {
    throw new StoreApiError(requestFailed, response.ok || retryable);
  }
  if (!response.ok) {
    const message =
      typeof json?.error === "string" ? json.error : requestFailed;
    throw new StoreApiError(message, retryable);
  }
  return json;
}
type Config = {
  cardEnabled: boolean;
  codEnabled: boolean;
  development: boolean;
  currency: "MDL";
  countries: string[];
  deliverySettings: DeliverySettings;
  deliveryNow: number;
};
type Store = {
  initialLocale: Locale;
  initialCurrency: string;
  user: User | null;
  cart: Cart | null;
  refresh: () => Promise<void>;
  add: (variantId: string, quantity?: number) => Promise<void>;
  quantity: (variantId: string, quantity: number) => Promise<void>;
  toast: (text: string) => void;
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: typeof messages.en;
  currency: string;
  setCurrency: (s: string) => void;
  price: (cents: number) => string;
  config: Config | null;
  deliveryOptions: DeliveryOptions;
  deliverySettings: DeliverySettings;
  setDeliverySettings: (settings: DeliverySettings) => void;
};
const Context = createContext<Store | null>(null);
function subscribePreferences(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener("gpm-preferences", listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener("gpm-preferences", listener);
  };
}
export function StoreProvider({
  children,
  initialLocale = "en",
  initialDeliverySettings = defaultDeliverySettings(),
  initialDeliveryNow,
}: {
  children: ReactNode;
  initialLocale?: Locale;
  initialCurrency?: string;
  initialDeliverySettings?: DeliverySettings;
  initialDeliveryNow?: number;
}) {
  const [deliverySettings, setDeliverySettings] = useState(
    initialDeliverySettings,
  );
  const [deliveryNow, setDeliveryNow] = useState(
    () => initialDeliveryNow ?? Date.now(),
  );
  const [user, setUser] = useState<User | null>(null),
    [cart, setCart] = useState<Cart | null>(null),
    [notice, setNotice] = useState(""),
    [config, setConfig] = useState<Config | null>(null);
  const refresh = useCallback(async () => {
    const [u, c, nextConfig] = await Promise.all([
      api<User | null>("auth/me"),
      api<Cart>("cart"),
      api<Config>("config"),
    ]);
    setUser(u);
    setCart(c);
    setConfig(nextConfig);
    if (nextConfig.deliverySettings)
      setDeliverySettings(nextConfig.deliverySettings);
    setDeliveryNow(nextConfig.deliveryNow || Date.now());
  }, []);
  useEffect(() => {
    let active = true;
    const update = () => {
      api<Config>("config")
        .then((value) => {
          if (!active) return;
          setConfig(value);
          if (value.deliverySettings)
            setDeliverySettings(value.deliverySettings);
          setDeliveryNow(value.deliveryNow || Date.now());
        })
        .catch(() => {});
    };
    const timer = window.setInterval(update, 60000);
    window.addEventListener("focus", update);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);
  useEffect(() => {
    let active = true;
    Promise.all([api<User | null>("auth/me"), api<Cart>("cart")])
      .then(([u, c]) => {
        if (active) {
          setUser(u);
          setCart(c);
        }
      })
      .catch(() => {});
    api<Config>("config")
      .then((value) => {
        if (active) {
          setConfig(value);
          if (value.deliverySettings)
            setDeliverySettings(value.deliverySettings);
          setDeliveryNow(value.deliveryNow || Date.now());
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(id);
  }, [notice]);
  const locale = useSyncExternalStore(
    subscribePreferences,
    () => {
      const value = localStorage.getItem("gpm-locale");
      return value === "ru" || value === "ro" || value === "en"
        ? value
        : initialLocale;
    },
    () => initialLocale,
  );
  const currency = STORE_CURRENCY;
  useEffect(() => {
    document.documentElement.lang = locale;
    // A fixed currency needs no persistent preference. Language is saved only on explicit selection.
    localStorage.removeItem("gpm-currency");
    if (
      document.cookie
        .split(";")
        .some((c) => c.trim().startsWith("gpm_currency="))
    )
      document.cookie = "gpm_currency=; Path=/; Max-Age=0; SameSite=Lax";
  }, [locale]);
  const setLocale = (l: Locale) => {
    localStorage.setItem("gpm-locale", l);
    document.cookie = `gpm_locale=${l}; Path=/; Max-Age=31536000; SameSite=Lax`;
    window.dispatchEvent(new Event("gpm-preferences"));
  };
  const setCurrency = (_c: string) => {
    localStorage.removeItem("gpm-currency");
    window.dispatchEvent(new Event("gpm-preferences"));
  };
  const add = async (variantId: string, quantity = 1) => {
    try {
      const c = await api<Cart>("cart", { variantId, quantity });
      setCart(c);
      setNotice("Added to your bag.");
    } catch (e) {
      setNotice((e as Error).message);
      throw e;
    }
  };
  const quantity = async (variantId: string, q: number) => {
    try {
      setCart(await api<Cart>("cart", { variantId, quantity: q }, "PATCH"));
    } catch (e) {
      setNotice((e as Error).message);
    }
  };
  const price = (c: number) => money(c, STORE_CURRENCY, locale);
  return (
    <Context.Provider
      value={{
        initialLocale,
        initialCurrency: STORE_CURRENCY,
        user,
        cart,
        refresh,
        add,
        quantity,
        toast: setNotice,
        locale,
        setLocale,
        t: messages[locale],
        currency,
        setCurrency,
        price,
        config,
        deliverySettings,
        setDeliverySettings,
        deliveryOptions: resolveDeliveryOptions(
          deliverySettings,
          new Date(deliveryNow),
        ),
      }}
    >
      {children}
      <div
        className={`toast ${notice ? "visible" : ""}`}
        role="status"
        aria-live="polite"
      >
        {translate(locale, notice)}
      </div>
    </Context.Provider>
  );
}
const subscribeHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;
export function useLocale(): Locale {
  const ctx = useContext(Context);
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    clientSnapshot,
    serverSnapshot,
  );
  return ctx ? (hydrated ? ctx.locale : ctx.initialLocale) : "en";
}
export const useStore = () => {
  const ctx = useContext(Context);
  // Each consumer retains its server snapshot until its own boundary hydrates.
  // A provider effect can otherwise update locale before a deferred Header hydrates.
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    clientSnapshot,
    serverSnapshot,
  );
  if (!ctx) throw new Error("Missing store provider");
  if (hydrated) return ctx;
  return {
    ...ctx,
    user: null,
    cart: null,
    config: null,
    locale: ctx.initialLocale,
    currency: ctx.initialCurrency,
    t: messages[ctx.initialLocale],
    price: (cents: number) =>
      money(cents, ctx.initialCurrency, ctx.initialLocale),
  };
};
export function useRemote<T>(path: string | null, retryTransient = false) {
  const [version, setVersion] = useState(0);
  const key = `${path}:${version}`;
  const [result, setResult] = useState<{
    key: string;
    data: T | null;
    error: string;
  }>({ key: "", data: null, error: "" });
  useEffect(() => {
    if (!path) return;
    const remotePath = path;
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    async function load(allowRetry: boolean) {
      try {
        const data = await api<T>(remotePath);
        if (active) setResult({ key, data, error: "" });
      } catch (error) {
        if (!active) return;
        if (allowRetry && error instanceof StoreApiError && error.retryable) {
          retryTimer = setTimeout(() => void load(false), 650);
          return;
        }
        setResult({
          key,
          data: null,
          error: error instanceof Error ? error.message : requestFailed,
        });
      }
    }
    void load(retryTransient);
    return () => {
      active = false;
      clearTimeout(retryTimer);
    };
  }, [path, key, retryTransient]);
  return {
    data: path ? result.data : null,
    error: result.key === key ? result.error : "",
    loading: !!path && result.key !== key,
    reload: () => setVersion((v) => v + 1),
  };
}
