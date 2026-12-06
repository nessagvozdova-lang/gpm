import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "./db";
import { createClient } from "./supabase/server";
import { supabaseConfigured } from "./supabase/config";
export const secret = () => randomBytes(32).toString("hex");
export const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 30,
};
export async function currentUser() {
  if (!supabaseConfigured()) return null;
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user || !user.email) return null;
  if (
    await db.storeSetting.findUnique({
      where: { key: `account-disabled:${user.id}` },
    })
  )
    return null;

  let { data: profile, error: profileError } = await supabase
    .from("gpm_profiles")
    .select("display_name,role")
    .eq("user_id", user.id)
    .maybeSingle();
  if (profileError)
    throw new Error("Your account profile could not be loaded.");
  if (!profile) {
    const displayName = String(
      user.user_metadata?.full_name || user.email.split("@")[0],
    ).slice(0, 120);
    const inserted = await supabase
      .from("gpm_profiles")
      .insert({ user_id: user.id, display_name: displayName, role: "CUSTOMER" })
      .select("display_name,role")
      .single();
    if (inserted.error) {
      const retried = await supabase
        .from("gpm_profiles")
        .select("display_name,role")
        .eq("user_id", user.id)
        .single();
      if (retried.error)
        throw new Error("Your account profile could not be created.");
      profile = retried.data;
    } else profile = inserted.data;
  }
  if (!profile || !["CUSTOMER", "ADMIN"].includes(profile.role)) return null;
  const email = user.email.toLowerCase();
  const existing = await db.user.findUnique({ where: { email } });
  if (existing && existing.supabaseId !== user.id) {
    if (existing.supabaseId || !user.email_confirmed_at)
      throw new Error("This account requires support to link.");
    return db.user.update({
      where: { id: existing.id },
      data: {
        supabaseId: user.id,
        name: profile.display_name,
        email,
        role: profile.role,
      },
    });
  }
  return db.user.upsert({
    where: { supabaseId: user.id },
    create: {
      supabaseId: user.id,
      email,
      name: profile.display_name,
      role: profile.role,
    },
    update: { email, name: profile.display_name, role: profile.role },
  });
}
export async function cartId() {
  const jar = await cookies();
  let id = jar.get("gpm_cart")?.value;
  if (!id || !/^[a-f0-9]{64}$/.test(id)) {
    id = secret();
    jar.set("gpm_cart", id, cookieOptions);
  }
  await db.cart.upsert({ where: { id }, create: { id }, update: {} });
  return id;
}
export async function limit(key: string, max = 20, windowMs = 60000) {
  const now = new Date();
  const row = await db.rateLimit.upsert({
    where: { key },
    create: { key, count: 1, resetAt: new Date(Date.now() + windowMs) },
    update: { count: { increment: 1 } },
  });
  if (row.resetAt < now) {
    await db.rateLimit.update({
      where: { key },
      data: { count: 1, resetAt: new Date(Date.now() + windowMs) },
    });
    return;
  }
  if (row.count > max)
    throw new Error("Too many attempts. Please try again shortly.");
}
