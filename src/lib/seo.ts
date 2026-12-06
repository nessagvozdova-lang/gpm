export const brandPreviewImage = {
  url: "/images/gpm-brand-logo.jpg",
  width: 1290,
  height: 1128,
  type: "image/jpeg",
  alt: "GPM bags — логотип бренда",
};

import type { Locale } from "./i18n";

// Public search copy follows the same languages as the storefront.
export const seoCopy = {
  en: {
    homeTitle: "GPM bags — Bags, backpacks & luggage made in Moldova",
    description:
      "GPM bags: bags, backpacks, suitcases and travel bags made in Moldova since 1995. Explore the collection with delivery across Moldova. Prices in MDL.",
    catalogTitle: "Bags, backpacks & suitcases | GPM bags Moldova",
    catalogDescription:
      "Shop GPM bags: backpacks, suitcases, sports bags, travel bags and carry-on cases. Moldovan production since 1995. Delivery across Moldova, prices in MDL.",
    catalogHeading: "Bags, backpacks and luggage by GPM",
    aboutTitle: "About GPM bags — Made in Moldova since 1995",
    aboutDescription:
      "Discover GPM bags, a Moldovan bag manufacturer since 1995. We choose every detail to make bags, backpacks and travel essentials you can rely on.",
    contactTitle: "Contact GPM bags | Moldova",
    contactDescription:
      "Contact GPM bags with questions about bags, backpacks, suitcases, orders and delivery across Moldova. Find our official social media profiles.",
    shippingTitle: "Delivery across Moldova | GPM bags",
    shippingDescription:
      "GPM bags delivery across Moldova within 3 days and same-day express in Chișinău. See current delivery prices and free delivery offers.",
  },
  ru: {
    homeTitle: "GPM bags — Сумки, рюкзаки и чемоданы из Молдовы",
    description:
      "GPM bags — сумки, рюкзаки, чемоданы и дорожные сумки молдавского производства с 1995 года. Доставка по Молдове. Цены в молдавских леях.",
    catalogTitle: "Сумки, рюкзаки и чемоданы GPM | Каталог в Молдове",
    catalogDescription:
      "Каталог GPM bags: рюкзаки, чемоданы, спортивные и дорожные сумки, боксы для ручной клади. Молдавское производство с 1995 года. Доставка по Молдове.",
    catalogHeading: "Сумки, рюкзаки и чемоданы GPM",
    aboutTitle: "О GPM bags — Производство в Молдове с 1995 года",
    aboutDescription:
      "GPM bags — молдавский производитель сумок с 1995 года. Выбираем каждую деталь и создаём надёжные сумки, рюкзаки и изделия для путешествий.",
    contactTitle: "Контакты GPM bags | Молдова",
    contactDescription:
      "Свяжитесь с GPM bags по вопросам сумок, рюкзаков, чемоданов, заказов и доставки по Молдове. Наши официальные страницы в социальных сетях.",
    shippingTitle: "Доставка по Молдове | GPM bags",
    shippingDescription:
      "Доставка GPM bags по Молдове до 3 дней и экспресс по Кишинёву в течение дня. Актуальная стоимость и условия бесплатной доставки.",
  },
  ro: {
    homeTitle: "GPM bags — Genți, rucsacuri și valize fabricate în Moldova",
    description:
      "GPM bags: genți, rucsacuri, valize și genți de voiaj fabricate în Moldova din 1995. Descoperă colecția cu livrare în Moldova. Prețuri în lei moldovenești.",
    catalogTitle: "Genți, rucsacuri și valize GPM | Catalog în Moldova",
    catalogDescription:
      "Catalog GPM bags: rucsacuri, valize, genți sport, genți de voiaj și vanity case pentru bagajul de mână. Producție în Moldova din 1995. Livrare în Moldova.",
    catalogHeading: "Genți, rucsacuri și valize GPM",
    aboutTitle: "Despre GPM bags — Fabricat în Moldova din 1995",
    aboutDescription:
      "GPM bags este un producător de genți din Moldova, din 1995. Alegem fiecare detaliu pentru genți, rucsacuri și articole de călătorie de încredere.",
    contactTitle: "Contacte GPM bags | Moldova",
    contactDescription:
      "Contactează GPM bags pentru întrebări despre genți, rucsacuri, valize, comenzi și livrare în Moldova. Descoperă paginile noastre oficiale pe rețelele sociale.",
    shippingTitle: "Livrare în Moldova | GPM bags",
    shippingDescription:
      "Livrare GPM bags în Moldova în 3 zile și expres în Chișinău în aceeași zi. Consultă tarifele actuale și ofertele de livrare gratuită.",
  },
} satisfies Record<Locale, Record<string, string>>;

export function homeHeading(heading: string) {
  return /\bgpm\b/i.test(heading) ? heading : `GPM bags — ${heading}`;
}

export function brandStructuredData(base: string, locale: Locale) {
  const url = new URL("/", base).href;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${url}#organization`,
        name: "GPM",
        alternateName: "GPM bags",
        url,
        logo: new URL(brandPreviewImage.url, base).href,
        foundingDate: "1995",
        sameAs: [
          "https://www.instagram.com/gpm_md/",
          "https://www.facebook.com/share/1CjRXbwcXo/",
          "https://www.tiktok.com/@gpm_md",
        ],
      },
      {
        "@type": "WebSite",
        "@id": `${url}#website`,
        url,
        name: "GPM bags",
        alternateName: "GPM",
        inLanguage: locale,
        publisher: { "@id": `${url}#organization` },
      },
    ],
  };
}
