import { NextResponse } from "next/server";
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// Only the pages that need a signed-in browser go through Clerk. The marketing page and the /api routes
// (used by the desktop app with its own tokens) must keep working even if Clerk is misconfigured or down.
const needsSignIn = createRouteMatcher(["/dashboard(.*)", "/usage(.*)", "/history(.*)", "/team(.*)", "/settings(.*)", "/auth/desktop(.*)"]);

const authPage = createRouteMatcher(["/sign-in(.*)", "/sign-up(.*)"]);

// No Frontend API proxy: the browser talks to Clerk's own domain (clerk.manybots.online). The /__clerk proxy answered "host_invalid" in production.
export default clerkMiddleware(async (auth, req) => {
  if (needsSignIn(req)) await auth.protect();
  // Already signed in: the sign-in and sign-up pages have nothing to offer, go to the dashboard.
  else if (authPage(req) && (await auth()).userId) return NextResponse.redirect(new URL("/dashboard", req.url));
});

export const config = { matcher: ["/dashboard(.*)", "/usage(.*)", "/history(.*)", "/team(.*)", "/settings(.*)", "/api/account(.*)", "/stats(.*)", "/auth/desktop(.*)", "/sign-in(.*)", "/sign-up(.*)"] };
