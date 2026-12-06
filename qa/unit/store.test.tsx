import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
  StoreProvider,
  useStore,
  useRemote,
  api,
} from "../../src/components/store-provider";
import { Button } from "../../src/components/ui/button";
import ErrorPage from "../../src/app/error";
import { safeNext } from "../../src/lib/supabase/config";
import { calculateTotals } from "../../src/lib/pricing";
import { quote } from "../../src/lib/commerce";
import {
  catalogQuerySchema,
  checkoutSchema,
  productSchema,
} from "../../src/lib/validation";
import { localIntegrationEndpoint } from "../../src/lib/integration-endpoint";
vi.mock("../../src/lib/db", () => ({ db: {} }));
const response = (data: unknown, ok = true) =>
  Promise.resolve({ ok, json: async () => data } as Response);
beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      response(
        url.includes("auth/me")
          ? null
          : url.includes("config")
            ? { mdlRate: 19.4 }
            : { items: [] },
      ),
    ),
  );
});
function Preferences() {
  const s = useStore();
  return (
    <>
      <span data-testid="locale">{s.t.search}</span>
      <span data-testid="price">{s.price(10000)}</span>
      <Button onClick={() => s.setLocale("ru")}>Russian</Button>
      <Button onClick={() => s.setCurrency("MDL")}>MDL</Button>
      <Button onClick={() => s.setCurrency("EUR")}>EUR</Button>
    </>
  );
}
describe("preferences and API states", () => {
  it("error boundary retry invokes the supplied reset", () => {
    const reset = vi.fn();
    render(<ErrorPage reset={reset} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledOnce();
  });
  it("ignores legacy EUR preferences and keeps native MDL", async () => {
    localStorage.setItem("gpm-currency", "EUR");
    render(
      <StoreProvider initialCurrency="MDL">
        <Preferences />
      </StoreProvider>,
    );
    fireEvent.click(screen.getByText("EUR"));
    await waitFor(() =>
      expect(screen.getByTestId("price").textContent).toBe(
        new Intl.NumberFormat("en-IE", {
          style: "currency",
          currency: "MDL",
        }).format(100),
      ),
    );
  });
  it("uses the persisted locale and changes currency without lost preferences", async () => {
    localStorage.setItem("gpm-locale", "ro");
    render(
      <StoreProvider>
        <Preferences />
      </StoreProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("locale")).toHaveTextContent("Caută"),
    );
    fireEvent.click(screen.getByText("Russian"));
    expect(screen.getByTestId("locale")).toHaveTextContent("Поиск");
    fireEvent.click(screen.getByText("MDL"));
    expect(screen.getByTestId("price").textContent).toBe(
      new Intl.NumberFormat("ru-RU", {
        style: "currency",
        currency: "MDL",
      }).format(100),
    );
    expect(localStorage.getItem("gpm-locale")).toBe("ru");
  });
  it("throws a useful API error instead of reporting success", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => response({ error: "Out of stock" }, false)),
    );
    await expect(api("cart", { quantity: 1 })).rejects.toThrow("Out of stock");
  });
  it("retries a catalog read after an HTML gateway error", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response("<h1>Worker exceeded resource limits</h1>", {
          status: 503,
        }),
      )
      .mockImplementation(() => response({ value: "Catalog recovered" }));
    vi.stubGlobal("fetch", fetch);
    function CatalogRequest() {
      const result = useRemote<{ value: string }>("products?", true);
      return <span>{result.error || result.data?.value || "Loading"}</span>;
    }
    render(<CatalogRequest />);
    await screen.findByText("Catalog recovered", {}, { timeout: 2500 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("preserves a safe message and performs no retry for writes", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(new Response("<h1>Unavailable</h1>", { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    await expect(api("cart", { quantity: 1 })).rejects.toThrow(
      "Something went wrong. Please try again.",
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("useRemote exposes a failed request and retries successfully", async () => {
    let fail = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        response(
          fail ? { error: "Temporary failure" } : { value: "Ready" },
          !fail,
        ),
      ),
    );
    function Remote() {
      const r = useRemote<{ value: string }>("items");
      return (
        <>
          <span>{r.loading ? "Loading" : r.error || r.data?.value}</span>
          <button
            onClick={() => {
              fail = false;
              r.reload();
            }}
          >
            Retry
          </button>
        </>
      );
    }
    render(<Remote />);
    await screen.findByText("Temporary failure");
    fireEvent.click(screen.getByText("Retry"));
    await screen.findByText("Ready");
  });
  it("useRemote ignores obsolete responses after path changes", async () => {
    let resolveOld: (v: unknown) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.includes("old")
          ? new Promise((resolve) => {
              resolveOld = resolve;
            })
          : response({ value: "New" }),
      ),
    );
    function Remote({ path }: { path: string }) {
      const r = useRemote<{ value: string }>(path);
      return <span>{r.data?.value || "Loading"}</span>;
    }
    const r = render(<Remote path="old" />);
    r.rerender(<Remote path="new" />);
    await screen.findByText("New");
    resolveOld({ ok: true, json: async () => ({ value: "Old" }) });
    await Promise.resolve();
    expect(screen.getByText("New")).toBeInTheDocument();
  });
  it("Button preserves keyboard semantics and disabled behavior", () => {
    const click = vi.fn();
    render(
      <Button disabled onClick={click}>
        Save
      </Button>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(click).not.toHaveBeenCalled();
    expect(screen.getByRole("button")).toBeDisabled();
  });
});
describe("validation and financial boundaries", () => {
  for (const bad of [
    "//evil.example",
    "https://evil.example",
    "/\\evil.example",
    "/x\ny",
  ])
    it(`rejects unsafe return path ${JSON.stringify(bad)}`, () =>
      expect(safeNext(bad)).toBe("/account"));
  it("permits internal nested return paths", () =>
    expect(safeNext("/account/orders?year=2026")).toBe(
      "/account/orders?year=2026",
    ));
  it("keeps discounts and MDL totals in integer minor units", () => {
    for (const currency of ["MDL"])
      for (const subtotal of [1, 4999, 14999, 15000, 15001, 999999])
        for (const delivery of ["standard", "express"])
          for (const percent of [0, 10, 33, 90]) {
            const q = quote(subtotal, delivery, percent, currency);
            expect(q.total).toBe(q.subtotal + q.shipping - q.discount);
            expect(Number.isInteger(q.total)).toBe(true);
            expect(q.total).toBeGreaterThanOrEqual(0);
          }
  });
  for (const query of [
    { page: 1.5 },
    { page: -1 },
    { page: 101 },
    { max: "NaN" },
    { min: 200, max: 100 },
  ])
    it(`rejects invalid catalog parameters ${JSON.stringify(query)}`, () =>
      expect(catalogQuerySchema.safeParse(query).success).toBe(false));
  it("retains the zero price ceiling", () =>
    expect(catalogQuerySchema.parse({ max: 0 }).max).toBe(0));
  it("rejects malformed checkout instead of trusting submitted prices", () =>
    expect(
      checkoutSchema.safeParse({ total: 1, email: "invalid" }).success,
    ).toBe(false));
  it("does not allow external or credential-bearing integration overrides", () => {
    for (const url of [
      "https://evil.example",
      "http://localhost@evil.example",
      "file:///tmp",
      "http://127.0.0.1/path",
    ])
      expect(() => localIntegrationEndpoint(url, true)).toThrow();
    expect(() =>
      localIntegrationEndpoint("http://127.0.0.1:3911", false),
    ).toThrow();
    expect(
      localIntegrationEndpoint("http://127.0.0.1:3911", true)?.hostname,
    ).toBe("127.0.0.1");
  });
});

it("sums native MDL unit prices without conversion", () => {
  const q = calculateTotals([{ price: 9999, quantity: 2 }], "standard", 10, 1);
  expect(q.subtotal).toBe(19998);
  expect(q.total).toBe(q.subtotal + q.shipping - q.discount);
});
