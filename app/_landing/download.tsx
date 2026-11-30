import { ArrowDownTrayIcon } from "@heroicons/react/24/outline";

// GITHUB_REPO ("owner/name") overrides the default repo. Files are the assets the release workflow attaches to every GitHub release.
const repo = process.env.GITHUB_REPO ?? "ashutoshswamy/manybots";
const builds = [
  { name: "macOS", kind: "Apple silicon", note: "Open the disk image and drag manybots onto Applications.", files: [["Download .dmg", "manybots-macos-arm64.dmg"]] },
  { name: "Windows", kind: "x86_64", note: "Run the setup. No auto-update yet.", files: [["Download .exe", "manybots-windows-x86_64-setup.exe"]] },
  { name: "Linux", kind: "x86_64 / arm64", note: "The .deb installs with apt. The .tar.gz keeps itself updated: unpack it, run ./manybots/install.sh.", files: [["x86_64 .deb", "manybots-linux-x86_64.deb"], ["arm64 .deb", "manybots-linux-aarch64.deb"], ["x86_64 .tar.gz", "manybots-linux-x86_64.tar.gz"], ["arm64 .tar.gz", "manybots-linux-aarch64.tar.gz"]] },
] as { name: string; kind: string; note: string; files: readonly (readonly [string, string])[] }[];

const primary = "inline-flex h-10 items-center rounded-ui bg-accent px-4 text-sm font-semibold text-on-accent transition-opacity hover:opacity-90 active:translate-y-px";
const quiet = "inline-flex h-10 items-center rounded-ui border border-line px-4 text-sm font-medium text-muted transition-colors hover:border-accent hover:text-fg active:translate-y-px";
const off = "inline-flex h-10 cursor-not-allowed items-center rounded-ui border border-line px-4 text-sm font-medium text-faint";

/** One panel, one row per platform: the installer is the loud button, the archives are quiet. */
export function DownloadCard() {
  const url = (f: string) => `https://github.com/${repo}/releases/latest/download/${f}`;
  return (
    <div className="overflow-hidden rounded-ui border border-line bg-surface">
      <ul className="divide-y divide-line">
        {builds.map((b) => (
          <li key={b.name} className="p-5">
            <div className="flex items-baseline justify-between gap-4">
              <span className="display text-xl">{b.name}</span>
              <span className="font-mono text-[11px] uppercase tracking-wider text-faint">{b.kind}</span>
            </div>
            <p className="mt-1 text-sm text-muted">{repo ? b.note : "Not published yet."}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {b.files.map(([label, file], n) => repo ? (
                <a key={file} href={url(file)} className={n === 0 ? primary : quiet}>
                  {n === 0 && <ArrowDownTrayIcon className="mr-2 size-4" aria-hidden />}{label}
                </a>
              ) : <span key={file} className={off} aria-disabled>{label}</span>)}
            </div>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-raised px-5 py-3 text-xs text-faint">
        <span>Browser and voice input: macOS only for now.</span>
        {repo && <a className="underline hover:text-fg" href={`https://github.com/${repo}/releases/latest`}>All releases and checksums</a>}
      </div>
    </div>
  );
}
