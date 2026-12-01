import { SignUp } from "@clerk/nextjs";
import { Wordmark } from "@/app/_landing/wordmark";

export default function Page() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-6 bg-bg p-6 text-fg">
      <Wordmark className="text-2xl" />
      <SignUp appearance={{ elements: { rootBox: { width: "100%", maxWidth: "25rem" }, cardBox: { width: "100%", maxWidth: "100%" } } }} fallbackRedirectUrl="/dashboard" signInUrl="/sign-in" />
    </main>
  );
}
