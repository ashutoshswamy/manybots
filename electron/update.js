// Asks GitHub for the latest release and says whether it is newer. updater.js downloads and installs it.
const REPO = process.env.MANYBOTS_REPO || "ashutoshswamy/manybots";

const parts = (v) => v.replace(/^v/, "").split(".").map((p) => parseInt(p, 10) || 0);
/** Is `a` a later release than `b`? Dotted numbers, so 0.10.0 beats 0.9.0. */
function newer(a, b) {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d > 0;
  }
  return false;
}

/** -> { version, url } when a newer release exists, else null. Errors read as "no update". */
async function check(current) {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) return null;
    const j = await r.json();
    return newer(j.tag_name || "", current) ? { version: j.tag_name.replace(/^v/, ""), url: `https://github.com/${REPO}/releases/latest`, assets: (j.assets || []).map((a) => ({ name: a.name, url: a.browser_download_url })) } : null;
  } catch { return null; }
}

module.exports = { check, newer };
