export const CONSENT_KEY = "gpm-consent-v1";
export const CONSENT_VERSION = "2026-11-10.1";
export type Choices = {
  preferences: boolean;
  analytics: boolean;
  marketing: boolean;
};
export function readConsent() {
  try {
    const c = JSON.parse(localStorage.getItem(CONSENT_KEY) || "null");
    return c?.choices &&
      ["preferences", "analytics", "marketing"].every(
        (k) => typeof c.choices[k] === "boolean",
      ) &&
      c?.version === CONSENT_VERSION &&
      Date.now() - c.at < 180 * 86400000
      ? c
      : null;
  } catch {
    return null;
  }
}
export function openCookieSettings() {
  window.dispatchEvent(new Event("gpm-cookie-settings"));
}
export function applyOptionalStorage(choices: Choices) {
  // No optional provider is approved. Block legacy GA globally, including already-loaded pages.
  const id = process.env.NEXT_PUBLIC_ANALYTICS_ID;
  if (id) (window as any)[`ga-disable-${id}`] = true;
  if (!choices.analytics)
    for (const key of document.cookie
      .split(";")
      .map((v) => v.trim().split("=")[0]))
      if (/^(_ga|_gid|_gat)/.test(key)) {
        for (const domain of ["", `; Domain=${location.hostname}`])
          document.cookie = `${key}=; Max-Age=0; Path=/${domain}`;
      }
}
