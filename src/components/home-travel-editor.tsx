"use client";

import Image from "next/image";
import { useState } from "react";
import { ImagePlus } from "lucide-react";
import {
  defaultHomeTravel,
  homeTravelSchema,
  type HomeTravel,
  type LegacyTravel,
} from "@/lib/home-travel";
import { isStoreCategory } from "@/lib/navigation";
import type { Locale } from "@/lib/i18n";
import type { Category, Product } from "@/lib/types";
import { productText } from "@/lib/product-text";
import { LocalizedForm, useTranslate } from "./localization";
import { api, useStore } from "./store-provider";
import { Button } from "./ui/button";

const languages = [
  ["ru", "Русский"],
  ["ro", "Română"],
  ["en", "English"],
] as const;
const fields = [
  ["eyebrow", "Text above the heading", 120, false],
  ["title", "Editorial heading", 120, true],
  ["description", "Supporting text", 600, false],
  ["button", "Button text", 100, true],
  ["photoAlt", "Image description (alt text)", 180, false],
] as const;

export function HomeTravelEditor({
  value,
  banner,
  products,
  categories,
  onSaved,
}: {
  value: unknown;
  banner?: LegacyTravel;
  products: Product[];
  categories: Category[];
  onSaved: () => void;
}) {
  const tr = useTranslate();
  const { toast } = useStore();
  const [travel, setTravel] = useState<HomeTravel>(
    () => homeTravelSchema.safeParse(value).data ?? defaultHomeTravel(banner),
  );
  const [locale, setLocale] = useState<Locale>(tr.locale);
  const [busy, setBusy] = useState<"upload" | "save" | null>(null);
  const [error, setError] = useState("");

  const destinations = [
    { href: "/shop", label: tr("Shop all") },
    { href: "/about", label: tr("About GPM") },
    ...categories.filter(isStoreCategory).map((category) => ({
      href: "/shop?category=" + category.slug,
      label: productText(category, locale, "name"),
    })),
    ...products
      .filter((product) => product.active)
      .map((product) => ({
        href: "/product/" + product.slug,
        label: productText(product, locale, "name"),
      })),
  ];

  async function upload(file: File) {
    setBusy("upload");
    setError("");
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/api/store/admin/upload", {
        method: "POST",
        body,
      });
      const result = await response.json();
      if (!response.ok || typeof result.secure_url !== "string")
        throw new Error(result.error || "Image upload failed");
      setTravel((current) => ({ ...current, image: result.secure_url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image upload failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <LocalizedForm
      className="admin-form home-travel-editor"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const missing = languages.find(
          ([code]) =>
            !travel.text[code].title.trim() || !travel.text[code].button.trim(),
        );
        if (missing) {
          setLocale(missing[0]);
          setError("Fill in the required fields.");
          return;
        }
        if (!homeTravelSchema.safeParse(travel).success) {
          setError("Choose a page within this store.");
          return;
        }
        setBusy("save");
        setError("");
        try {
          const saved = await api<HomeTravel>(
            "admin/home-travel",
            travel,
            "PUT",
          );
          setTravel(saved);
          toast(tr("Saved to your store."));
          onSaved();
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : "Something went wrong. Please try again.",
          );
        } finally {
          setBusy(null);
        }
      }}
    >
      <h2>{tr("Travel collection block")}</h2>
      <div className="home-hero-preview">
        <Image
          src={travel.image}
          alt={travel.text[locale].photoAlt}
          width={180}
          height={180}
          unoptimized
        />
        <label className="editor-upload">
          <ImagePlus size={18} aria-hidden="true" />
          {tr(busy === "upload" ? "Uploading photos…" : "Replace travel photo")}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={!!busy}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void upload(file);
            }}
          />
        </label>
      </div>
      <fieldset disabled={!!busy}>
        <legend className="sr-only">{tr("Travel collection block")}</legend>
        <div
          className="editor-languages"
          role="group"
          aria-label={tr("Language")}
        >
          {languages.map(([code, label]) => (
            <button
              key={code}
              type="button"
              aria-pressed={locale === code}
              lang={code}
              onClick={() => setLocale(code)}
            >
              {label}
            </button>
          ))}
        </div>
        {fields.map(([key, label, maxLength, required]) => {
          const props = {
            name: key,
            lang: locale,
            maxLength,
            required,
            value: travel.text[locale][key],
            onChange: (
              event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
            ) => {
              const value = event.target.value;
              setTravel((current) => ({
                ...current,
                text: {
                  ...current.text,
                  [locale]: { ...current.text[locale], [key]: value },
                },
              }));
            },
          };
          return (
            <label className="field" key={key}>
              <span>{tr(label)}</span>
              {key === "description" || key === "title" ? (
                <textarea {...props} rows={key === "description" ? 3 : 2} />
              ) : (
                <input {...props} />
              )}
            </label>
          );
        })}
        <label className="field">
          <span>{tr("Button destination")}</span>
          <select
            value={travel.href}
            onChange={(event) =>
              setTravel((current) => ({ ...current, href: event.target.value }))
            }
          >
            {destinations.map((destination) => (
              <option key={destination.href} value={destination.href}>
                {destination.label}
              </option>
            ))}
            {!destinations.some(
              (destination) => destination.href === travel.href,
            ) && <option value={travel.href}>{travel.href}</option>}
          </select>
        </label>
        <label className="field">
          <span>{tr("Destination path")}</span>
          <input
            name="href"
            type="text"
            required
            maxLength={2048}
            value={travel.href}
            onChange={(event) =>
              setTravel((current) => ({ ...current, href: event.target.value }))
            }
          />
        </label>
        <label className="check-label">
          <input
            type="checkbox"
            checked={travel.active}
            onChange={(event) =>
              setTravel((current) => ({
                ...current,
                active: event.target.checked,
              }))
            }
          />
          {tr("Show on homepage")}
        </label>
      </fieldset>
      {error && (
        <p role="alert" className="form-error">
          {tr(error)}
        </p>
      )}
      <Button type="submit" disabled={!!busy}>
        {tr(busy === "save" ? "Saving…" : "Save homepage banner")}
      </Button>
    </LocalizedForm>
  );
}
