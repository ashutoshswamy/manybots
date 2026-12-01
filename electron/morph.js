// Patch the live DOM to match new markup instead of replacing it. Only what changed is touched, so focus, caret, scroll offsets,
// text selection, the terminal and the browser slot all survive a redraw (rebuilding #app wiped them, which is what made
// scrollbars jump back to the top and typed text fight the state).
(() => {
  const same = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && (a.nodeType !== 1 || !(a.id || b.id) || a.id === b.id);

  function attrs(a, b) {
    const skipStyle = a.nodeName === "TEXTAREA"; // its height is set from its content
    for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && !(skipStyle && name === "style")) a.removeAttribute(name);
    for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value && !(skipStyle && name === "style")) a.setAttribute(name, value);
  }

  function field(a, b) {
    if (a.nodeName === "TEXTAREA") { if (a.value !== b.value) a.value = b.value; return; }
    if (a.type === "checkbox" || a.type === "radio") { if (a.checked !== b.hasAttribute("checked")) a.checked = b.hasAttribute("checked"); return; }
    // Typed text is state the renderer already holds; an input with no binding keeps what the person typed while it has focus.
    if (a.value !== b.value && (a.dataset.bind || a !== document.activeElement)) a.value = b.value;
  }

  function kids(a, b) {
    const bs = [...b.childNodes];
    bs.forEach((y, i) => {
      const x = a.childNodes[i];
      if (!x) a.appendChild(y);
      else if (!same(x, y)) a.replaceChild(y, x);
      else if (x.nodeType !== 1) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; }
      else if (!(x.isEqualNode(y) && !x.querySelector("textarea,input"))) node(x, y);
    });
    while (a.childNodes.length > bs.length) a.removeChild(a.lastChild);
  }

  function node(a, b) {
    attrs(a, b);
    if (a.nodeName === "INPUT" || a.nodeName === "TEXTAREA") return field(a, b);
    if (a.hasAttribute("data-keep")) return; // children belong to someone else (xterm, the browser slot)
    kids(a, b);
  }

  window.morph = (root, html) => {
    const t = document.createElement("template"); t.innerHTML = html;
    kids(root, t.content);
  };
})();
