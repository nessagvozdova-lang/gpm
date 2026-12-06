"use client";
import { useTranslate, LocalizedForm } from "@/components/localization";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const tr = useTranslate();
  return (
    <div className="empty-state">
      <h1>{tr("A small pause in the journey.")}</h1>
      <p>{tr("Something went wrong loading this page. Please try again.")}</p>
      <button className="btn btn-primary" onClick={reset}>
        {tr("Try again")}{" "}
      </button>
    </div>
  );
}
