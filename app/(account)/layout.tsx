import { ClerkProvider } from "@clerk/nextjs";
import { Suspense } from "react";

// Clerk wraps only the pages that need a signed-in browser, so the API works even before keys are set.
export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense>
      <ClerkProvider appearance={{ variables: {
        colorPrimary: "var(--c-accent)", colorPrimaryForeground: "var(--c-on-accent)", colorBackground: "var(--c-surface)", colorForeground: "var(--c-text)",
        colorMuted: "var(--c-raised)", colorMutedForeground: "var(--c-muted)", colorInputForeground: "var(--c-text)", colorNeutral: "var(--c-text)",
        colorDanger: "var(--c-danger)", colorSuccess: "var(--c-ok)", colorWarning: "var(--c-warn)",
        borderRadius: "8px", fontFamily: "var(--font-dm-sans), ui-sans-serif, system-ui, sans-serif",
      }, elements: { rootBox: { width: "100%", maxWidth: "25rem" }, cardBox: { width: "100%", maxWidth: "100%" } } }}>{children}</ClerkProvider>
    </Suspense>
  );
}
