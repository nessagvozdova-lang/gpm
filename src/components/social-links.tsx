"use client";

import { ArrowUpRight } from "lucide-react";
import { useTranslate } from "./localization";

const profiles = [
  [
    "Instagram",
    "https://www.instagram.com/gpm_md?gwpx=N3dxYzM1dWV1cXRt&utm_source=qr",
  ],
  ["Facebook", "https://www.facebook.com/share/1CjRXbwcXo/?mibextid=wwXIfr"],
  ["TikTok", "https://www.tiktok.com/@gpm_md"],
] as const;

export function SocialLinks() {
  const tr = useTranslate();
  return (
    <nav className="social-links" aria-label={tr("GPM on social media")}>
      <span className="eyebrow">{tr("GPM on social media")}</span>
      <ul>
        {profiles.map(([name, href]) => (
          <li key={name}>
            <a
              className="text-link"
              href={href}
              target="_blank"
              rel="noopener noreferrer"
            >
              {name} <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
