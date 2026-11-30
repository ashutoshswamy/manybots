import Link from "next/link";

/** The mark: a bot with two echoes behind it. Takes the accent colour of whichever theme it sits in. */
export const Mark = ({ className = "size-6" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={`${className} text-accent`} aria-hidden>
    <path d="M2 9V5a3 3 0 0 1 3-3h6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/><path d="M5 12V8a3 3 0 0 1 3-3h6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/><path fill="currentColor" fillRule="evenodd" d="M11 8h7a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-7a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3ZM12 12.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6ZM17 12.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Z"/>
  </svg>
);

/** The name is always lowercase: manybots. */
export const Wordmark = ({ className = "" }: { className?: string }) => (
  <Link href="/" className={`inline-flex items-center gap-2 font-display text-xl font-bold tracking-tight ${className}`}><Mark />manybots</Link>
);
