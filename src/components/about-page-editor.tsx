"use client";
import Image from "next/image";
import { useState, type ChangeEvent } from "react";
import { ImagePlus, ArrowUpRight } from "lucide-react";
import {
  aboutPageSchema,
  defaultAboutPage,
  type AboutPage,
  type AboutText,
} from "@/lib/about-page";
import type { Locale } from "@/lib/i18n";
import type { Product, Category } from "@/lib/types";
import { isStoreCategory } from "@/lib/navigation";
import { productText } from "@/lib/product-text";
import { LocalizedForm, useTranslate } from "./localization";
import { api, useStore } from "./store-provider";
import { Button } from "./ui/button";

const languages = [
  ["ru", "Русский"],
  ["ro", "Română"],
  ["en", "English"],
] as const;
type TextField = Exclude<keyof AboutText, "values">;
type FieldSpec = readonly [TextField, string, number, boolean, boolean];
const main: FieldSpec[] = [
  ["eyebrow", "Text above the heading", 180, false, false],
  ["heading", "Main heading", 180, true, false],
  ["accent", "Highlighted heading", 180, false, false],
  ["introduction", "Introduction", 2000, false, true],
  ["photoAlt", "Image description (alt text)", 180, false, false],
];
const story: FieldSpec[] = [
  ["storyEyebrow", "Text above the heading", 180, false, false],
  ["storyHeading", "Story heading", 180, true, true],
  ["storyFirst", "First paragraph", 4000, false, true],
  ["storySecond", "Second paragraph", 4000, false, true],
];
const closing: FieldSpec[] = [
  ["closingEyebrow", "Text above the heading", 180, false, false],
  ["closingHeading", "Closing heading", 180, true, true],
  ["button", "Button text", 100, true, false],
];

