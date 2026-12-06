/** Evidence known from ASSETS.md; never misrepresent generated concepts as stock photos. */
export const baselineFlags = [
  {
    id: "inventory-photography",
    kind: "IMAGE",
    location: "public/images/*-gpm.jpg",
    status: "UNVERIFIED",
    evidence:
      "ASSETS.md records ImageGen development concepts. Actual inventory photographs and commercial clearance required before launch.",
  },
  {
    id: "product-materials",
    kind: "CLAIM",
    location: "Product descriptions, materials and editorial captions",
    status: "UNVERIFIED",
    evidence:
      "Development seed descriptions require supplier evidence. Origin and operation since 1995 are operator-provided assertions, not certification.",
  },
  {
    id: "provider-contracts",
    kind: "SDK",
    location: "Supabase / Stripe / Resend / Cloudinary",
    status: "UNVERIFIED",
    evidence:
      "Verify account ownership, DPA, hosting region, transfer safeguards and retention. Analytics remains disabled.",
  },
  {
    id: "open-fonts",
    kind: "FONT",
    location: "public/fonts",
    status: "VERIFIED",
    evidence:
      "Inter and Playfair Display; bundled SIL OFL 1.1 notices; see FONT_LICENSES.md for provenance and file hashes.",
  },
];
