import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

/**
 * The whole inbox is staff-only. Refresh the Supabase session on every page
 * and send signed-out visitors to the sign-in page (then back where they were).
 * Signed-in accounts without a staff role get a 404 from the admin layout.
 */
export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path === "/") return NextResponse.redirect(new URL("/admin", request.url));

  const { response, signedIn } = await updateSession(request);
  const adminPage = path === "/admin" || path.startsWith("/admin/");
  if (signedIn === false && adminPage && !path.startsWith("/admin/login")) {
    const to = request.nextUrl.clone();
    to.pathname = "/admin/login";
    to.search = `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    const redirect = NextResponse.redirect(to);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|images/|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)",
  ],
};
