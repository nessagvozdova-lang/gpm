"use client";

import Image from "next/image";
import { useState } from "react";
import { ImagePlus } from "lucide-react";
import {
  accountPageMediaSchema,
  defaultAccountPageMedia,
  type AccountPageMedia,
} from "@/lib/account-page-media";
import { LocalizedForm, useTranslate } from "./localization";
import { api, useStore } from "./store-provider";
import { Button } from "./ui/button";

export function AccountPagePhotoEditor({
  value,
  onSaved,
}: {
  value: unknown;
  onSaved: () => void;
}) {
  const tr = useTranslate();
  const { toast } = useStore();
  const [media, setMedia] = useState<AccountPageMedia>(
    () =>
      accountPageMediaSchema.safeParse(value).data ?? defaultAccountPageMedia(),
  );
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
      setMedia((current) => ({ ...current, image: result.secure_url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image upload failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <LocalizedForm
      className="admin-form account-page-photo-editor"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        setBusy("save");
        setError("");
        try {
          const saved = await api<AccountPageMedia>(
            "admin/account-page-media",
            media,
            "PUT",
          );
          setMedia(saved);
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
      <h2>{tr("Sign-in pages")}</h2>
      <p>
        {tr(
          "Upload your own photo for sign-in, registration and password recovery. Save to publish it.",
        )}
      </p>
      <div className="home-hero-preview">
        {media.image && (
          <Image
            src={media.image}
            alt={media.alt}
            width={180}
            height={180}
            unoptimized
          />
        )}
        <label className="editor-upload">
          <ImagePlus size={18} aria-hidden="true" />
          {tr(
            busy === "upload"
              ? "Uploading photos…"
              : "Upload account page photo",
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
      {media.image && (
        <Button
          type="button"
          variant="outline"
          disabled={!!busy}
          onClick={() => setMedia((current) => ({ ...current, image: "" }))}
        >
          {tr("Remove photo")}
        </Button>
      )}
      <label className="field">
        <span>{tr("Image description (alt text)")}</span>
        <input
          value={media.alt}
          maxLength={180}
          disabled={!!busy}
          onChange={(event) =>
            setMedia((current) => ({ ...current, alt: event.target.value }))
          }
        />
      </label>
      {error && (
        <p className="form-error" role="alert">
          {tr(error)}
        </p>
      )}
      <Button type="submit" disabled={!!busy}>
        {tr(busy === "save" ? "Saving…" : "Save account page photo")}
      </Button>
    </LocalizedForm>
  );
}
