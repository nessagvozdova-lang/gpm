export function supabaseConfigured() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}
export function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase Auth is not configured.");
  return { url, key };
}
export function safeNext(value: string | null, fallback = "/account") {
  if (!value?.startsWith("/") || /[\\\t\r\n]/.test(value)) return fallback;

  const base = "https://gpm.invalid";
  try {
    const target = new URL(value, base);
    return !value.startsWith("//") && target.origin === base ? value : fallback;
  } catch {
    return fallback;
  }
}
