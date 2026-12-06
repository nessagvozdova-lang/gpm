"use client";

import Image from "next/image";
import {
  SUITCASE_SIZES,
  suitcaseSizeValues,
  suitcaseSizeRank,
} from "@/lib/suitcase-sizes";
import { useState, type FormEvent } from "react";
import { ImagePlus, Plus } from "lucide-react";
import { LocalizedForm, useTranslate } from "./localization";
import { ProductBadge } from "./product-badge";
import {
  productBadges,
  productBadgeLabels,
  type ProductBadgeValue,
} from "@/lib/product-badges";
import { productPromotionSchema } from "@/lib/product-promotion";
import { Button } from "./ui/button";
import { api } from "./store-provider";
import { productCategories } from "@/lib/product-categories";
import { isStoreCategory } from "@/lib/navigation";
import type { Locale } from "@/lib/i18n";
import {
  productText,
  editableProductText,
  localizedField,
  savedProductText,
  sourceLanguage,
  type ProductField,
  type ProductTranslations,
} from "@/lib/product-text";
import { recommendationColor, hasCategory } from "@/lib/box-recommendations";
import type { Category, Product } from "@/lib/types";

type Photo = ProductTranslations & { url: string; alt: string };
type Option = ProductTranslations & {
  key: string;
  id?: string;
  color: string;
  hex: string;
  secondHex: string | null;
  size: string;
  imageUrl: string | null;
  gallery: string[];
  stock: string;
  price?: string;
  previousStock?: number;
  recommendedBoxVariantId?: string | null;
};

const blankOption = {
  color: "",
  hex: "#252525",
  secondHex: null,
  size: "One size",
  imageUrl: null,
  gallery: [] as string[],
  stock: "0",
};

function colorKey(color: string) {
  return color.trim().toLowerCase();
}

function sharedGallery(options: Option[], option: Option) {
  return options.find(
    (item) =>
      colorKey(item.color) === colorKey(option.color) && item.gallery.length,
  )?.gallery;
}

const languages = [
  ["ru", "Русский"],
  ["ro", "Română"],
  ["en", "English"],
] as const;

type TranslationDrafts = Record<
  "ro" | "en",
  Pick<Texts[Locale], "name" | "description">
>;
type Texts = Record<Locale, Record<ProductField, string>>;

function initialTexts(product: Product | null): Texts {
  const values: Texts = {
    ru: { name: "", description: "", material: "", dimensions: "" },
    ro: { name: "", description: "", material: "", dimensions: "" },
    en: { name: "", description: "", material: "", dimensions: "" },
  };
  if (!product) return values;
  const source = sourceLanguage(product.name + product.description);
  for (const [locale] of languages) {
    for (const field of [
      "name",
      "description",
      "material",
      "dimensions",
    ] as const) {
      values[locale][field] = editableProductText(
        product,
        locale,
        field,
        source,
      );
    }
  }
  return values;
}

