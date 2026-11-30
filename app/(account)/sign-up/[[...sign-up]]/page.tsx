import { SignUp } from "@clerk/nextjs";
import { Wordmark } from "@/app/_landing/wordmark";

export default function Page() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-6 bg-bg p-6 text-fg">
      <Wordmark className="text-2xl" />
      <SignUp fallbackRedirectUrl="/dashboard" signInUrl="/sign-in" />
    </main>
  );
}
