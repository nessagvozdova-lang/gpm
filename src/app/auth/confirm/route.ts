import { NextRequest, NextResponse } from "next/server";
import { type EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/supabase/config";
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  const origin = process.env.APP_URL || request.nextUrl.origin;
  const allowed = ["signup", "recovery", "email", "invite", "email_change"];
  if (token && type && allowed.includes(type)) {
    const client = await createClient();
    const { error } = await client.auth.verifyOtp({
      token_hash: token,
      type: type as EmailOtpType,
    });
    if (!error) {
      const next =
        type === "recovery"
          ? "/reset-password"
          : safeNext(request.nextUrl.searchParams.get("next"));
      return NextResponse.redirect(new URL(next, origin));
    }
  }
  return NextResponse.redirect(new URL("/login?error=confirmation", origin));
}