export function ProductEditor({
  product,
  categories,
  products,
  onSave,
}: {
  product: Product | null;
  categories: Category[];
  products: Product[];
  onSave: (values: unknown) => Promise<void>;
}) {
  const tr = useTranslate();
  const [badge, setBadge] = useState<ProductBadgeValue | "">(
    product?.badge ?? "",
  );
  const collections = categories.filter(isStoreCategory);
  const [categoryIds, setCategoryIds] = useState<string[]>(() =>
    product ? productCategories(product).map((category) => category.id) : [],
  );
  const isSuitcase = categories.some(
    (category) =>
      categoryIds.includes(category.id) && category.slug === "suitcases",
  );
  const boxProducts = products.filter(
    (item) =>
      item.id !== product?.id &&
      item.active &&
      hasCategory(item, "hand-luggage"),
  );
  const previousCollections = product
    ? productCategories(product).filter(
        (category) => !collections.some((item) => item.id === category.id),
      )
    : [];
  const [texts, setTexts] = useState(() => initialTexts(product));
  const [language, setLanguage] = useState<Locale>(() =>
    product
      ? (languages.find(
          ([code]) => code === tr.locale && texts[code].name,
        )?.[0] ??
        languages.find(([code]) => texts[code].name)?.[0] ??
        "ru")
      : "ru",
  );
  const [translating, setTranslating] = useState(false);
  const [translationMessage, setTranslationMessage] = useState("");
  const [translationFailed, setTranslationFailed] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>(product?.images ?? []);
  const [options, setOptions] = useState<Option[]>(() =>
    product?.variants.length
      ? [...product.variants]
          .sort((a, b) =>
            hasCategory(product, "suitcases")
              ? colorKey(a.color).localeCompare(colorKey(b.color)) ||
                suitcaseSizeRank(a.size) - suitcaseSizeRank(b.size)
              : 0,
          )
          .map((variant) => ({
            key: variant.id,
            id: variant.id,
            color: variant.color,
            colorRu: variant.colorRu,
            colorRo: variant.colorRo,
            colorEn: variant.colorEn,
            sizeRu: variant.sizeRu,
            sizeRo: variant.sizeRo,
            sizeEn: variant.sizeEn,
            hex: variant.hex,
            secondHex: variant.secondHex ?? null,
            size: variant.size,
            imageUrl: variant.imageUrl ?? null,
            gallery: variant.gallery ?? [],
            stock: String(variant.inventory?.quantity ?? 0),
            price: String((variant.price ?? product.price) / 100),
            previousStock: variant.inventory?.quantity ?? 0,
            recommendedBoxVariantId:
              product.boxRecommendations?.find(
                (rule) => rule.color === recommendationColor(variant.color),
              )?.variantId ?? null,
          }))
      : [{ ...blankOption, key: "first" }],
  );
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const busy = uploading || saving || translating;
  const needsTranslation = (["ro", "en"] as const).some(
    (code) =>
      !texts[code].name.trim() ||
      Boolean(texts.ru.description.trim() && !texts[code].description.trim()),
  );

  function updateText(field: ProductField, value: string) {
    setTexts((current) => ({
      ...current,
      [language]: { ...current[language], [field]: value },
    }));
    setTranslationMessage("");
  }

  async function translateRussian() {
    if (busy) return;
    setTranslating(true);
    setTranslationMessage("");
    setTranslationFailed(false);
    try {
      const result = await api<TranslationDrafts>("admin/product-translation", {
        name: texts.ru.name,
        description: texts.ru.description,
      });
      setTexts((current) => ({
        ...current,
        ro: {
          ...current.ro,
          name: current.ro.name.trim() ? current.ro.name : result.ro.name,
          description: current.ro.description.trim()
            ? current.ro.description
            : result.ro.description,
        },
        en: {
          ...current.en,
          name: current.en.name.trim() ? current.en.name : result.en.name,
          description: current.en.description.trim()
            ? current.en.description
            : result.en.description,
        },
      }));
      setTranslationMessage("Review the translations before saving.");
      setLanguage("ro");
    } catch (error) {
      setTranslationFailed(true);
      setTranslationMessage(
        error instanceof Error
          ? error.message
          : "Automatic translation failed. Try again or enter translations manually.",
      );
    } finally {
      setTranslating(false);
    }
  }

  function addSuitcaseSizes(key: string) {
    setOptions((items) => {
      const source = items.find((item) => item.key === key);
      if (!source) return items;
      let next = [...items];
      if (!source.id && source.size === "One size") {
        next = next.map((item) =>
          item.key === key
            ? { ...item, size: "S", sizeRu: "S", sizeRo: "S", sizeEn: "S" }
            : item,
        );
      }
      const existing = new Set(
        next
          .filter((item) => colorKey(item.color) === colorKey(source.color))
          .map((item) => suitcaseSizeValues(item.size)[0]),
      );
      for (const size of SUITCASE_SIZES) {
        if (existing.has(size) || next.length >= 40) continue;
        next.push({
          ...source,
          id: undefined,
          key: crypto.randomUUID(),
          size,
          sizeRu: size,
          sizeRo: size,
          sizeEn: size,
          stock: "0",
          previousStock: undefined,
        });
      }
      return next;
    });
  }

  function updateOption(key: string, changes: Partial<Option>) {
    setOptions((items) =>
      items.map((item) =>
        item.key === key ||
        (isSuitcase &&
          ("hex" in changes || "secondHex" in changes) &&
          colorKey(item.color) ===
            colorKey(items.find((option) => option.key === key)?.color || ""))
          ? { ...item, ...changes }
          : item,
      ),
    );
  }

  function updateVariantText(
    option: Option,
    field: "color" | "size",
    value: string,
  ) {
    const key = localizedField(field, language);
    const originalLanguage =
      languages.find(
        ([code]) =>
          savedProductText(option, code, field) === option[field] &&
          Boolean(option[field]),
      )?.[0] ?? sourceLanguage(option[field]);
    const editsOriginal =
      !option[field] ||
      originalLanguage === language ||
      (field === "size" &&
        option.size === "One size" &&
        !languages.some(([code]) => savedProductText(option, code, field)));

    setOptions((items) =>
      items.map((item) => {
        if (
          item.key !== option.key &&
          (field !== "color" ||
            (!option.color && !isSuitcase) ||
            colorKey(item.color) !== colorKey(option.color))
        )
          return item;
        return {
          ...item,
          [key]: value,
          ...(editsOriginal ? { [field]: value } : {}),
        };
      }),
    );
  }

  function updateGallery(key: string, change: (urls: string[]) => string[]) {
    setOptions((items) => {
      const option = items.find((item) => item.key === key);
      if (!option) return items;
      const current =
        sharedGallery(items, option) ??
        (option.imageUrl ? [option.imageUrl] : []);
      const gallery = change(current);
      return items.map((item) =>
        colorKey(item.color) === colorKey(option.color)
          ? { ...item, gallery, imageUrl: gallery[0] ?? null }
          : item,
      );
    });
  }

  async function upload(files: File[], optionKey?: string) {
    const option = options.find((item) => item.key === optionKey);
    const count = option
      ? (sharedGallery(options, option)?.length ?? (option.imageUrl ? 1 : 0))
      : photos.length;
    if (files.length > 12 - count) {
      setError(
        option
          ? "You can add up to 12 photos per colour."
          : "You can add up to 12 photos per product.",
      );
      return;
    }
    setError("");
    setUploading(true);
    try {
      for (const file of files) {
        const form = new FormData();
        form.append("file", file);
        const response = await fetch("/api/store/admin/upload", {
          method: "POST",
          body: form,
        });
        const result = await response.json();
        if (!response.ok || !result.secure_url)
          throw new Error(result.error || "Image upload failed");
        const url = result.secure_url as string;
        if (optionKey) {
          updateGallery(optionKey, (urls) =>
            urls.includes(url) ? urls : [...urls, url],
          );
        } else {
          setPhotos((current) =>
            current.some((photo) => photo.url === url)
              ? current
              : [...current, { url, alt: "" }],
          );
        }
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Image upload failed");
    } finally {
      setUploading(false);
    }
  }

  function removePhoto(index: number) {
    const removed = photos[index];
    setPhotos(photos.filter((_, i) => i !== index));
    if (!photos.some((photo, i) => i !== index && photo.url === removed.url))
      setOptions((items) =>
        items.map((item) =>
          item.imageUrl === removed.url && !item.gallery.length
            ? { ...item, imageUrl: null }
            : item,
        ),
      );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    if (!categoryIds.length) {
      setError("Choose at least one category.");
      return;
    }
    const source = languages.find(
      ([code]) => texts[code].name.trim().length >= 2,
    )?.[0];
    if (!source) {
      setError("Enter a product name in at least one language.");
      return;
    }
    const name = texts[source].name.trim();
    if (options.some(({ color, size }) => !color.trim() || !size.trim())) {
      setError("Enter a colour and size for every variant.");
      return;
    }
    const promotion = productPromotionSchema.safeParse({
      badge: badge || null,
      price: Math.round(Number(form.get("price")) * 100),
      comparePrice:
        badge === "sale" && form.get("comparePrice")
          ? Math.round(Number(form.get("comparePrice")) * 100)
          : null,
    });
    if (!promotion.success) {
      setError(
        promotion.error.issues[0]?.message || "Please check your details.",
      );
      return;
    }
    const active = form.get("active") === "on";
    if (
      active &&
      !photos.length &&
      !options.some((option) => option.imageUrl || option.gallery.length)
    ) {
      setError("Add a product photo before publishing.");
      return;
    }
    // Keep the address of an existing product, including when its name changes.
    const slug =
      product?.slug ||
      [
        name
          .toLowerCase()
          .normalize("NFKD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 100)
          .replace(/-$/, "") || "gpm",
        crypto.randomUUID().slice(0, 8),
      ].join("-");
    setSaving(true);
    setError("");
    try {
      await onSave({
        name,
        slug,
        active,
        categoryId: categoryIds[0],
        categoryIds,
        ...promotion.data,
        description: texts[source].description,
        translations: texts,
        material:
          texts[source].material ||
          texts.ru.material ||
          texts.ro.material ||
          texts.en.material,
        dimensions:
          texts[source].dimensions ||
          texts.ru.dimensions ||
          texts.ro.dimensions ||
          texts.en.dimensions,
        featured: product?.featured ?? false,
        photos: photos.map(({ url, alt, altRu, altRo, altEn }) => ({
          url,
          alt,
          altRu,
          altRo,
          altEn,
        })),
        variants: options.map(({ key: _key, stock, ...variant }, index) => {
          const gallery = sharedGallery(options, options[index]) ?? [];
          return {
            ...variant,
            recommendedBoxVariantId: isSuitcase
              ? options.find(
                  (item) => colorKey(item.color) === colorKey(variant.color),
                )?.recommendedBoxVariantId || null
              : null,
            gallery,
            imageUrl: gallery[0] ?? variant.imageUrl,
            price: isSuitcase
              ? variant.price?.trim()
                ? Math.round(Number(variant.price) * 100)
                : promotion.data.price
              : promotion.data.price,
            stock: Number(stock),
          };
        }),
      });
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <LocalizedForm
      className="product-editor"
      onSubmit={submit}
      onInvalidCapture={(event) => {
        const field = event.target;
        if (
          field instanceof HTMLInputElement ||
          field instanceof HTMLSelectElement
        )
          setError(
            field.validity.valueMissing
              ? "Fill in the required fields."
              : "Check the highlighted field.",
          );
      }}
      onInputCapture={() => {
        if (
          error === "Fill in the required fields." ||
          error === "Check the highlighted field."
        )
          setError("");
      }}
    >
      <div className="editor-body">
        <section className="editor-section">
          <div
            className="editor-languages"
            role="group"
            aria-label={tr("Product text language")}
          >
            {languages.map(([code, label]) => (
              <button
                key={code}
                type="button"
                lang={code}
                aria-pressed={language === code}
                onClick={() => setLanguage(code)}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="muted">
            {tr(
              "The selected language also applies to colour names, sizes and photo descriptions below.",
            )}
          </p>
          <label className="field">
            <span>{tr("Product name")}</span>
            <input
              lang={language}
              name="name"
              aria-label={tr("Product name")}
              maxLength={150}
              value={texts[language].name}
              onChange={(event) => updateText("name", event.target.value)}
              disabled={translating}
            />
          </label>
          <label className="field">
            <span>{tr("Description")}</span>
            <textarea
              lang={language}
              name="description"
              aria-label={tr("Description")}
              maxLength={5000}
              value={texts[language].description}
              onChange={(event) =>
                updateText("description", event.target.value)
              }
              disabled={translating}
            />
          </label>
          <div className="editor-grid">
            <label className="field">
              <span>{tr("Material")}</span>
              <input
                name="material"
                lang={language}
                maxLength={120}
                value={texts[language].material}
                onChange={(event) => updateText("material", event.target.value)}
                disabled={translating}
              />
            </label>
            <label className="field">
              <span>{tr("Dimensions")}</span>
              <input
                name="dimensions"
                lang={language}
                maxLength={120}
                value={texts[language].dimensions}
                onChange={(event) =>
                  updateText("dimensions", event.target.value)
                }
                disabled={translating}
              />
            </label>
          </div>
          <div className="editor-translation">
            <Button
              type="button"
              variant="outline"
              disabled={
                busy || !needsTranslation || texts.ru.name.trim().length < 2
              }
              onClick={() => void translateRussian()}
            >
              {tr(translating ? "Translating…" : "Translate from Russian")}
            </Button>
            <p className="muted">
              {tr(
                "Fills empty Romanian and English fields from the Russian text.",
              )}
            </p>
            {translationMessage && (
              <p
                role={translationFailed ? "alert" : "status"}
                className={translationFailed ? "form-error" : undefined}
              >
                {tr(translationMessage)}
              </p>
            )}
          </div>
          <fieldset className="editor-promotion">
            <legend>{tr("Badge and price")}</legend>
            <label className="field">
              <span>{tr("Product badge")}</span>
              <select
                name="badge"
                aria-label={tr("Product badge")}
                value={badge}
                onChange={(event) =>
                  setBadge(event.target.value as ProductBadgeValue | "")
                }
              >
                <option value="">{tr("No badge")}</option>
                {productBadges.map((value) => (
                  <option key={value} value={value}>
                    {tr(productBadgeLabels[value])}
                  </option>
                ))}
              </select>
            </label>
            {badge && (
              <div className="editor-badge-preview">
                <ProductBadge badge={badge} />
              </div>
            )}
            <div className="editor-grid">
              {badge === "sale" && (
                <label className="field">
                  <span>
                    {tr("Old price (MDL)")} <b aria-hidden="true">*</b>
                  </span>
                  <input
                    name="comparePrice"
                    aria-label={tr("Old price (MDL)")}
                    type="number"
                    step="0.01"
                    min="0.01"
                    max="100000"
                    required
                    defaultValue={
                      product
                        ? (product.comparePrice ?? product.price) / 100
                        : undefined
                    }
                  />
                </label>
              )}
              <label className="field">
                <span>
                  {tr(badge === "sale" ? "New price (MDL)" : "Price (MDL)")}{" "}
                  <b aria-hidden="true">*</b>
                </span>
                <input
                  name="price"
                  aria-label={tr(
                    badge === "sale" ? "New price (MDL)" : "Price (MDL)",
                  )}
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="100000"
                  required
                  defaultValue={product ? product.price / 100 : undefined}
                />
              </label>
            </div>
            {badge === "sale" && (
              <p className="small muted">
                {tr(
                  "Customers pay the new price. The old price is shown crossed out.",
                )}
              </p>
            )}
          </fieldset>
          <div className="editor-grid">
            <fieldset className="editor-collections">
              <legend>
                {tr("Categories")} <b aria-hidden="true">*</b>
              </legend>
              <p className="small muted">
                {tr("Select every category this product belongs to.")}
              </p>
              <div className="editor-collection-options">
                {[...collections, ...previousCollections].map((category) => (
                  <label className="check-label" key={category.id}>
                    <input
                      type="checkbox"
                      name="categoryIds"
                      value={category.id}
                      checked={categoryIds.includes(category.id)}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        if (
                          checked &&
                          category.slug === "suitcases" &&
                          options.length === 1 &&
                          !options[0].id &&
                          options[0].size === "One size"
                        )
                          addSuitcaseSizes(options[0].key);
                        setCategoryIds((current) =>
                          checked
                            ? [...current, category.id]
                            : current.filter((id) => id !== category.id),
                        );
                      }}
                    />
                    <span>
                      {isStoreCategory(category)
                        ? productText(category, tr.locale, "name")
                        : tr("Current collection")}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </section>

        <section className="editor-section">
          <h3>{tr("Product photos")}</h3>
          <label className="editor-upload">
            <ImagePlus size={20} aria-hidden />
            <span>{tr("Choose photos")}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={busy || photos.length >= 12}
              onChange={(event) => {
                const files = Array.from(event.currentTarget.files ?? []);
                event.currentTarget.value = "";
                if (files.length) void upload(files);
              }}
            />
          </label>
          <p className="muted">
            {tr(
              "JPG, PNG or WebP, up to 8 MB each. The main photo appears in the catalogue.",
            )}
          </p>
          {photos.length > 0 && (
            <ul className="editor-photos">
              {photos.map((photo, index) => (
                <li key={index}>
                  <Image
                    src={photo.url}
                    alt={photo.alt || tr("Product photos")}
                    width={84}
                    height={84}
                    unoptimized
                  />
                  <div>
                    <label className="field">
                      <span>{tr("Image description (alt text)")}</span>
                      <input
                        value={editableProductText(photo, language, "alt")}
                        placeholder={photo.alt}
                        maxLength={300}
                        onChange={(event) => {
                          const alt = event.target.value;
                          setPhotos((current) =>
                            current.map((item, i) =>
                              i === index
                                ? {
                                    ...item,
                                    [localizedField("alt", language)]: alt,
                                    ...(!item.alt ||
                                    savedProductText(item, language, "alt") ===
                                      item.alt ||
                                    sourceLanguage(item.alt) === language
                                      ? { alt }
                                      : {}),
                                  }
                                : item,
                            ),
                          );
                        }}
                      />
                    </label>
                    <div className="editor-photo-actions">
                      {index === 0 ? (
                        <strong>{tr("Main photo")}</strong>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setPhotos([
                              photo,
                              ...photos.filter((_, i) => i !== index),
                            ])
                          }
                        >
                          {tr("Make main photo")}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => removePhoto(index)}
                      >
                        {tr("Remove photo")}
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="editor-section">
          <h3>{tr("Colours and sizes")}</h3>
          <p className="muted">
            {tr(
              "Add a row for each colour and size you sell. Set stock to 0 if a variant is unavailable.",
            )}
          </p>
          {isSuitcase && (
            <p className="muted">
              {tr(
                "For one colour, fill in S, M and L. Set stock for each size. Leave a size price empty to use the product price.",
              )}
            </p>
          )}
          {options.map((option, index) => {
            const key = colorKey(option.color);
            const firstOfColor =
              key &&
              options.findIndex((item) => colorKey(item.color) === key) ===
                index;
            const urls =
              sharedGallery(options, option) ??
              (option.imageUrl ? [option.imageUrl] : []);
            return (
              <fieldset key={option.key} className="editor-variant">
                <legend>
                  {tr("Variant")} {index + 1}
                </legend>
                <div className="editor-grid">
                  <div className="editor-colour">
                    <label className="field">
                      <span>
                        {tr("Colour")} <b aria-hidden="true">*</b>
                      </span>
                      <input
                        aria-label={tr("Colour")}
                        value={editableProductText(option, language, "color")}
                        placeholder={option.color}
                        maxLength={40}
                        onChange={(event) =>
                          updateVariantText(option, "color", event.target.value)
                        }
                      />
                    </label>
                    <label className="field">
                      <span>{tr("Swatch")}</span>
                      <input
                        type="color"
                        value={option.hex}
                        onChange={(event) =>
                          updateOption(option.key, { hex: event.target.value })
                        }
                      />
                    </label>
                  </div>
                  <div className="editor-grid">
                    <label className="field">
                      <span>
                        {tr("Size")} <b aria-hidden="true">*</b>
                      </span>
                      <input
                        aria-label={tr("Size")}
                        value={editableProductText(option, language, "size")}
                        placeholder={option.size}
                        maxLength={50}
                        onChange={(event) =>
                          updateVariantText(option, "size", event.target.value)
                        }
                      />
                    </label>
                    <label className="field">
                      <span>
                        {tr("Stock")} <b aria-hidden="true">*</b>
                      </span>
                      <input
                        type="number"
                        min="0"
                        max="100000"
                        aria-label={tr("Stock")}
                        value={option.stock}
                        required
                        onChange={(event) =>
                          updateOption(option.key, {
                            stock: event.target.value,
                          })
                        }
                      />
                    </label>
                  </div>
                </div>
                {isSuitcase && (
                  <label className="field">
                    <span>{tr("Price for this size (MDL)")}</span>
                    <input
                      type="number"
                      min="0.01"
                      max="100000"
                      step="0.01"
                      aria-label={tr("Price for this size (MDL)")}
                      value={option.price ?? ""}
                      placeholder={tr("Use product price")}
                      onChange={(event) =>
                        updateOption(option.key, { price: event.target.value })
                      }
                    />
                  </label>
                )}
                {isSuitcase && (firstOfColor || index === 0) && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={
                      busy ||
                      options.length > 37 ||
                      SUITCASE_SIZES.every((size) =>
                        options.some(
                          (item) =>
                            colorKey(item.color) === key &&
                            suitcaseSizeValues(item.size)[0] === size,
                        ),
                      )
                    }
                    onClick={() => addSuitcaseSizes(option.key)}
                  >
                    <Plus size={16} /> {tr("Add S, M and L for this colour")}
                  </Button>
                )}
                <div className="editor-second-shade">
                  <label className="check-label">
                    <input
                      type="checkbox"
                      checked={option.secondHex !== null}
                      onChange={(event) =>
                        updateOption(option.key, {
                          secondHex: event.target.checked ? "#ffffff" : null,
                        })
                      }
                    />
                    {tr("Second shade")}
                  </label>
                  {option.secondHex !== null && (
                    <input
                      type="color"
                      aria-label={tr("Choose second shade")}
                      value={option.secondHex}
                      onChange={(event) =>
                        updateOption(option.key, {
                          secondHex: event.target.value,
                        })
                      }
                    />
                  )}
                </div>
                {firstOfColor && isSuitcase && (
                  <label className="field editor-box-recommendation">
                    <span>{tr("Recommended box for this colour")}</span>
                    <select
                      aria-label={tr("Recommended box for this colour")}
                      value={option.recommendedBoxVariantId || ""}
                      disabled={busy}
                      onChange={(event) => {
                        const value = event.target.value || null;
                        setOptions((items) =>
                          items.map((item) =>
                            colorKey(item.color) === key
                              ? { ...item, recommendedBoxVariantId: value }
                              : item,
                          ),
                        );
                      }}
                    >
                      <option value="">{tr("No recommendation")}</option>
                      {option.recommendedBoxVariantId &&
                        !boxProducts.some((box) =>
                          box.variants.some(
                            (v) => v.id === option.recommendedBoxVariantId,
                          ),
                        ) && (
                          <option value={option.recommendedBoxVariantId}>
                            {tr("Box unavailable — choose another")}
                          </option>
                        )}
                      {boxProducts.map((box) => (
                        <optgroup
                          key={box.id}
                          label={productText(box, tr.locale, "name")}
                        >
                          {box.variants.map((v) => (
                            <option key={v.id} value={v.id}>
                              {productText(v, tr.locale, "color")} ·{" "}
                              {productText(v, tr.locale, "size")}
                              {!v.inventory?.quantity
                                ? ` · ${tr("Out of stock")}`
                                : ""}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    <small className="muted">
                      {tr(
                        "Choose a box from Hand luggage. The recommendation applies to every size in this colour.",
                      )}
                    </small>
                    {!boxProducts.length && (
                      <small className="muted">
                        {tr(
                          "First publish a box in Hand luggage, then select it here.",
                        )}
                      </small>
                    )}
                  </label>
                )}
                {firstOfColor && (
                  <div className="editor-colour-gallery">
                    <h4>{tr("Photos for this colour")}</h4>
                    <div className="editor-variant-photo">
                      <label className="editor-upload">
                        <span>{tr("Upload colour photos")}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          multiple
                          disabled={busy || urls.length >= 12}
                          onChange={(event) => {
                            const files = Array.from(
                              event.currentTarget.files ?? [],
                            );
                            event.currentTarget.value = "";
                            if (files.length) void upload(files, option.key);
                          }}
                        />
                      </label>
                      {photos.some((photo) => !urls.includes(photo.url)) && (
                        <label className="field">
                          <span>{tr("Add from product photos")}</span>
                          <select
                            aria-label={tr("Add from product photos")}
                            value=""
                            disabled={busy || urls.length >= 12}
                            onChange={(event) => {
                              const url = event.target.value;
                              if (url)
                                updateGallery(option.key, (current) => [
                                  ...current,
                                  url,
                                ]);
                            }}
                          >
                            <option value="">{tr("Choose a photo")}</option>
                            {photos.map(
                              (photo, i) =>
                                !urls.includes(photo.url) && (
                                  <option key={photo.url} value={photo.url}>
                                    {tr("Photo")} {i + 1}
                                    {photo.alt && ` · ${photo.alt}`}
                                  </option>
                                ),
                            )}
                          </select>
                        </label>
                      )}
                    </div>
                    {urls.length > 0 && (
                      <ul className="editor-colour-photos">
                        {urls.map((url, i) => (
                          <li key={url}>
                            <Image
                              src={url}
                              alt={`${tr("Photo")} ${i + 1}`}
                              width={64}
                              height={64}
                              unoptimized
                            />
                            <div className="editor-photo-actions">
                              {i === 0 ? (
                                <strong>{tr("Main photo")}</strong>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    updateGallery(option.key, (current) => [
                                      url,
                                      ...current.filter((item) => item !== url),
                                    ])
                                  }
                                >
                                  {tr("Make main photo")}
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  updateGallery(option.key, (current) =>
                                    current.filter((item) => item !== url),
                                  )
                                }
                              >
                                {tr("Remove photo")}
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                {!option.id && options.length > 1 && (
                  <button
                    type="button"
                    className="editor-remove-variant"
                    disabled={busy}
                    onClick={() =>
                      setOptions(
                        options.filter((item) => item.key !== option.key),
                      )
                    }
                  >
                    {tr("Remove variant")}
                  </button>
                )}
              </fieldset>
            );
          })}
          <Button
            type="button"
            variant="outline"
            disabled={busy || options.length >= 40}
            onClick={() =>
              setOptions([
                ...options,
                {
                  ...blankOption,
                  size: isSuitcase ? "S" : options[0].size || blankOption.size,
                  key: crypto.randomUUID(),
                },
              ])
            }
          >
            <Plus size={16} /> {tr("Add colour or size")}
          </Button>
        </section>
      </div>
      <div className="editor-footer">
        {error && (
          <p role="alert" className="form-error">
            {tr(error)}
          </p>
        )}
        {uploading && <p role="status">{tr("Uploading photos…")}</p>}
        <label className="check-label">
          <input
            name="active"
            type="checkbox"
            defaultChecked={product?.active ?? false}
          />{" "}
          {tr("Active in store")}
        </label>
        <Button type="submit" disabled={busy}>
          {tr(saving ? "Saving…" : "Save the piece")}
        </Button>
      </div>
    </LocalizedForm>
  );
}
