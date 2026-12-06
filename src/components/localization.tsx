"use client";

import type { ComponentProps } from "react";
import { useLocale } from "./store-provider";
import {
  translate,
  validationText,
  formatCount,
  type CountNoun,
} from "@/lib/localization";

export function useTranslate() {
  const locale = useLocale();
  return Object.assign(<T,>(value: T): T => translate(locale, value), {
    locale,
    count: (count: number, noun: CountNoun) => formatCount(locale, count, noun),
  });
}

export function LocalizedText({ text }: { text: string }) {
  return useTranslate()(text);
}

export function LocalizedForm({
  onInvalidCapture,
  onInputCapture,
  ...props
}: ComponentProps<"form">) {
  const locale = useLocale();
  return (
    <form
      {...props}
      onInvalidCapture={(event) => {
        onInvalidCapture?.(event);
        const field = event.target;
        if (!(
          field instanceof HTMLInputElement ||
          field instanceof HTMLSelectElement ||
          field instanceof HTMLTextAreaElement
        ))
          return;
        if (locale === "en" || event.defaultPrevented) return;
        field.setCustomValidity(validationText(locale, field.validity));
      }}
      onInputCapture={(event) => {
        const field = event.target;
        if (
          field instanceof HTMLInputElement ||
          field instanceof HTMLSelectElement ||
          field instanceof HTMLTextAreaElement
        )
          field.setCustomValidity("");
        onInputCapture?.(event);
      }}
    />
  );
}
