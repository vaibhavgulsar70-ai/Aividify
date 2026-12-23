import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { env, isSupabaseConfigured } from "@/lib/env";
import { safeNext } from "@/lib/safe-next";

/** Finishes email confirmation and password reset links. */
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const [code, tokenHash, type] = [query.get("code"), query.get("token_hash"), query.get("type")];
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const { error } = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : tokenHash && type
        ? await supabase.auth.verifyOtp({ type: type as EmailOtpType, token_hash: tokenHash })
        : { error: true };
    if (!error) return NextResponse.redirect(new URL(safeNext(query.get("next")), env.appUrl));
  }
  return NextResponse.redirect(new URL("/login?problem=link", env.appUrl));
}
