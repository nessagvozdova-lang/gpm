"use client";

import { ArrowUpRight } from "lucide-react";
import { useTranslate } from "./localization";
import { storeLocation } from "@/lib/store-location";

export function StoreLocation() {
  const tr = useTranslate();
  return (
    <section className="footer-location" aria-label={tr("Our store in Chișinău")}>
      <h3>{tr("Our store in Chișinău")}</h3>
      <address>
        <strong>GPM · {tr("SOIUZ shopping centre · boutique 221")}</strong>
        <span>{tr("Chișinău, 1 Alecu Russo Street")}</span>
      </address>
      <iframe
        src={`${storeLocation.embedUrl}&hl=${tr.locale}`}
        title={tr("GPM store on Google Maps")}
        loading="lazy"
        referrerPolicy="no-referrer"
        allowFullScreen
      />
      <a
        className="location-directions"
        href={storeLocation.directionsUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        {tr("Get directions")}
        <ArrowUpRight size={17} aria-hidden="true" />
      </a>
    </section>
  );
}
