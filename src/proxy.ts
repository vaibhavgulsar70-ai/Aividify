import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PRIVATE = ["/dashboard", "/studio", "/creations", "/editor", "/credits", "/profile", "/help", "/admin"];
const GUEST_ONLY = ["/login", "/register", "/forgot-password"];

const under = (path: string, roots: string[]) => roots.some((r) => path === r || path.startsWith(`${r}/`));

/** Refreshes the session cookie and does the first, optimistic access check. Pages and routes check again. */
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    return under(path, PRIVATE) ? NextResponse.redirect(new URL("/login", request.url)) : NextResponse.next();
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list, headers) {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
        for (const [name, value] of Object.entries(headers ?? {})) response.headers.set(name, value);
      },
    },
  });
  const { data } = await supabase.auth.getUser();

  const redirect = (to: string, next?: string) => {
    const target = new URL(to, request.url);
    if (next) target.searchParams.set("next", next);
    const result = NextResponse.redirect(target);
    for (const cookie of response.cookies.getAll()) result.cookies.set(cookie);
    return result;
  };
  if (!data.user && under(path, PRIVATE)) return redirect("/login", path + request.nextUrl.search);
  if (data.user && under(path, GUEST_ONLY)) return redirect("/dashboard");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|api/webhooks|api/cron|.*\\.(?:svg|png|jpg|jpeg|webp|woff2)$).*)"],
};
