"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { editableProductText } from "@/lib/product-text";
import { useState } from "react";
import { ImagePlus } from "lucide-react";
import { LocalizedForm, useTranslate } from "./localization";
import { Button } from "./ui/button";
import { api, useStore } from "./store-provider";
import { isStoreCategory } from "@/lib/navigation";
import type { Category } from "@/lib/types";

export function CategoryEditor({
  categories,
  onSaved,
}: {
  categories: Category[];
  onSaved: () => void;
}) {
  const tr = useTranslate();
  return (
    <div className="category-editor">
      <section>
        <h2>{tr("New category")}</h2>
        <CategoryForm onSaved={onSaved} />
      </section>
      <section>
        <h2>{tr("Existing categories")}</h2>
        {categories.filter(isStoreCategory).map((category) => (
          <CategoryForm
            key={category.id}
            category={category}
            onSaved={onSaved}
          />
        ))}
      </section>
    </div>
  );
}

const languages = [
  ["nameRu", "ru", "Русский"],
  ["nameRo", "ro", "Română"],
  ["nameEn", "en", "English"],
] as const;

function categoryNames(category?: Category) {
  return {
    nameRu: category ? editableProductText(category, "ru", "name") : "",
    nameRo: category ? editableProductText(category, "ro", "name") : "",
    nameEn: category ? editableProductText(category, "en", "name") : "",
  };
}

function CategoryForm({
  category,
  onSaved,
}: {
  category?: Category;
  onSaved: () => void;
}) {
  const tr = useTranslate();
  const { toast } = useStore();
  const router = useRouter();
  const initialNames = categoryNames(category);
  const [names, setNames] = useState(initialNames);
  const [nameRu, nameRo, nameEn] = languages.map(([key]) => names[key].trim());
  const name = nameRu || nameRo || nameEn;
  const namesChanged = languages.some(
    ([key]) => names[key] !== initialNames[key],
  );
  const validNames =
    Boolean(name) &&
    [nameRu, nameRo, nameEn].every((value) => !value || value.length >= 2);
  const [image, setImage] = useState(category?.image ?? "");
  const [busy, setBusy] = useState<"upload" | "save" | null>(null);
  const [error, setError] = useState("");

  async function upload(file: File) {
    if (busy) return;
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
      setImage(result.secure_url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image upload failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <LocalizedForm
      className="category-editor-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy || !image || !validNames) return;
        setBusy("save");
        setError("");
        try {
          await api(
            category ? `admin/categories/${category.id}` : "admin/categories",
            {
              name: namesChanged ? name : (category?.name ?? name),
              ...((!category || namesChanged) && {
                nameRu: nameRu || null,
                nameRo: nameRo || null,
                nameEn: nameEn || null,
              }),
              image,
            },
            category ? "PATCH" : "POST",
          );
          if (!category) {
            setNames(categoryNames());
            setImage("");
          }
          toast(tr("Saved to your store."));
          onSaved();
          router.refresh();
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
      {image && (
        <Image
          className="category-editor-preview"
          src={image}
          alt=""
          width={90}
          height={90}
          unoptimized
        />
      )}
      <div className="category-editor-fields">
        <p className="category-editor-name-label">{tr("Category name")}</p>
        <div
          className="category-editor-names"
          role="group"
          aria-label={tr("Category name")}
        >
          {languages.map(([key, locale, label]) => (
            <label className="field" key={key}>
              <span lang={locale}>{label}</span>
              <input
                lang={locale}
                name={key}
                value={names[key]}
                onChange={(event) => {
                  const value = event.target.value;
                  setNames((current) => ({ ...current, [key]: value }));
                }}
                minLength={2}
                maxLength={80}
                disabled={busy === "save"}
              />
            </label>
          ))}
        </div>
        <div className="category-editor-actions">
          <label className="editor-upload">
            <ImagePlus size={18} aria-hidden="true" />
            {tr(
              busy === "upload"
                ? "Uploading photos…"
                : image
                  ? "Replace cover photo"
                  : "Upload cover photo",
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
          <Button
            type="submit"
            disabled={
              !!busy ||
              !image ||
              !validNames ||
              (!namesChanged && category?.image === image)
            }
          >
            {tr(
              busy === "save"
                ? "Saving…"
                : category
                  ? "Save category"
                  : "Add category",
            )}
          </Button>
        </div>
        {error && (
          <p role="alert" className="form-error">
            {tr(error)}
          </p>
        )}
      </div>
    </LocalizedForm>
  );
}
