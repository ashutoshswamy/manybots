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
  mb.onUpdateProgress?.((p) => { S.updating = `${p}%`; schedule(); });
  // The interface is served by the website. A newer one is picked up on its own from the home screen; with tabs open it asks first.
  mb.onUiUpdate(() => { if (!S.tabs.length) mb.uiReload(); else { S.uiUpdate = true; schedule(); } });
  // Claude asks before an action in Manual and Auto mode: the question shows in the transcript until the owner answers.
  mb.onPermission((sid, a) => { const s = S.sessions.get(sid); if (s) { s.lines.push({ k: "ask", id: a.id, tool: a.tool, input: a.input, state: "ask" }); S.stick = true; schedule(); } });
  // After a reload the main process still holds the open sessions: take them back, their transcripts replay.
  for (const sid of b.open || []) { try { await openJoined(await mb.reopen(sid)); } catch {} }
  mb.update().then((u) => { if (u) { S.update = u.version; render(); } });
})();
