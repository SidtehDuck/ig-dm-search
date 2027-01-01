// Searches the open Instagram chat by reading the page and scrolling up, as you would by hand.
// Avoids Instagram's class names (they change weekly): the chat is found from the typing box.
(() => {
  const STEP_MS = 250; // between scroll steps
  const LOAD_MS = 10000; // wait for older messages before calling it the end
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const inChat = () => /^\/direct\/t\//.test(location.pathname);

  const host = document.createElement("div");
  host.style.cssText = "position:fixed;right:16px;top:84px;z-index:2147483647;display:none";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `
    <style>
      div { display:flex; gap:6px; align-items:center; font:14px system-ui; color:#eee; background:#262626;
            border:1px solid #555; border-radius:10px; padding:6px; box-shadow:0 4px 16px #0006 }
      input { width:170px; font:inherit; color:#fff; background:#111; border:1px solid #555; border-radius:6px; padding:5px 8px }
      button { font:inherit; color:#fff; background:#3a3a3a; border:0; border-radius:6px; padding:5px 9px; cursor:pointer }
      button:hover { background:#555 }
      #msg { max-width:230px }
      #msg:empty, [hidden] { display:none }
    </style>
    <button id="open" title="Search this chat">🔍</button>
    <div id="bar" hidden>
      <input id="q" placeholder="Search this chat" aria-label="Search this chat">
      <button id="older" title="Older match (Enter)">↑</button>
      <button id="newer" title="Newer match (Shift+Enter)">↓</button>
      <span id="msg" role="status"></span>
      <button id="close" title="Close (Esc)">✕</button>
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
      el.scrollIntoView({ block: "center" });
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
  const toggle = (open) => {
    $("bar").hidden = !open;
    $("open").hidden = open;
    reset();
    if (open) $("q").focus();
  };

  $("open").onclick = () => toggle(true);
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

  // Instagram changes chats without reloading the page.
  let last = "";
  setInterval(() => {
    if (location.pathname === last) return;
    last = location.pathname;
    host.style.display = inChat() ? "block" : "none";
    reset();
  }, 400);
})();
