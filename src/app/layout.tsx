import { db } from "@/lib/db";
import type { Metadata } from "next";
import { Suspense } from "react";
import { StoreProvider } from "@/components/store-provider";
import { Header, Footer } from "@/components/shell";
import "./globals.css";
import { Analytics } from "@/components/analytics";
import { cookies } from "next/headers";
import { getLocale } from "@/lib/locale-server";
import { seoCopy, brandPreviewImage } from "@/lib/seo";
import { LocalizedText } from "@/components/localization";
import { getDeliverySnapshot } from "@/lib/delivery-server";
const baseMetadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
  applicationName: "GPM bags",
  title: { default: seoCopy.en.homeTitle, template: "%s | GPM bags" },
  description: seoCopy.en.description,
  openGraph: {
    title: seoCopy.en.homeTitle,
    description: seoCopy.en.description,
    siteName: "GPM bags",
    images: [brandPreviewImage],
    type: "website",
  },
  robots:
    process.env.NODE_ENV === "production"
      ? { index: true, follow: true }
      : { index: false, follow: false },
};
export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const copy = seoCopy[locale];
  return {
    ...baseMetadata,
    verification: process.env.GOOGLE_SITE_VERIFICATION
      ? { google: process.env.GOOGLE_SITE_VERIFICATION }
      : undefined,
    title: {
      default: copy.homeTitle,
      template: "%s | GPM bags",
    },
    description: copy.description,
    openGraph: {
      ...baseMetadata.openGraph,
      title: copy.homeTitle,
      description: copy.description,
      locale: locale === "ru" ? "ru_RU" : locale === "ro" ? "ro_RO" : "en_IE",
    },
  };
}
export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const preferences = await cookies();
  const savedLocale = preferences.get("gpm_locale")?.value;
  const locale =
    savedLocale === "ru" || savedLocale === "ro" ? savedLocale : "en";
  const currency = "MDL";
  const delivery = await getDeliverySnapshot();
  const categories = await db.category.findMany({
    where: {
      slug: { in: ["suitcases", "backpacks", "sports-bags", "travel-bags"] },
    },
  });
  return (
    <html lang={locale}>
      <body>
        <StoreProvider
          initialLocale={locale}
          initialCurrency={currency}
          initialDeliverySettings={delivery.settings}
          initialDeliveryNow={delivery.now}
        >
          <a className="skip-link" href="#main-content">
            <LocalizedText text="Skip to content" />
          </a>
          <Suspense>
            <Header categories={categories} />
          </Suspense>
          <main id="main-content">{children}</main>
          <Footer />
          <Analytics />
        </StoreProvider>
      </body>
    </html>
  );
}
