import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
  translate,
  dictionaries,
  hasTranslation,
} from "../../src/lib/localization";
import { money } from "../../src/lib/utils";
import { StoreProvider } from "../../src/components/store-provider";
import { LocalizedForm, useTranslate } from "../../src/components/localization";
import inventory from "../../scripts/localization/used-static.json";
const invariant = new Set([
  "GPM",
  "GPM /",
  "gpm",
  "EN",
  "RO",
  "RU",
  "EUR €",
  "MDL L",
  "SKU",
]);
vi.mock("../../src/lib/db", () => ({ db: {} }));
describe("complete localization catalog", () => {
  it("covers every inventoried static user-facing string with both languages", () => {
    expect(
      inventory.filter((k) => !invariant.has(k) && !hasTranslation(k)),
    ).toEqual([]);
    expect(Object.keys(dictionaries.ro).sort()).toEqual(
      Object.keys(dictionaries.ru).sort(),
    );
  });
  for (const locale of ["ro", "ru"] as const) {
    it(`${locale} never translates already localized copy a second time`, () => {
      for (const value of Object.values(dictionaries[locale]))
        expect(translate(locale, value), value).toBe(value);
      expect(translate("ro", "Code")).toBe("Cod");
      expect(translate("ro", "Cod")).toBe("Cod");
      expect(translate("ro", "cod")).toBe("Plată la livrare");
      expect(translate("ru", "CUSTOMER")).toBe("Покупатель");
    });
    it(`${locale} retains all interpolation slots and has no empty translation`, () => {
      for (const [key, value] of Object.entries(dictionaries[locale])) {
        expect(value.trim(), key).not.toBe("");
        const slots = (s: string) =>
          [...s.matchAll(/\{\d+\}/g)].map((x) => x[0]).sort();
        expect(slots(value), key).toEqual(slots(key));
      }
    });
    it(`${locale} translates complete product descriptions and nested parameters`, () => {
      const text =
        "The Milano Tote is made for the journeys that make up your everyday. A considered silhouette, thoughtfully arranged interior and enduring full-grain leather bring ease to every departure. Finished with understated hardware and room for what matters.";
      const result = translate(locale, text);
      expect(result).not.toContain("is made for");
      expect(result).not.toContain("full-grain leather");
      expect(translate(locale, "Select Burgundy, Compact")).toBe(
        locale === "ro"
          ? "Selectează Vișiniu, Compact"
          : "Выбрать Бордовый, Компактный",
      );
      expect(translate(locale, "REFUND_PENDING")).not.toContain("PENDING");
      expect(translate(locale, "32 × 24 × 14 cm")).toContain(
        locale === "ru" ? "см" : "cm",
      );
    });
    it(`${locale} formats currencies and preserves React nodes, codes and data`, () => {
      expect(money(123456, "EUR", locale)).toBe(
        new Intl.NumberFormat(locale === "ro" ? "ro-RO" : "ru-RU", {
          style: "currency",
          currency: "EUR",
        }).format(1234.56),
      );
      const node = <strong>GPM</strong>;
      expect(translate(locale, node)).toBe(node);
      expect(translate(locale, "customer@example.test")).toBe(
        "customer@example.test",
      );
      expect(translate(locale, "GPM-SKU-01")).toBe("GPM-SKU-01");
      expect(
        translate(locale, "Invalid input: expected string, received undefined"),
      ).toBe(dictionaries[locale]["Please check your details."]);
    });
  }
  it("English is unchanged and translated arrays retain their structure", () => {
    expect(translate("en", "New arrival")).toBe("New arrival");
    expect(translate("ru", ["Home", 123, null])).toEqual([
      "Главная",
      123,
      null,
    ]);
  });
  it("localized native validation clears after input and language text follows the store", async () => {
    localStorage.setItem("gpm-locale", "ro");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({ items: [] }) })),
    );
    function Form() {
      const tr = useTranslate();
      return (
        <LocalizedForm>
          <input aria-label={tr("Full name")} required />
          <button>{tr("Save")}</button>
        </LocalizedForm>
      );
    }
    render(
      <StoreProvider>
        <Form />
      </StoreProvider>,
    );
    const input = await screen.findByRole("textbox", { name: "Nume complet" });
    fireEvent.invalid(input);
    expect((input as HTMLInputElement).validationMessage).toBe(
      "Completează acest câmp.",
    );
    fireEvent.input(input, { target: { value: "Ana" } });
    expect((input as HTMLInputElement).validationMessage).toBe("");
    await waitFor(() =>
      expect(screen.getByRole("button")).toHaveTextContent("Salvează"),
    );
  });
});
