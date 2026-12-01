import Link from "next/link";
import { SignIn } from "@clerk/nextjs";
import { Wordmark } from "@/app/_landing/wordmark";

export default function Page() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-6 bg-bg p-6 text-fg">
      <Wordmark className="text-2xl" />
      <SignIn appearance={{ elements: { rootBox: { width: "100%", maxWidth: "25rem" }, cardBox: { width: "100%", maxWidth: "100%" } } }} fallbackRedirectUrl="/dashboard" signUpUrl="/sign-up" />
      <p className="text-sm text-muted">New to manybots? <Link href="/sign-up" className="font-medium text-accent hover:underline">Create an account</Link></p>
    </main>
  );
}
