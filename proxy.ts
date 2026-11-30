import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// Only the pages that need a signed-in browser go through Clerk. The marketing page and the /api routes
// (used by the desktop app with its own tokens) must keep working even if Clerk is misconfigured or down.
const needsSignIn = createRouteMatcher(["/dashboard(.*)", "/usage(.*)", "/history(.*)", "/team(.*)", "/settings(.*)", "/auth/desktop(.*)"]);

export default clerkMiddleware(async (auth, req) => {
  if (needsSignIn(req)) await auth.protect();
});

export const config = { matcher: ["/dashboard(.*)", "/usage(.*)", "/history(.*)", "/team(.*)", "/settings(.*)", "/api/account(.*)", "/stats(.*)", "/auth/desktop(.*)", "/sign-in(.*)", "/sign-up(.*)"] };
