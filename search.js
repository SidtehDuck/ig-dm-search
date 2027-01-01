// Searches the open Instagram chat by reading the page and scrolling up, as you would by hand.
// Avoids Instagram's class names (they change weekly): the chat is found from the typing box.
(() => {
  const STEP_MS = 250; // between scroll steps
  const LOAD_MS = 10000; // wait for older messages before calling it the end
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const inChat = () => /^\/direct\/t\//.test(location.pathname);

  const icon = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const GLASS = icon('<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5.5 5.5"/>');
  const BUTTON = `button { display:flex; padding:8px; margin:0; color:inherit; background:none; border:0; border-radius:8px; cursor:pointer }
      button:hover { opacity:.6 }
      button:focus-visible { outline:2px solid #0095f6; outline-offset:-2px }`;

  // The button lives in the chat header, next to the call icons.
  const btnHost = document.createElement("div");
  const btnRoot = btnHost.attachShadow({ mode: "open" });
  btnRoot.innerHTML = `<style>${BUTTON}</style><button title="Search this chat" aria-label="Search this chat">${GLASS}</button>`;

  // The bar sits right under the header, as wide as the chat.
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;z-index:2147483647;display:none";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `
    <style>
      #bar { display:flex; align-items:center; gap:4px; padding:8px 12px; font:14px system-ui,sans-serif;
             border-bottom:1px solid color-mix(in srgb, currentColor 15%, transparent) }
      label { flex:1; min-width:0; display:flex; align-items:center; gap:10px; padding:0 14px; height:38px;
              border-radius:19px; background:color-mix(in srgb, currentColor 10%, transparent) }
      label svg { width:16px; height:16px; flex:none; opacity:.6 }
      input { flex:1; min-width:0; font:inherit; color:inherit; background:none; border:0; outline:0 }
      input::placeholder { color:inherit; opacity:.6 }
      #msg { flex:none; max-width:55%; opacity:.6; font-size:12px }
      ${BUTTON}
      #bar button svg { width:20px; height:20px }
    </style>
    <div id="bar">
      <label>${GLASS}<input id="q" placeholder="Search this chat" aria-label="Search this chat" autocomplete="off"><span id="msg" role="status"></span></label>
      <button id="older" title="Older match (Enter)" aria-label="Older match">${icon('<path d="m5 15 7-7 7 7"/>')}</button>
      <button id="newer" title="Newer match (Shift+Enter)" aria-label="Newer match">${icon('<path d="m5 9 7 7 7-7"/>')}</button>
      <button id="close" title="Close (Esc)" aria-label="Close search">${icon('<path d="M5 5l14 14M19 5 5 19"/>')}</button>
    </div>`;
  const $ = (id) => root.getElementById(id);
  document.documentElement.append(host);

  let run = 0; // bumping this cancels the search in progress
  let busy = false;
  let query = "", path = "", seen = new WeakSet(), hits = [], at = -1, marked = null;

  const say = (t) => ($("msg").textContent = t);
  const mark = (el) => {
    if (marked) marked.style.outline = marked.style.borderRadius = "";
    marked = el;
    if (el) {
      el.style.outline = "3px solid #ffd60a";
      el.style.borderRadius = "6px";
      // not scrollIntoView: that also scrolls the page and pushes the header away
      const list = findList();
      if (!list) return;
      const r = el.getBoundingClientRect(), l = list.getBoundingClientRect();
      list.scrollBy({ top: r.top + r.height / 2 - l.top - l.height / 2, behavior: "instant" });
    }
  };
  const reset = () => {
    run++;
    busy = false;
    mark(null);
    seen = new WeakSet();
    hits = [];
    at = -1;
    say("");
  };

  // Walk up from the typing box until an ancestor also holds a big scrolling area: that's the message list.
  function findList() {
    const box = [...document.querySelectorAll('[contenteditable="true"], textarea')].find((b) => b.offsetWidth);
    for (let p = box?.parentElement; p && p !== document.body; p = p.parentElement) {
      const lists = [...p.querySelectorAll("div")].filter(
        (e) => !e.contains(box) && e.clientHeight > 150 && e.clientWidth > 200 && /auto|scroll/.test(getComputedStyle(e).overflowY));
      if (lists.length) return lists.sort((a, b) => b.clientHeight * b.clientWidth - a.clientHeight * a.clientWidth)[0];
    }
  }

  // Lowest (newest) match not shown yet.
  function nextHit(list, needle) {
    const walk = document.createTreeWalker(list, NodeFilter.SHOW_TEXT);
    const tried = new Set();
    let best = null, bestTop = -Infinity;
    while (walk.nextNode()) {
      const parent = walk.currentNode.parentElement;
      const block = parent.closest('[dir="auto"]');
      const el = block && list.contains(block) ? block : parent;
      if (tried.has(el) || seen.has(el)) continue;
      tried.add(el);
      if (!el.textContent.toLowerCase().includes(needle)) continue;
      const r = el.getBoundingClientRect();
      if (r.height && r.top > bestTop) [best, bestTop] = [el, r.top];
    }
    return best;
  }

  // Scroll up one screen; at the top, wait for older messages. False means there are none.
  async function goUp(list, alive) {
    const before = list.scrollTop;
    const height = list.scrollHeight;
    list.scrollBy({ top: -list.clientHeight * 0.8, behavior: "instant" });
    await sleep(STEP_MS);
    if (Math.abs(list.scrollTop - before) > 1 || list.scrollHeight > height + 40) return true;
    for (let t = 0; t < LOAD_MS && alive(); t += STEP_MS) {
      // a small nudge, in case Instagram only loads on a scroll event
      if (t % 2000 === 0) {
        list.scrollBy({ top: 30, behavior: "instant" });
        await sleep(50);
        list.scrollBy({ top: -60, behavior: "instant" });
      }
      await sleep(STEP_MS);
      if (list.scrollHeight > height + 40) return true;
    }
    return false;
  }

  async function older() {
    const q = $("q").value.trim().toLowerCase();
    if (!q || busy) return;
    if (q !== query || path !== location.pathname) {
      reset();
      query = q;
      path = location.pathname;
    }
    if (at < hits.length - 1) return show(at + 1);
    const me = ++run;
    const alive = () => run === me && path === location.pathname;
    busy = true;
    say("Searching…");
    try {
      for (let screens = 0; alive(); screens++) {
        const list = findList();
        if (!list) return say("Can't find the messages on this page.");
        const el = nextHit(list, q);
        if (el) {
          seen.add(el);
          hits.push(el);
          return show(hits.length - 1);
        }
        if (screens) say(`Searching… ${screens} screens back`);
        if (!(await goUp(list, alive)) && alive()) {
          if (nextHit(list, q)) continue;
          return say(hits.length ? "No older matches." : "Not found. No older messages loaded.");
        }
      }
    } finally {
      if (run === me) busy = false;
    }
  }

  function show(i) {
    if (!hits[i]?.isConnected) return say("Instagram unloaded that one. Press Enter in a fresh search.");
    at = i;
    mark(hits[i]);
    say(`Match ${i + 1}`);
  }
  const newer = () => !busy && (at > 0 ? show(at - 1) : say("That's the newest match."));

  // Header icons: the row of ~24px icons above the messages, read from the right edge until a wide gap.
  function headerIcons(list) {
    const l = list.getBoundingClientRect();
    const all = [...document.querySelectorAll("svg")]
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width >= 18 && r.width <= 32 && r.top >= l.top - 110 && r.bottom <= l.top + 4 && r.left >= l.left && r.right <= l.right + 4)
      .sort((a, b) => b.r.left - a.r.left);
    const row = all.slice(0, 1);
    for (const i of all.slice(1)) {
      const prev = row[row.length - 1].r;
      if (prev.left - i.r.right > 40 || Math.abs(prev.top - i.r.top) > 8) break;
      row.push(i);
    }
    // on the left it's the name, not the buttons
    return row.length && row[0].r.right > l.left + l.width * 0.6 ? row.map((i) => i.el) : [];
  }

  function placeButton(list) {
    const icons = headerIcons(list);
    const first = icons[icons.length - 1];
    if (first) {
      btnHost.style.cssText = `flex:none;align-self:center;color:${getComputedStyle(first).color}`;
      let child = first.closest('[role="button"], button, a') || first;
      // Climb until the button really lands on the same line, just left of the icons.
      for (let n = 0; n < 6 && child.parentElement && !child.contains(list); n++, child = child.parentElement) {
        if (!icons.every((i) => child.parentElement.contains(i))) continue;
        child.before(btnHost);
        const b = btnHost.getBoundingClientRect(), f = first.getBoundingClientRect();
        if (Math.abs(b.top + b.height / 2 - f.top - f.height / 2) < 4 && b.right <= f.left + 2 && f.left - b.right < 40) return true;
      }
      btnHost.remove();
    }
    return false;
  }

  function placeBar(list) {
    const r = list.getBoundingClientRect();
    let bg = "", p = list;
    for (; p && !bg; p = p.parentElement) {
      const c = getComputedStyle(p).backgroundColor;
      if (!/^rgba\(.*, 0\)$|^transparent$/.test(c)) bg = c;
    }
    Object.assign(host.style, { left: r.left + "px", top: r.top + "px", width: list.clientWidth + "px",
      background: bg || "Canvas", color: getComputedStyle(btnHost).color });
  }

  const isOpen = () => host.style.display !== "none";
  const toggle = (open) => {
    const list = open && findList();
    if (list) placeBar(list);
    host.style.display = list ? "block" : "none";
    reset();
    if (list) $("q").select();
    else if (!open) btnRoot.querySelector("button").blur();
  };

  btnRoot.querySelector("button").onclick = (e) => {
    e.stopPropagation();
    toggle(!isOpen());
  };
  $("close").onclick = () => toggle(false);
  $("older").onclick = older;
  $("newer").onclick = newer;
  $("q").oninput = reset; // typing cancels a running search
  for (const type of ["keydown", "keyup", "keypress"])
    root.addEventListener(type, (e) => {
      e.stopPropagation(); // keep Instagram's shortcuts out of the search box
      if (type !== "keydown" || e.isComposing) return;
      if (e.key === "Escape") toggle(false);
      if (e.key === "Enter" && e.target === $("q")) {
        e.preventDefault();
        e.shiftKey ? newer() : older();
      }
    });

  // Instagram changes chats and redraws the header without reloading the page, so keep checking.
  let last = "", misses = 0;
  function tick() {
    if (location.pathname !== last) {
      last = location.pathname;
      misses = 0;
      toggle(false);
      if (!inChat()) btnHost.remove();
    }
    if (!inChat()) return;
    const placed = btnHost.isConnected && btnHost.offsetWidth;
    if (placed && !isOpen()) return;
    const list = findList();
    if (!list) return;
    if (isOpen()) placeBar(list);
    if (placed || placeButton(list) || ++misses < 10) return;
    // No header icons found: float in the corner rather than vanish.
    const r = list.getBoundingClientRect();
    btnHost.style.cssText = `position:fixed;z-index:2147483646;top:${r.top + 8}px;right:${innerWidth - r.left - list.clientWidth + 8}px;color:${getComputedStyle(list).color}`;
    document.documentElement.append(btnHost);
  }
  setInterval(tick, 400);
  for (const type of ["resize", "scroll"]) addEventListener(type, () => isOpen() && tick());
})();
