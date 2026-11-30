import { ClerkProvider } from "@clerk/nextjs";
import { Suspense } from "react";

// Clerk wraps only the pages that need a signed-in browser, so the API works even before keys are set.
export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense>
      <ClerkProvider appearance={{ variables: {
        colorPrimary: "var(--accent)", colorPrimaryForeground: "var(--on-accent)", colorBackground: "var(--surface)", colorForeground: "var(--text)",
        colorMuted: "var(--raised)", colorMutedForeground: "var(--muted)", colorInputForeground: "var(--text)", colorNeutral: "var(--text)",
        colorDanger: "var(--danger)", colorSuccess: "var(--ok)", colorWarning: "var(--warn)",
        borderRadius: "8px", fontFamily: "var(--font-dm-sans), ui-sans-serif, system-ui, sans-serif",
      } }}>{children}</ClerkProvider>
    </Suspense>
  );
}