export function AboutPageEditor({
  value,
  products,
  categories,
  onSaved,
}: {
  value: unknown;
  products: Product[];
  categories: Category[];
  onSaved: () => void;
}) {
  const tr = useTranslate();
  const { toast } = useStore();
  const [page, setPage] = useState<AboutPage>(
    () => aboutPageSchema.safeParse(value).data ?? defaultAboutPage(),
  );
  const [locale, setLocale] = useState<Locale>(tr.locale);
  const [busy, setBusy] = useState<"upload" | "save" | null>(null);
  const [error, setError] = useState("");
  const text = page.text[locale];
  const destinations = [
    { href: "/shop", label: tr("Shop all") },
    { href: "/contact", label: tr("Contact us") },
    { href: "/faq", label: tr("Frequently asked questions") },
    ...categories.filter(isStoreCategory).map((item) => ({
      href: "/shop?category=" + item.slug,
      label: productText(item, locale, "name"),
    })),
    ...products
      .filter((item) => item.active)
      .map((item) => ({
        href: "/product/" + item.slug,
        label: productText(item, locale, "name"),
      })),
  ];
  function updateText(key: TextField, value: string) {
    setPage((current) => ({
      ...current,
      text: {
        ...current.text,
        [locale]: { ...current.text[locale], [key]: value },
      },
    }));
  }
  function renderFields(fields: FieldSpec[]) {
    return fields.map(([key, label, maxLength, required, multiline]) => {
      const props = {
        name: key,
        lang: locale,
        maxLength,
        required,
        value: text[key],
        onChange: (
          event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
        ) => updateText(key, event.target.value),
      };
      return (
        <label className="field" key={key}>
          <span>
            {tr(label)}
            {required && <b aria-hidden="true"> *</b>}
          </span>
          {multiline ? <textarea {...props} rows={3} /> : <input {...props} />}
        </label>
      );
    });
  }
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
      if (!aboutPageSchema.shape.image.safeParse(result.secure_url).success)
        throw new Error("Image upload failed");
      setPage((current) => ({ ...current, image: result.secure_url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image upload failed");
    } finally {
      setBusy(null);
    }
  }
  return (
    <LocalizedForm
      className="admin-form about-page-editor"
      onInvalidCapture={(event) => {
        const field = event.target;
        if (field instanceof HTMLElement) {
          const group = field.closest("details");
          if (group) group.open = true;
        }
      }}
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const parsed = aboutPageSchema.safeParse(page);
        if (!parsed.success) {
          const issue = parsed.error.issues[0];
          const key = String(issue.path[2] || "");
          const group =
            key === "values"
              ? "values"
              : key.startsWith("story")
                ? "story"
                : key.startsWith("closing") ||
                    key === "button" ||
                    issue.path[0] === "href"
                  ? "closing"
                  : null;
          if (group) {
            const details =
              event.currentTarget.querySelector<HTMLDetailsElement>(
                `details[data-about-group="${group}"]`,
              );
            if (details) details.open = true;
          }
          if (
            issue.path[0] === "text" &&
            languages.some(([code]) => code === issue.path[1])
          )
            setLocale(issue.path[1] as Locale);
          setError(
            issue.path[0] === "href"
              ? "Choose a page within this store."
              : "Fill in the required fields.",
          );
          return;
        }
        setBusy("save");
        setError("");
        try {
          const saved = await api<AboutPage>(
            "admin/about-page",
            parsed.data,
            "PUT",
          );
          setPage(saved);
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
      <div className="about-editor-heading">
        <div>
          <h2>{tr("About us")}</h2>
          <p className="muted">
            {tr(
              "Edit the photo and text. Changes appear on the site after saving.",
            )}
          </p>
        </div>
      </div>
      <div className="about-editor-tools">
        <div className="about-editor-actions">
          <Button type="submit" disabled={!!busy}>
            {tr(busy === "save" ? "Saving…" : "Save about page")}
          </Button>
          <a
            href="/about"
            target="_blank"
            rel="noopener noreferrer"
            className="text-link"
          >
            {tr("View page")} <ArrowUpRight size={16} />
          </a>
        </div>
        {error && (
          <p role="alert" className="form-error">
            {tr(error)}
          </p>
        )}
      </div>
      <fieldset disabled={!!busy}>
        <legend className="sr-only">{tr("About us")}</legend>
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
        <div className="about-editor-preview" aria-label={tr("Preview")}>
          <Image
            src={page.image}
            alt={text.photoAlt}
            width={800}
            height={360}
            unoptimized
          />
          <div>
            <span className="eyebrow">{text.eyebrow}</span>
            <h3>
              {text.heading} <em>{text.accent}</em>
            </h3>
            <p>{text.introduction}</p>
          </div>
        </div>
        <label className="editor-upload">
          <ImagePlus size={18} aria-hidden="true" />
          {tr(busy === "upload" ? "Uploading photos…" : "Replace about photo")}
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
        <h3>{tr("First section")}</h3>
        {renderFields(main)}
        <details
          className="home-editor-secondary"
          data-about-group="story"
          open
        >
          <summary>{tr("Brand story")}</summary>
          {renderFields(story)}
        </details>
        <details className="home-editor-secondary" data-about-group="values">
          <summary>{tr("Three values")}</summary>
          {text.values.map((value, index) => (
            <div className="about-editor-value" key={index}>
              <h3>
                {tr("Value")} {index + 1}
              </h3>
              {(["title", "body"] as const).map((field) => (
                <label className="field" key={field}>
                  <span>
                    {tr(field === "title" ? "Heading" : "Description")}
                    {field === "title" && <b aria-hidden="true"> *</b>}
                  </span>
                  {field === "title" ? (
                    <input
                      name={`value-${index}-title`}
                      lang={locale}
                      required
                      maxLength={180}
                      value={value.title}
                      onChange={(event) =>
                        setPage((current) => ({
                          ...current,
                          text: {
                            ...current.text,
                            [locale]: {
                              ...current.text[locale],
                              values: current.text[locale].values.map(
                                (item, i) =>
                                  i === index
                                    ? { ...item, title: event.target.value }
                                    : item,
                              ),
                            },
                          },
                        }))
                      }
                    />
                  ) : (
                    <textarea
                      name={`value-${index}-body`}
                      lang={locale}
                      maxLength={1500}
                      rows={3}
                      value={value.body}
                      onChange={(event) => {
                        const body = event.target.value;
                        setPage((current) => ({
                          ...current,
                          text: {
                            ...current.text,
                            [locale]: {
                              ...current.text[locale],
                              values: current.text[locale].values.map(
                                (item, i) =>
                                  i === index ? { ...item, body } : item,
                              ),
                            },
                          },
                        }));
                      }}
                    />
                  )}
                </label>
              ))}
            </div>
          ))}
        </details>
        <details
          className="home-editor-secondary"
          data-about-group="closing"
          open
        >
          <summary>{tr("Closing section and button")}</summary>
          {renderFields(closing)}
          <label className="field">
            <span>{tr("Button destination")}</span>
            <select
              name="destination"
              value={page.href}
              onChange={(event) =>
                setPage((current) => ({ ...current, href: event.target.value }))
              }
            >
              {destinations.map((item) => (
                <option key={item.href} value={item.href}>
                  {item.label}
                </option>
              ))}
              {!destinations.some((item) => item.href === page.href) && (
                <option value={page.href}>{page.href}</option>
              )}
            </select>
          </label>
          <label className="field">
            <span>{tr("Destination path")}</span>
            <input
              name="href"
              value={page.href}
              maxLength={2048}
              required
              onChange={(event) =>
                setPage((current) => ({ ...current, href: event.target.value }))
              }
            />
          </label>
        </details>
      </fieldset>
    </LocalizedForm>
  );
}
