// Code highlighting with Shiki, run here in the main process (ESM, wasm) so the window stays a plain script.
// One CSS-variables theme: the window's own palette (style.css) colours the tokens, so light/dark/family changes need no re-highlight.
let hl = null;
const cache = new Map(); // "lang\0code" -> inner html, bounded

const boot = () => (hl ||= import("shiki").then(async (s) => {
  const theme = s.createCssVariablesTheme({ name: "css-variables", variablePrefix: "--shiki-", variableDefaults: {}, fontStyle: true });
  return { s, h: await s.createHighlighter({ themes: [theme], langs: [] }) };
}));

/** -> inner html of the <code> element, or null when the language is unknown or the code is huge. */
async function highlight(code, lang) {
  code = String(code); lang = String(lang || "").toLowerCase().trim().split(/[\s{]/)[0];
  if (!lang || code.length > 60000) return null;
  const key = `${lang}\0${code}`;
  if (cache.has(key)) return cache.get(key);
  const { s, h } = await boot();
  if (!(lang in s.bundledLanguages) && !(lang in s.bundledLanguagesAlias)) return null;
  await h.loadLanguage(lang);
  const html = h.codeToHtml(code, { lang, theme: "css-variables" });
  const out = html.slice(html.indexOf("<code>") + 6, html.lastIndexOf("</code>"));
  if (cache.size > 400) cache.delete(cache.keys().next().value);
  cache.set(key, out);
  return out;
}

module.exports = { highlight };
