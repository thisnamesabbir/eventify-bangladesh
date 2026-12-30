import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/config";

const publicPaths = new Set([
  "/", "/login", "/register", "/forgot-password", "/reset-password", "/terms", "/auth/callback", "/maintenance",
  "/about", "/contact", "/privacy", "/support", "/applications", "/applications/innovation",
  "/applications/organizer", "/applications/volunteer", "/opportunities", "/partners",
  "/sponsorship", "/sponsors/apply", "/partners", "/campus-ambassador", "/ambassadors", "/ambassadors/apply",
  "/api/public/campus-ambassador",
  "/api/worker-health",
  "/events",
]);

function redirectTo(request: NextRequest, path: string, response?: NextResponse) {
  const destination = new URL(path, request.url);
  const redirectResponse = NextResponse.redirect(destination);

  if (response) {
    for (const cookie of response.cookies.getAll()) {
      const { name, value, ...options } = cookie;
      redirectResponse.cookies.set(name, value, options);
    }
    for (const header of ["cache-control", "expires", "pragma"]) {
      const value = response.headers.get(header);
      if (value) redirectResponse.headers.set(header, value);
    }
  }

  return redirectResponse;
}

function redirectToLogin(request: NextRequest, response?: NextResponse) {
  return redirectTo(request, "/login", response);
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const isPublic =
    publicPaths.has(pathname)
    || /^\/(about|opportunities)\/[^/]+$/.test(pathname)
    || (
      /^\/events\/[^/]+$/.test(pathname)
      && !new Set(["saved", "manage", "registrations", "create"]).has(pathname.split("/")[2])
    )
    || /^\/certificates\/verify\/[^/]+$/.test(pathname)
    || /^\/api\/public\/.+$/.test(pathname);
  const config = getSupabaseConfig();

  if (!config) return isPublic ? NextResponse.next() : redirectToLogin(request);

  let response = NextResponse.next({ request });
  const supabase = createServerClient(config.url, config.key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
      },
    },
  });

  const { data, error } = await supabase.auth.getClaims();
  if (!isPublic && (error || !data?.claims?.sub)) return redirectToLogin(request, response);

  if (!isPublic && data?.claims?.sub) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("account_status")
      .eq("id", data.claims.sub)
      .maybeSingle();
    if (profile && profile.account_status !== "active") {
      return redirectTo(request, "/login?error=account_disabled", response);
    }
  }

  if (!pathname.startsWith("/admin") && pathname !== "/api/worker-health" && !["/login", "/auth/callback", "/maintenance"].includes(pathname)) {
    const { data: flags, error: flagsError } = await supabase.rpc("platform_runtime_flags");
    if (!flagsError && flags?.maintenance_mode === true) return redirectTo(request, "/maintenance", response);
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};