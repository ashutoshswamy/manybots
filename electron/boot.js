md.request = (lang, code) => mb.highlight(code, lang);
md.onhl = () => schedule();
(async () => {
  const b = await mb.boot();
  Object.assign(S, { acct: b.account, theme: b.theme, history: b.history, server: b.server, platform: b.platform, version: b.version });
  S.theme.family = FAMILIES[famIndex(S.theme.family)].name;
  S.welcome = !b.account;
  document.body.classList.toggle("mac", b.platform === "darwin");
  applyTheme(); render();
  mb.agents().then((a) => { S.agents = a; render(); });
  mb.onLoginDone((a) => { S.loggingIn[a] = false; mb.agents().then((x) => { S.agents = x; render(); }); });
  mb.prefsGet().then((x) => { S.prefs = x; render(); });
  mb.onApproval((sid, denials) => { const s = S.sessions.get(sid); if (s) { s.lines.push({ k: "approval", denials, state: "ask" }); schedule(); } });
  setInterval(tickClocks, 1000);
  mb.budgetGet().then((x) => (S.budget = x)); mb.promptsGet().then((x) => (S.prompts = x)); mb.indexGet().then((x) => (S.index = x));
  AGENTS.forEach(loadCfg);
  mb.onSigninUrl((u) => { S.signinUrl = u; schedule(); });
  mb.update().then((u) => { if (u) { S.update = u.version; render(); } });
})();
