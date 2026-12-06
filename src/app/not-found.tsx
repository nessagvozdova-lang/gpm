"use client";
import { useTranslate, LocalizedForm } from "@/components/localization";
import Link from "next/link";
export default function NotFound() {
  const tr = useTranslate();
  return (
    <div className="empty-state">
      <span className="eyebrow">{tr("A SMALL DETOUR / 404")}</span>
      <h1>{tr("This way, instead.")}</h1>
      <p>{tr("That page has moved on. There’s still plenty to discover.")}</p>
      <Link className="btn btn-primary" href="/shop">
        {tr("Explore the collection →")}{" "}
      </Link>
    </div>
  );
}
