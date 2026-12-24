// Code that runs inside the page. `install` is serialised with toString(), so it must not use
// anything from this module's scope (types are stripped, the rest is plain browser JS).
// It keeps one registry per document (non-enumerable symbol on window): element refs that stay
// valid between snapshots and between tb processes, and the last snapshot for diffs.
/* eslint-disable */
declare const window: any, document: any, location: any, getComputedStyle: any, MutationObserver: any, Node: any, requestAnimationFrame: any, innerWidth: number, innerHeight: number;

export const KEY = 'tb.page.1';

function install(key: string) {
  const w = window as any;
  const sym = Symbol.for(key);
  if (w[sym]) return w[sym];

  const refs = new Map<string, any>();      // e12 -> { el: WeakRef, tag, label }
  const ids = new WeakMap<any, string>();   // element -> e12
  let counter = 0;
  const last: Record<string, string[]> = {}; // snapshot lines the reader has already seen
  const clean = (s: any) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  const INTERACTIVE = 'a[href],button,input,select,textarea,summary,[contenteditable=""],[contenteditable=true],[role=button],[role=link],[role=tab],[role=menuitem],[role=menuitemcheckbox],[role=menuitemradio],[role=checkbox],[role=radio],[role=switch],[role=option],[role=combobox],[role=textbox],[role=searchbox],[role=slider],[role=treeitem],[onclick]';
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'SVG', 'svg', 'CANVAS', 'OBJECT', 'EMBED']);
  const isEl = (n: any) => n && n.nodeType === 1;

  // --- finding elements -------------------------------------------------------------------
  /** Every document reachable without another process: this one and same-origin iframes. */
  const frameDoc = (el: any) => { try { return el.contentDocument; } catch { return null; } };
  function* roots(root: any): Generator<any> {
    yield root;
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) yield* roots(el.shadowRoot);
      else if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') { const d = frameDoc(el); if (d?.documentElement) yield* roots(d); }
    }
  }
  const visible = (el: any) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none';
  };
  const firstVisible = (list: any) => { let first = null; for (const el of list) { if (visible(el)) return el; first ??= el; } return first; };
  const byText = (want: string) => {
    const t = clean(want).toLowerCase();
    let contains: any = null;
    for (const root of roots(document)) {
      for (const el of root.querySelectorAll(INTERACTIVE)) {
        if (!visible(el)) continue;
        const l = label(el).toLowerCase();
        if (l === t) return el;
        if (l.includes(t) && (!contains || l.length < label(contains).length)) contains = el;
      }
    }
    if (contains) return contains;
    // Not a control: the smallest visible element holding the text.
    let best: any = null;
    for (const root of roots(document)) for (const el of root.querySelectorAll('body *')) {
      if (SKIP.has(el.tagName) || !clean(el.textContent).toLowerCase().includes(t) || !visible(el)) continue;
      if (!best || el.textContent.length <= best.textContent.length) best = el;
    }
    return best;
  };
  /** «e12», «text=Sign in» or a CSS selector (also inside open shadow roots and same-origin frames). */
  const find = (target: string): any => {
    if (/^e\d+$/.test(target)) {
      const r = refs.get(target);
      if (!r) return null;
      const el = r.el.deref();
      if (el?.isConnected) return el;
      // Re-rendered by the framework: take the element only when it is the one with the same tag and label.
      let twin: any = null;
      for (const root of roots(document)) for (const c of root.querySelectorAll(r.tag)) {
        if (!visible(c) || label(c) !== r.label) continue;
        if (twin) return null;
        twin = c;
      }
      if (twin && r.label) { refs.set(target, { ...r, el: new WeakRef(twin) }); ids.set(twin, target); return twin; }
      return null;
    }
    if (target.startsWith('text=')) return byText(target.slice(5));
    const direct = document.querySelectorAll(target);
    if (direct.length) return firstVisible(direct);
    for (const root of roots(document)) { if (root === document) continue; const l = root.querySelectorAll(target); if (l.length) return firstVisible(l); }
    return null;
  };
  const findAll = (target: string): any[] => {
    if (/^e\d+$|^text=/.test(target)) { const el = find(target); return el ? [el] : []; }
    const out: any[] = [];
    for (const root of roots(document)) out.push(...root.querySelectorAll(target));
    return out;
  };

  // --- describing elements ----------------------------------------------------------------
  const kindOf = (el: any) => {
    const role = el.getAttribute('role');
    if (role) return role;
    const tag = el.tagName.toLowerCase();
    if (tag === 'a') return 'link';
    if (tag === 'input') { const t = el.type || 'text'; return t === 'text' ? 'textbox' : ['submit', 'button', 'reset', 'image'].includes(t) ? 'button' : t === 'checkbox' || t === 'radio' || t === 'file' ? t : 'textbox:' + t; }
    if (tag === 'textarea') return 'textarea';
    if (el.isContentEditable) return 'editor';
    if (['button', 'select', 'summary'].includes(tag)) return tag;
    return 'clickable';
  };
  const isField = (el: any) => (el.tagName === 'INPUT' && !['submit', 'button', 'reset', 'image'].includes(el.type)) || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
  function label(el: any): string {
    const doc = el.ownerDocument;
    const by = el.getAttribute('aria-labelledby');
    let l = clean(el.getAttribute('aria-label'));
    if (!l && by) l = clean(by.split(/\s+/).map((id: string) => doc.getElementById(id)?.textContent ?? '').join(' '));
    if (!l && isField(el)) l = clean(el.labels?.[0]?.innerText) || clean(el.placeholder) || clean(el.getAttribute('data-placeholder')) || clean(el.title) || clean(el.name) || clean(el.id);
    if (!l && el.tagName === 'INPUT' && !isField(el)) l = clean(el.value) || clean(el.alt);
    if (!l && !isField(el)) l = clean(el.innerText) || clean(el.title) || clean(el.querySelector?.('img[alt]')?.alt) || clean(el.querySelector?.('svg title')?.textContent) || clean(el.querySelector?.('[aria-label]')?.getAttribute('aria-label'));
    return l;
  }
  const refOf = (el: any, text: string) => {
    let id = ids.get(el);
    if (!id) { id = 'e' + ++counter; ids.set(el, id); }
    refs.set(id, { el: new WeakRef(el), tag: el.tagName.toLowerCase(), label: text });
    return id;
  };
  const shortHref = (el: any) => {
    const raw = el.getAttribute('href') ?? '';
    if (/^(#|javascript:|$)/i.test(raw)) return raw === '#' || /^javascript/i.test(raw) ? '' : raw;
    try {
      const u = new URL(el.href);
      for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|yclid|session|sid$|ref_?$|spm|_ga)/i.test(k)) u.searchParams.delete(k);
      return cut((u.origin === location.origin ? '' : u.origin) + u.pathname + u.search + u.hash, 100);
    } catch { return cut(raw, 100); }
  };
  const describe = (el: any, text: string, withRef: boolean) => {
    const kind = kindOf(el);
    let s = (withRef ? refOf(el, text) + ' ' : '') + kind + (text ? ` "${cut(text, 120)}"` : '');
    if (el.tagName === 'A') { const h = shortHref(el); if (h) s += ' -> ' + h; }
    if (el.tagName === 'SELECT') {
      const o = [...el.options].map((x: any) => clean(x.text));
      s += ` = "${clean(el.selectedOptions?.[0]?.text)}" of ${cut(o.slice(0, 15).join(' | '), 300)}${o.length > 15 ? ` … ${o.length} options` : ''}`;
    } else if (el.type === 'checkbox' || el.type === 'radio') { if (el.checked) s += ' checked'; }
    else if (el.type === 'password') { if (el.value) s += ' (filled)'; }
    else if (isField(el)) { const v = clean('value' in el && !el.isContentEditable ? el.value : el.innerText); if (v) s += ` = "${cut(v, 200)}"`; }
    for (const a of ['expanded', 'checked', 'selected', 'pressed']) { const v = el.getAttribute('aria-' + a); if (v === 'true') s += ' ' + a; else if (a === 'expanded' && v === 'false') s += ' collapsed'; }
    if (el.getAttribute('aria-current') && el.getAttribute('aria-current') !== 'false') s += ' current';
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') s += ' disabled';
    if (el.required) s += ' required';
    if (el.getAttribute('aria-invalid') === 'true') s += ' invalid';
    return '[' + s + ']';
  };

  // --- snapshot: the page in reading order, controls inline -------------------------------
  function outline(withRefs: boolean): string[] {
    const lines: string[] = [];
    let buf = '', prefix = '';
    const flush = () => { const t = clean(buf); if (t) lines.push(prefix + t); buf = ''; prefix = ''; };
    const active = document.activeElement;
    const walk = (node: any, parentHidden: boolean, pointer: boolean, inControl: boolean) => {
      if (node.nodeType === 3) { if (!parentHidden && !inControl) buf += node.data; return; }
      if (!isEl(node)) return;
      const tag = node.tagName;
      if (SKIP.has(tag)) return;
      if (tag === 'BR') { if (!inControl) flush(); return; }
      const cs = getComputedStyle(node);
      if (cs.display === 'none') return;
      const hidden = cs.visibility === 'hidden' || cs.visibility === 'collapse';
      const block = !inControl && !/^(inline|contents|none)/.test(cs.display);
      const list = tag === 'LI', head = /^H[1-6]$/.test(tag), cell = tag === 'TD' || tag === 'TH';
      if (cell) { if (clean(buf)) buf += ' | '; }
      else if (block && cs.display !== 'table-cell') { flush(); if (head) prefix = '#'.repeat(Number(tag[1])) + ' '; else if (list) prefix = '- '; }
      if (tag === 'IFRAME' || tag === 'FRAME') {
        const d = frameDoc(node); const r = node.getBoundingClientRect();
        if (d?.body) { flush(); if (clean(d.body.innerText) || d.body.querySelector(INTERACTIVE)) { lines.push(`(frame ${cut(clean(node.title || node.name || node.src), 80)})`); walk(d.body, false, false, false); flush(); lines.push('(end of frame)'); } }
        else if (r.width > 40 && r.height > 40 && !hidden) buf += ` (frame of another site: ${cut(node.src, 100)}) `;
        return;
      }
      const nowPointer = cs.cursor === 'pointer';
      const known = node.matches(INTERACTIVE) && node.type !== 'hidden';
      // A div with a hand cursor and no control inside: clickable for a person, so for the agent too.
      const guessed = !known && !inControl && nowPointer && !pointer && tag !== 'LABEL' && tag !== 'BODY' && !node.querySelector(INTERACTIVE) && clean(node.textContent).length > 0;
      let inner = inControl;
      if ((known || guessed) && !hidden) {
        const r = node.getBoundingClientRect();
        // Custom checkboxes hide the real input (0 px or opacity 0): still the thing to act on.
        if ((r.width > 0 && r.height > 0) || node.type === 'checkbox' || node.type === 'radio' || node.type === 'file') {
          const text = label(node);
          const card = !isField(node) && (text.length > 120 || (!!node.querySelector('h1,h2,h3,h4,p,ul,table') && text.length > 60));
          const focus = node === active && isField(node) ? ' focused]' : ']';
          // A card: only its opening here, the text follows in full.
          buf += ' ' + describe(node, card ? '' : text, withRefs).slice(0, -1) + focus + ' ';
          if (isField(node)) { if (tag !== 'SELECT' && !node.shadowRoot) return; if (tag === 'SELECT') return; }
          inner = !card;
        }
      }
      const kids = node.shadowRoot ? node.shadowRoot.childNodes : tag === 'SLOT' && node.assignedNodes().length ? node.assignedNodes() : node.childNodes;
      for (const k of kids) walk(k, hidden, nowPointer, inner);
      if (tag === 'IMG' && !inControl && clean(node.alt) && node.getBoundingClientRect().width > 60) buf += ` (image: ${cut(clean(node.alt), 100)}) `;
      if (block && !cell && cs.display !== 'table-cell') flush();
      else if (!block && !inControl && cs.display === 'inline-block') buf += ' ';
    };
    if (document.body) walk(document.body, false, false, false);
    flush();
    return lines;
  }

  /** Line diff (common head/tail trimmed, LCS in the middle); null when a full snapshot is cheaper. */
  function diff(a: string[], b: string[]): string | null {
    let s = 0; while (s < a.length && s < b.length && a[s] === b[s]) s++;
    let ea = a.length, eb = b.length; while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
    const n = ea - s, m = eb - s;
    if (!n && !m) return '';
    if (n * m > 4_000_000) return null;
    const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[s + i] === b[s + j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const out: string[] = []; let gone = 0, i = 0, j = 0, anchor = true;
    while (i < n || j < m) {
      if (i < n && j < m && a[s + i] === b[s + j]) { i++; j++; anchor = true; continue; }
      if (anchor) { const c = s + j - 1; if (c >= 0) out.push('  ' + cut(b[c], 100)); anchor = false; }
      if (i < n && (j >= m || dp[i + 1][j] >= dp[i][j + 1])) { if (++gone <= 12) out.push('- ' + cut(a[s + i], 100)); i++; }
      else out.push('+ ' + b[s + j++]);
    }
    if (gone > 12) out.push(`- … ${gone - 12} more lines gone`);
    return out.join('\n');
  }

  const head = () => `# ${clean(document.title)}\n${location.href}`;
  const clip = (lines: string[], max: number, offset: number) => {
    let used = 0, i = offset;
    const out: string[] = [];
    for (; i < lines.length; i++) { const l = cut(lines[i], 1500); if (out.length && used + l.length > max) break; out.push(l); used += l.length + 1; }
    return (offset ? `(from line ${offset})\n` : '') + out.join('\n') + (i < lines.length ? `\n… ${lines.length - i} more lines: offset=${i} to go on, find="…" to search` : '');
  };
  type SnapOpts = { mode?: 'full' | 'diff'; reader?: string; max?: number; offset?: number; find?: string; refs?: boolean };
  function snap(o: SnapOpts = {}): string {
    const lines = outline(o.refs !== false);
    const reader = o.reader ?? 'agent';
    const prev = last[reader];
    const max = o.max ?? 16_000;
    if (o.refs !== false) last[reader] = lines;
    if (o.find) {
      let re: RegExp; try { re = new RegExp(o.find, 'i'); } catch { re = new RegExp(o.find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); }
      const hits = lines.map((l, i) => (re.test(l) ? i : -1)).filter((i) => i >= 0);
      const keep = new Set<number>(); for (const i of hits.slice(0, 60)) for (let k = i - 1; k <= i + 1; k++) if (k >= 0 && k < lines.length) keep.add(k);
      let prevI = -1; const out: string[] = [];
      for (const i of [...keep].sort((x, y) => x - y)) { if (prevI >= 0 && i > prevI + 1) out.push('…'); out.push(cut(lines[i], 600)); prevI = i; }
      return `${head()}\n\n${hits.length} line(s) with «${o.find}»${hits.length > 60 ? ', first 60' : ''}\n${out.join('\n')}`;
    }
    if (o.mode === 'diff' && prev) {
      const d = diff(prev, lines);
      if (d === '') return `${head()}\n\n(no visible change)`;
      if (d !== null && d.length < 0.6 * lines.reduce((n, l) => n + l.length + 1, 0)) return `${head()}\n\nchanges since the last snapshot (its other refs stay valid):\n${d.length > max ? d.slice(0, max) + '\n… cut: tb_snapshot for all' : d}`;
    }
    return `${head()}\n\n${clip(lines, max, o.offset ?? 0) || '(no visible text)'}`;
  }

  // --- waiting ----------------------------------------------------------------------------
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const frame = () => new Promise<void>((r) => { const t = setTimeout(r, 40); requestAnimationFrame(() => { clearTimeout(t); r(); }); });
  /** Resolves with fn()'s first truthy value: re-checked on DOM changes and every 100 ms. */
  function until(fn: () => any, ms: number): Promise<any> {
    const v = fn();
    if (v) return Promise.resolve(v);
    return new Promise((res) => {
      let queued = false, over = false;
      const check = () => { queued = false; if (over) return; let x: any = null; try { x = fn(); } catch { /* selector error surfaced on the first call */ } if (x) done(x); };
      const done = (x: any) => { over = true; mo.disconnect(); clearInterval(iv); clearTimeout(to); res(x); };
      const mo = new MutationObserver(() => { if (!queued) { queued = true; setTimeout(check, 10); } });
      mo.observe(document, { childList: true, subtree: true, attributes: true, characterData: true });
      const iv = setInterval(check, 100);
      const to = setTimeout(() => done(null), ms);
    });
  }
  const pageText = () => { let t = ''; for (const r of roots(document)) t += ((r.body ?? r).innerText ?? r.textContent ?? '') + '\n'; return t; };
  const waitFor = (o: { selector?: string; text?: string; gone?: boolean }, ms: number) => until(() => {
    const hit = o.selector ? !!find(o.selector) : pageText().toLowerCase().includes(String(o.text ?? '').toLowerCase());
    return o.gone ? !hit : hit;
  }, ms).then(Boolean);

  // Activity since the last action: what the page visibly did in answer to it.
  let act = { t: 0, changes: 0, focus: 0, lastChange: 0 };
  let watching = false;
  function arm() {
    act = { t: performance.now(), changes: 0, focus: 0, lastChange: 0 };
    if (watching) return;
    watching = true;
    const hit = () => { act.changes++; act.lastChange = performance.now(); };
    // Inline style alone is mostly animation frames: not a sign of an answer.
    new MutationObserver((l: any[]) => { if (l.some((m) => m.type !== 'attributes' || m.attributeName !== 'style')) hit(); }).observe(document, { childList: true, subtree: true, attributes: true, characterData: true });
    for (const e of ['change', 'toggle', 'scroll']) document.addEventListener(e, hit, { capture: true, passive: true });
    // Focus alone says little: a button takes it before its menu opens.
    document.addEventListener('focusin', () => { act.focus++; }, { capture: true, passive: true });
  }
  const activity = () => ({ changes: act.changes, focus: act.focus, quiet: performance.now() - Math.max(act.lastChange, act.t), since: performance.now() - act.t });
  /** A bot check («Just a moment…») is not the page: it replaces itself when passed. Keep in step with WALL in fetch.ts. */
  const wall = () => document.body && document.body.innerText.length < 1500 && /just a moment|один момент|checking your browser|verify(ing)? (that )?you are (a )?human|проверяем, что вы не робот|performing security verification|enable javascript and cookies to continue|attention required/i.test(document.title + ' ' + document.body.innerText);
  const doc = () => { if (!watching) arm(); return { wall: !!wall(), ready: document.readyState, text: clean(document.body?.innerText).length, controls: document.querySelectorAll('button,input,a[href]').length }; };

  // --- acting -----------------------------------------------------------------------------
  const offset = (el: any) => { let x = 0, y = 0, win = el.ownerDocument.defaultView; while (win && win !== w && win.frameElement) { const r = win.frameElement.getBoundingClientRect(); x += r.left + win.frameElement.clientLeft; y += r.top + win.frameElement.clientTop; win = win.parent; } return { x, y }; };
  const hitAt = (d: any, x: number, y: number) => { let h = d.elementFromPoint(x, y); while (h?.shadowRoot) { const n = h.shadowRoot.elementFromPoint(x, y); if (!n || n === h) break; h = n; } return h; };
  const within = (hit: any, el: any) => { for (let n = hit; n; n = n.parentNode ?? n.host) if (n === el) return true; if (el.contains?.(hit)) return true; const l = hit?.closest?.('label'); return !!l && (l.control === el || l.contains(el)) || !!hit?.contains?.(el) && hit.closest(INTERACTIVE) === hit; };
  const name = (el: any) => `<${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${typeof el.className === 'string' && el.className ? '.' + clean(el.className).split(' ').slice(0, 2).join('.') : ''}>${clean(el.innerText) ? ` «${cut(clean(el.innerText), 60)}»` : ''}`;
  /** Wait until the element can be clicked, bring it into view, return a point on it that it really owns. */
  async function point(target: string, ms: number, check = true) {
    const end = performance.now() + ms;
    let el: any, why = 'missing', cover: any = null, coveredSince = 0;
    for (;;) {
      el = find(target);
      if (el && !visible(el)) {
        // Styled checkbox/radio: the visible part is its label.
        const l = el.labels?.[0]; if (l && visible(l)) el = l; else { why = 'hidden'; el = null; }
      }
      if (el && check && (el.disabled || el.getAttribute('aria-disabled') === 'true')) { why = 'disabled'; el = null; }
      if (el) {
        let r = el.getBoundingClientRect();
        const win = el.ownerDocument.defaultView;
        if (r.top < 0 || r.left < 0 || r.bottom > win.innerHeight || r.right > win.innerWidth) { el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); r = el.getBoundingClientRect(); }
        // Moving (menu sliding in): click where it stops.
        if (el.ownerDocument.getAnimations?.().length) for (let i = 0; i < 15; i++) { await frame(); const q = el.getBoundingClientRect(); const same = q.left === r.left && q.top === r.top && q.width === r.width; r = q; if (same) break; }
        const box = el.getClientRects()[0] ?? r; // first line of a wrapped link: the middle of its box may be empty
        const at = [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.2], [0.5, 0.8]].map(([fx, fy]) => ({ x: box.left + box.width * fx, y: box.top + box.height * fy }));
        const off = offset(el);
        const own = check ? at.find((p) => within(hitAt(el.ownerDocument, p.x, p.y), el)) : at[0];
        if (own) { arm(); return { x: own.x + off.x, y: own.y + off.y }; }
        why = 'covered'; cover = hitAt(el.ownerDocument, at[0].x, at[0].y); coveredSince ||= performance.now();
        // A closing overlay gets a moment; a cookie banner will not go away by itself.
        if (performance.now() - coveredSince > 1000) break;
      }
      if (performance.now() > end) break;
      await (why === 'covered' ? sleep(50) : until(() => { const e = find(target); return e && (visible(e) || e.labels?.[0]) && !e.disabled; }, Math.min(500, Math.max(1, end - performance.now()))));
    }
    return { error: why, cover: cover ? name(cover) : '' };
  }
  /** Focus a field and select its content (or put the caret at the end), so typed text replaces it. */
  async function focus(target: string, append: boolean, ms: number) {
    const el = await until(() => find(target), ms);
    if (!el) return { error: 'missing' };
    arm();
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    let f = el;
    if (!isField(f)) f = f.querySelector?.('input:not([type=hidden]),textarea,[contenteditable=true],[contenteditable=""]') ?? (f.tagName === 'LABEL' && f.control) ?? el;
    f.focus();
    const kind = f.tagName === 'SELECT' ? 'select' : f.type === 'checkbox' || f.type === 'radio' ? 'check' : 'text';
    if (f.isContentEditable) {
      const d = f.ownerDocument, r = d.createRange();
      r.selectNodeContents(f); if (append) r.collapse(false);
      const s = d.defaultView.getSelection(); s.removeAllRanges(); s.addRange(r);
    } else if (kind === 'text' && 'value' in f) { try { append ? f.setSelectionRange(f.value.length, f.value.length) : f.select(); } catch { if (!append) f.select?.(); } }
    // Fields that answer with suggestions after a pause: worth waiting for.
    const hint = [f.getAttribute('role'), f.type, f.name, f.id, f.placeholder, f.getAttribute('aria-label')].join(' ');
    const suggests = !!f.getAttribute('aria-autocomplete') || f.getAttribute('role') === 'combobox' || !!f.getAttribute('aria-controls') || /search|quer|suggest|autocomplete|поиск|найти|город|адрес|city|address|location|(^| )q( |$)/i.test(hint);
    return { kind, checked: !!f.checked, suggests };
  }
  function select(target: string, value: string) {
    const el = find(target);
    if (!el || el.tagName !== 'SELECT') return null;
    const want = clean(value);
    const o = [...el.options];
    const opt: any = o.find((x: any) => x.value === value || clean(x.text) === want) ?? o.find((x: any) => clean(x.text).toLowerCase() === want.toLowerCase());
    if (!opt) return { error: `no option ${want}; have: ${cut(o.map((x: any) => clean(x.text)).join(' | '), 600)}` };
    arm();
    el.value = opt.value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: 'selected ' + clean(opt.text) };
  }
  const read = (target: string, what: string) => {
    const el = find(target);
    if (!el) return null;
    if (what === 'text') return isField(el) && !el.isContentEditable ? el.value : (el.innerText ?? el.textContent).trim();
    if (what === 'html') return el.outerHTML;
    if (what === 'value') return 'value' in el && !el.isContentEditable ? el.value : el.innerText;
    return el.getAttribute(what.slice(5));
  };

  /** Controls an agent could have meant when its target is not there: best word matches first. */
  function controls(target: string): string {
    const words = target.toLowerCase().split(/[^a-zа-яё0-9]+/i).filter((x) => x.length > 2 && !['text', 'input', 'button', 'name', 'type', 'class'].includes(x));
    const all: { s: string; score: number }[] = [];
    for (const root of roots(document)) for (const el of root.querySelectorAll(INTERACTIVE)) {
      if (el.type === 'hidden' || !visible(el) || all.length > 400) continue;
      const s = describe(el, label(el), true);
      const hay = (s + ' ' + el.id + ' ' + (el.name ?? '') + ' ' + (el.className?.baseVal ?? el.className ?? '')).toLowerCase();
      all.push({ s: cut(s, 90), score: words.filter((x) => hay.includes(x)).length * 2 + (isField(el) || el.tagName === 'BUTTON' ? 1 : 0) });
    }
    return all.sort((a, b) => b.score - a.score).slice(0, 8).map((x) => x.s).join(' ');
  }

  const api = { controls, find, findAll, snap, waitFor, arm, activity, doc, point, focus, select, read, pageText, visible, texts: (t: string) => findAll(t).map((e) => (e.innerText ?? e.textContent ?? '').trim()), attrs: (t: string, a: string) => findAll(t).map((e) => (a === 'href' && e.href ? e.href : e.getAttribute(a))) };
  Object.defineProperty(w, sym, { value: api, enumerable: false, configurable: true });
  return api;
}

const SRC = install.toString();

/** Expression calling the page library: `T` is the registry, installed on the first call in a document. */
export function inPage(body: string): string {
  return `(() => { const T = window[Symbol.for('${KEY}')] ?? (${SRC})('${KEY}'); return ${body}; })()`;
}
export const js = (v: unknown) => JSON.stringify(v) ?? 'undefined';
