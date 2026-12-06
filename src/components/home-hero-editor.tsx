"use client";

import Image from "next/image";
import { useState } from "react";
import { ImagePlus } from "lucide-react";
import {
  defaultHomeHero,
  homeHeroSchema,
  type HomeHero,
} from "@/lib/home-hero";
import type { Locale } from "@/lib/i18n";
import type { Product } from "@/lib/types";
import { productText } from "@/lib/product-text";
import { LocalizedForm, useTranslate } from "./localization";
import { useStore, api } from "./store-provider";
import { Button } from "./ui/button";

const languages = [
  ["ru", "Русский"],
  ["ro", "Română"],
  ["en", "English"],
] as const;

const fields = [
  ["heading", "Main heading", 60, true],
  ["accent", "Second line of the heading", 60, false],
  ["description", "Text next to About GPM", 450, false],
  ["aboutLabel", "About link text", 60, true],
  ["photoTitle", "Title on the photo", 80, true],
  ["photoSubtitle", "Subtitle on the photo", 120, false],
  ["photoAlt", "Image description (alt text)", 180, false],
] as const;

export function HomeHeroEditor({
  value,
  products,
  onSaved,
}: {
  value: unknown;
  products: Product[];
  onSaved: () => void;
}) {
  const tr = useTranslate();
  const { toast } = useStore();
  const [hero, setHero] = useState<HomeHero>(
    () =>
      homeHeroSchema.safeParse(value).data ??
      defaultHomeHero(
        products.find(
          (product) => product.slug === "the-milano-tote" && product.active,
        ),
      ),
  );
  const [locale, setLocale] = useState<Locale>(tr.locale);
  const [busy, setBusy] = useState<"upload" | "save" | null>(null);
  const [error, setError] = useState("");

  async function upload(file: File) {
    setBusy("upload");
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch("/api/store/admin/upload", {
        method: "POST",
        body: form,
      });
      const result = await response.json();
      if (!response.ok || typeof result.secure_url !== "string")
        throw new Error(result.error || "Image upload failed");
      setHero((current) => ({ ...current, image: result.secure_url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image upload failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <LocalizedForm
      className="admin-form home-hero-editor"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const invalid = languages.find(
          ([code]) =>
            !hero.text[code].heading.trim() ||
            !hero.text[code].aboutLabel.trim() ||
            !hero.text[code].photoTitle.trim(),
        );
        if (invalid) {
          setLocale(invalid[0]);
          setError("Fill in the required fields.");
          return;
        }
        setBusy("save");
        setError("");
        try {
          const saved = await api<HomeHero>("admin/home-hero", hero, "PUT");
          setHero(saved);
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
      <h2>{tr("Homepage first screen")}</h2>
      <div className="home-hero-preview">
        <Image
          src={hero.image}
          alt={hero.text[locale].photoAlt}
          width={180}
          height={180}
          unoptimized
        />
        <label className="editor-upload">
          <ImagePlus size={18} aria-hidden="true" />
          {tr(
            busy === "upload" ? "Uploading photos…" : "Replace homepage photo",
          )}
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
        <legend className="sr-only">{tr("Homepage first screen")}</legend>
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
            value: hero.text[locale][key],
            onChange: (
              event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
            ) => {
              const value = event.target.value;
              setHero((current) => ({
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
              {key === "description" ? (
                <textarea {...props} rows={3} />
              ) : (
                <input {...props} />
              )}
            </label>
          );
        })}
        <label className="field">
          <span>{tr("Photo links to")}</span>
          <select
            value={hero.productSlug ?? ""}
            onChange={(event) =>
              setHero((current) => ({
                ...current,
                productSlug: event.target.value || null,
              }))
            }
          >
            <option value="">{tr("Shop all")}</option>
            {products
              .filter((product) => product.active)
              .map((product) => (
                <option value={product.slug} key={product.id}>
                  {productText(product, locale, "name")}
                </option>
              ))}
          </select>
        </label>
      </fieldset>
      {error && (
        <p role="alert" className="form-error">
          {tr(error)}
        </p>
      )}
      <Button type="submit" disabled={!!busy}>
        {tr(busy === "save" ? "Saving…" : "Save first screen")}
      </Button>
    </LocalizedForm>
  );
}
