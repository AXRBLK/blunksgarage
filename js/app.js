import { API_URL } from './config.js?v=202612120458';
// Bumped with each change to the editor or cutout code, so browsers fetch the new files instead of a cached copy.
export const BUILD = '202612120458';
import { LOGO_VIEWS, logoHtml, plate, ride } from './logo.js?v=202612120458';

const $ = (s, el = document) => el.querySelector(s);
const CACHE_KEY = 'blunksgarage-site-v2';
export const state = { site: null, engine: '', tag: '', color: '', open: '', logoView: 'stacked', lightbox: { list: [], i: 0 }, editing: false, adminRender: null };
export { API_URL };

/* ---------- helpers ---------- */

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const safeUrl = u => (/^(https?:\/\/|mailto:)/i.test(String(u).trim()) ? String(u).trim() : '');
export const list = s => String(s ?? '').split(',').map(t => t.trim()).filter(Boolean);
export const same = (a, b) => a.toLowerCase() === b.toLowerCase();

const ALLOWED = { P: 1, BR: 1, B: 1, STRONG: 1, I: 1, EM: 1, U: 1, MARK: 1, A: 1, UL: 1, OL: 1, LI: 1 };
/** Whitelist cleaner for editor HTML: keeps basic formatting and http(s)/mailto links, drops everything else. */
export function cleanHtml(html, inline = false) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const walk = node => {
    [...node.childNodes].forEach(n => {
      if (n.nodeType === 3) return;
      if (n.nodeType !== 1 || /^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|SVG|MATH|TEMPLATE|NOSCRIPT)$/i.test(n.tagName)) { n.remove(); return; }
      walk(n);
      let tag = n.tagName;
      const bg = n.style && n.style.backgroundColor;
      const lit = bg && bg !== 'transparent' && !/rgba\(0, 0, 0, 0\)/.test(bg); // browsers highlight with a background style
      if ((tag === 'SPAN' || tag === 'FONT') && lit) tag = 'MARK';
      if (tag === 'DIV') tag = 'P';
      if (inline && /^(P|UL|OL|LI)$/.test(tag)) tag = '';
      if (!ALLOWED[tag]) { n.replaceWith(...n.childNodes); return; }
      const el = doc.createElement(tag);
      if (tag === 'A') {
        const href = safeUrl(n.getAttribute('href') || '');
        if (!href) { n.replaceWith(...n.childNodes); return; }
        el.setAttribute('href', href); el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener');
      }
      if (lit && tag !== 'MARK' && tag !== 'P' && tag !== 'LI') { const m = doc.createElement('mark'); m.append(...n.childNodes); el.append(m); }
      else el.append(...n.childNodes);
      n.replaceWith(el);
    });
  };
  walk(doc.body);
  return doc.body.innerHTML.replace(/<p>(\s|<br>)*<\/p>/g, '').trim();
}
const isHtml = s => /<\/?[a-z][^>]*>/i.test(s);

/** Block text. Editor saves HTML; older cells use blank line = paragraph and [text](https://url) = link. */
export function rich(text) {
  text = String(text ?? '').trim();
  if (isHtml(text)) return cleanHtml(text);
  return text.split(/\n\s*\n/).filter(Boolean).map(p => {
    const html = esc(p)
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => (safeUrl(u.replace(/&amp;/g, '&')) ? `<a href="${u}" target="_blank" rel="noopener">${t}</a>` : t))
      .replace(/\n/g, '<br>');
    return `<p>${html}</p>`;
  }).join('');
}

/** One-line text (Press, Shows). Editor saves HTML; older cells use "Label | https://url" per line. */
export function links(text) {
  text = String(text ?? '').trim();
  if (isHtml(text)) return cleanHtml(text, true);
  return text.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const [label, url] = l.includes('|') ? l.split('|').map(x => x.trim()) : [l, ''];
    return safeUrl(url) ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>` : esc(label);
  }).join(', ');
}

/**
 * Press items, one per line in the sheet: "Title | https://url | 2021-11-30 | https://icon".
 * Older cells may hold just "Label | url" or editor HTML with links; both still read.
 */
export function press(text) {
  text = String(text ?? '').trim();
  if (!text) return [];
  if (isHtml(text)) {
    const doc = new DOMParser().parseFromString(text, 'text/html');
    return [...doc.querySelectorAll('a[href]')].map(el => ({ title: el.textContent.trim(), url: safeUrl(el.getAttribute('href')), date: '', icon: '' })).filter(i => i.url);
  }
  return text.split('\n').map(l => l.split('|').map(x => x.trim())).filter(p => p.some(Boolean))
    .map(([title = '', url = '', date = '', icon = '']) => ({ title, url: safeUrl(url), date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '', icon: safeUrl(icon) }));
}
export const pressText = items => items.map(i => [i.title, i.url, i.date, i.icon].map(v => String(v || '').replace(/[|\n]/g, ' ').trim()).join(' | ')).join('\n');
export const hostOf = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
/** An Instagram post's code (instagram.com/p/DfdIBZgkme_) holds the moment it was posted: the post number's
    top bits are milliseconds since Instagram's own start date. So the date comes from the link, without reading the page. */
export function instaDate(url) {
  const m = String(url).match(/instagram\.com\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{6,})/i);
  if (!m) return '';
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let n = 0n;
  for (const ch of m[1].slice(0, 11)) n = n * 64n + BigInt(A.indexOf(ch));
  const ms = Number(n >> 23n) + 1314220021721, d = new Date(ms);
  if (!(ms > Date.UTC(2010, 9, 1)) || ms > Date.now() + 864e5) return '';
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); // the day as it was here
}
/** What can be told from the address alone: many sites put the date in the path (/2021/11/30/...). */
export function pressGuess(url) {
  const m = String(url).match(/\/((?:19|20)\d{2})\/(0[1-9]|1[0-2])\/(0[1-9]|[12]\d|3[01])(?:\/|$)/);
  const host = hostOf(url);
  return { date: m ? `${m[1]}-${m[2]}-${m[3]}` : instaDate(url), icon: host ? `https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(host)}` : '', host };
}
export const niceDate = iso => { const [y, m, d] = iso.split('-').map(Number); return y ? new Date(y, m - 1, d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : ''; };

/** "Gulf blue #6bb7e0, Orange #f26b1d" to [{name, hex}]. */
export function colors(text) {
  return list(text).map(c => { const m = c.match(/^(.*?)\s*(#[0-9a-f]{3,8})$/i); return m ? { name: m[1].trim() || m[2], hex: m[2] } : { name: c, hex: '' }; });
}
/** The Built cell holds a year ("1994") or "Restored 1994": which word to show, and the year. */
export const builtOf = b => { const v = String(b.built || '').trim(), restored = /^restored\b/i.test(v); return { word: restored ? 'Restored' : 'Built', year: restored ? v.replace(/^restored\b\s*/i, '') : v }; };
export const builtYear = b => parseInt((String(b.built || '').match(/\d{4}/) || [])[0], 10) || 0;
export const engineOf = b => b.engine || b.family || '';

/** Drive files are {id, name}; the repo snapshot uses {src, name}. */
export function imgUrl(img, width) {
  if (img.id) return `https://lh3.googleusercontent.com/d/${img.id}=w${width}${img.v ? `?v=${img.v}` : ''}`;
  // snapshot photos still on Cargo's CDN: ask it for the size we need
  return String(img.src).replace(/(freight\.cargo\.site\/w\/)\d+/, `$1${width}`);
}
function imgFallback(el) {
  // lh3 is the fast path; Drive's thumbnail endpoint is the second try.
  if (el.dataset.id && !el.dataset.retried) {
    el.dataset.retried = '1';
    el.src = `https://drive.google.com/thumbnail?id=${el.dataset.id}&sz=w${el.dataset.w}`;
  } else { el.closest('.thumb, figure')?.classList.add('is-broken'); }
}
window.addEventListener('error', e => { if (e.target instanceof HTMLImageElement && e.target.dataset.w) imgFallback(e.target); }, true);

/* ---------- logo ---------- */

export function setLogo(view, animate = true) {
  const el = $('#logo'), cfg = state.site.config;
  state.logoView = LOGO_VIEWS.includes(view) ? view : 'stacked';
  el.className = `logo logo--${state.logoView}${animate ? ' is-arriving' : ''}`;
  el.innerHTML = logoHtml(state.logoView, cfg);
}

function initLogo() {
  $('#logo').addEventListener('click', () => ride($('#logo')));
  new IntersectionObserver(([e]) => document.body.classList.toggle('is-scrolled', !e.isIntersecting)).observe($('#top'));
  const down = () => document.body.classList.toggle('is-down', scrollY > innerHeight * 0.25); // phones held sideways: corner buttons come in once the page moves
  addEventListener('scroll', down, { passive: true }); down();
}

/* ---------- render ---------- */

export function render() {
  const { config: cfg, bikes } = state.site;
  document.title = cfg.site_title || "Blunk's Garage";
  $('#welcome').textContent = cfg.welcome_text || '';
  $('#bar .logo').innerHTML = logoHtml('horizontal', cfg);
  // header photo: a file named header.* in images/site, else the copy in the repo
  const hero = (state.site.site || []).find(i => /^header/i.test(i.name)), heroSrc = hero ? imgUrl(hero, 2400) : 'assets/header.jpg';
  if ($('#hero').dataset.src !== heroSrc) { $('#hero').dataset.src = heroSrc; $('#hero').onerror = () => { $('#hero').onerror = null; $('#hero').src = 'assets/header.jpg'; }; $('#hero').src = heroSrc; }
  // ?logo=ridge previews a view without changing the sheet
  const view = new URLSearchParams(location.search).get('logo') || cfg.logo_view || 'stacked';
  if (!$('#logo').innerHTML || view !== state.logoView) setLogo(view, !$('#logo').innerHTML);
  // logo_invert in Config (or ?invert=on): the logo in reversed colours, light lines on dark
  const inv = new URLSearchParams(location.search).get('invert') || cfg.logo_invert || 'off';
  $('#logo').classList.toggle('is-inverted', String(inv).toLowerCase() === 'on');

  if (state.editing && state.adminRender) { $('#filters').innerHTML = ''; state.adminRender(); pills(cfg); return; }

  // No list and no Show row: the bikes are picked from the row in the header. A clicked tag, color or
  // engine model narrows that row, and a chip here says so and clears it.
  const chip = (kind, v) => (v ? `<a href="#" class="filters__tag is-on" data-${kind}="" title="Clear">${esc(v)} &times;</a>` : '');
  const filtered = state.engine || state.tag || state.color;
  $('#filters').innerHTML = filtered ? `<div class="filters__in"><span>Showing:</span>${chip('engine', state.engine)}${chip('tag', state.tag)}${chip('color', state.color)}</div>` : '';
  $('#filters').hidden = !filtered;
  parade();

  const open = bikes.find(b => b.slug === state.open && b.visible !== false);
  $('#bikes').innerHTML = open ? bikeHtml(open, cfg) : '';

  const about = $('#about'), aboutImgs = (state.site.site || []).filter(i => /^about/i.test(i.name));
  about.hidden = !cfg.about_text && !aboutImgs.length;
  about.innerHTML = `<h2 class="label">${esc(cfg.about_title || 'About')}</h2><div class="prose">${rich(cfg.about_text)}</div>
    <div class="about__imgs">${aboutImgs.map(im => `<figure${/map/i.test(im.name) ? ' data-secret' : ''}><img loading="lazy" data-id="${esc(im.id || '')}" data-w="1200" src="${esc(imgUrl(im, 1200))}" alt="${esc(caption(im.name))}"></figure>`).join('')}</div>`;
  $('#footer').textContent = cfg.footer_text || '';

  pills(cfg);
}

/* ---------- the ride along the bottom of the header ---------- */

/** Cutout pictures by Drive file id, as data: addresses fetched from the API (Drive's image links lose the transparency). */
export const cutData = (() => { try { return JSON.parse(localStorage.getItem('bg-cutouts') || '{}'); } catch { return {}; } })(); // kept between visits: phones get the bikes at once
/** One of a cutout's look settings (brightness, contrast, saturation; percent in the sheet, 100 = untouched) as a CSS number. */
export const cutAdj = (b, what) => { const n = parseFloat(b['cutout_' + what]); return Math.min(2, Math.max(0.4, (n > 0 ? n : 100) / 100)); };
/** The inline style that carries a cutout's look and size to the stylesheet. */
export const cutStyle = b => `--b:${cutAdj(b, 'brightness')};--c:${cutAdj(b, 'contrast')};--t:${cutAdj(b, 'saturation')};--s:${cutSize(b)}`;
/** A cutout's own size in the row (percent in the sheet, 100 = untouched) as a CSS number, kept within 0.6 to 1.35. */
export const cutSize = b => { const n = parseFloat(b.cutout_size); return Math.min(1.35, Math.max(0.6, (n > 0 ? n : 100) / 100)); };
export const cutSrc = b => (b.cutout && (cutData[b.cutout.id] || '')) || '';
let cutAsked = '', cutBusy = false, liveDone = !API_URL; // liveDone: the sheet has answered, or there is no sheet to wait for
/** "Building bikes..." at the left of the header, from page load until the first bike rides in. */
const rowLoading = on => $('#rowload').classList.toggle('is-done', !on);
const cutVer = (() => { try { return JSON.parse(localStorage.getItem('bg-cutouts-v') || '{}'); } catch { return {}; } })();
async function loadCutouts() {
  state.site.bikes.forEach(b => { const c = b.cutout; if (c && c.id && cutData[c.id] && String(cutVer[c.id] ?? '') !== String(c.v || '')) delete cutData[c.id]; }); // a cutout redone since it was kept
  const need = state.site.bikes.filter(b => b.cutout && b.cutout.id && !cutData[b.cutout.id]).map(b => b.cutout.id + ':' + (b.cutout.v || '')).join('|');
  if (!need || need === cutAsked || !API_URL) return;
  cutAsked = need;
  cutBusy = true;
  try {
    const d = await getJson(API_URL + '?cutouts=1');
    Object.assign(cutData, d.cutouts || {});
    try { // keep only the cutouts the site still uses
      const ids = new Set(state.site.bikes.map(b => b.cutout && b.cutout.id).filter(Boolean)), keep = {};
      Object.keys(cutData).forEach(k => { if (ids.has(k)) keep[k] = cutData[k]; });
      state.site.bikes.forEach(b => { if (b.cutout && b.cutout.id) cutVer[b.cutout.id] = b.cutout.v || ''; });
      localStorage.setItem('bg-cutouts', JSON.stringify(keep));
      localStorage.setItem('bg-cutouts-v', JSON.stringify(cutVer));
    } catch { /* storage full or off: fetched again next visit */ }
    parade();
    if (state.editing && state.adminRender) state.adminRender();
  } catch (err) { console.warn('Cutouts unavailable.', err); }
  cutBusy = false;
  parade();
}

const yearOf = b => builtYear(b) || parseInt(b.year, 10) || 0; // no year: sorts as oldest
let paradeKey = '', flow = 0;
/**
 * The bikes that have a cutout ride along the bottom of the header. Nothing shows until the cutouts have
 * loaded; then they drift in from the left edge, newest build in front, evenly spaced, and keep rolling
 * forward (to the right, the way they face), wrapping around so the row never runs out. It also scrolls by
 * trackpad, touch, drag or arrow keys, and the roll waits a few seconds after any touch. Clicking a bike
 * opens its section below. A bike without a cutout is not in the row.
 */
/* ---------- phones: the row opens still, the newest bike centred with its label, and an arrow beside it saying
   there is more to see. The first swipe (or chevron) takes the arrow away and the row rolls on as usual. ---------- */
const phone = matchMedia('(max-width: 620px)');
let swiped = (() => { try { return sessionStorage.getItem('bg-swiped') === '1'; } catch { return false; } })();
const waiting = () => phone.matches && !swiped && document.body.dataset.view === 'ride';
function beganScrolling() {
  if (swiped || !phone.matches) return;
  swiped = true;
  try { sessionStorage.setItem('bg-swiped', '1'); } catch { /* private mode */ }
  document.body.classList.add('is-swiped');
}
if (swiped) document.body.classList.add('is-swiped');

function parade() {
  loadCutouts();
  const box = $('#parade');
  const riders = state.site.bikes.filter(b => b.visible !== false && cutSrc(b)
      && (!state.engine || same(engineOf(b), state.engine))
      && (!state.tag || list(b.tags).some(t => same(t, state.tag)))
      && (!state.color || colors(b.colors).some(c => same(c.name, state.color))))
    .map((b, i) => ({ b, i })).sort((x, y) => yearOf(x.b) - yearOf(y.b) || y.i - x.i).map(x => x.b); // oldest at the left, so the newest leads
  // row_bike_size in Config: 100 is the normal height, 150 half as tall again; kept between 40 and 250
  const size = Math.min(250, Math.max(40, parseFloat(state.site.config.row_bike_size) || 100));
  document.documentElement.style.setProperty('--size', size / 100);
  // row_speed in Config: how fast the row rolls, in pixels a second. 30 unless set; 0 stands still; at most 200
  const rs = parseFloat(state.site.config.row_speed), speed = Math.min(200, Math.max(0, isNaN(rs) ? 30 : rs));
  const key = riders.map(b => `${b.slug}:${cutSrc(b) ? b.cutout.id + (b.cutout.v || '') : ''}:${b.cutout_flip || ''}:${cutStyle(b)}:${b.name}`).join('|') + '@' + state.open + '@' + Math.round(innerWidth / 100) + '@' + size + '@' + speed;
  if (!riders.length) rowLoading(cutBusy || !liveDone); // nothing to show: keep "Building bikes" up only while something is still on its way
  // bike_view in Config: ride (the rolling row along the bottom) or grid (a grid in the upper right)
  const view = new URLSearchParams(location.search).get('view') || state.site.config.bike_view || 'ride';
  document.body.dataset.view = view === 'grid' ? 'grid' : 'ride';
  // grid_photo in Config: on keeps the header photo behind the grid; off (the default) gives the grid plain white
  const gp = new URLSearchParams(location.search).get('gridphoto') || state.site.config.grid_photo || 'off';
  document.body.dataset.gridphoto = String(gp).toLowerCase() === 'on' ? 'on' : 'off';
  if (view === 'grid') {
    cancelAnimationFrame(flow); parade.rolling = false; paradeKey = ''; box.hidden = true; box.innerHTML = '';
    bikeGrid([...riders].reverse()); // newest first, reading left to right
    return;
  }
  $('#grid').hidden = true; $('#grid').innerHTML = ''; gridKey = '';
  if (key === paradeKey) return;
  const keep = parade.rolling ? parade.x : null; // a row already on screen keeps its place; a first row starts off the left edge
  paradeKey = key;
  cancelAnimationFrame(flow);
  const set = copy => riders.map(b => `<button type="button" class="parade__bike${b.slug === state.open ? ' is-on' : ''}" data-open="${esc(b.slug)}" data-tip="${esc(b.name)}" data-line="${esc(modelLine(b))}" data-built="${esc(builtOf(b).year)}" data-built-word="${builtOf(b).word}" aria-label="${esc([b.name, modelLine(b)].filter(Boolean).join(', '))}"${copy ? ' tabindex="-1" aria-hidden="true"' : ` aria-expanded="${b.slug === state.open}"`}">
      <img src="${esc(cutSrc(b))}" alt="" draggable="false" style="${cutStyle(b)}"${/^(yes|true|1)$/i.test(b.cutout_flip || '') ? ' class="is-flipped"' : ''}></button>`).join('');
  box.hidden = !riders.length;
  box.innerHTML = set(false);
  if (!riders.length) { parade.rolling = false; rowLoading(cutBusy || !liveDone); return; }
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The roll needs the row to repeat. Images size themselves by height, so one set's width is only known
  // once they have loaded: measure, then lay down enough copies to cover the header twice over.
  // The row is a track slid along with a transform, which moves by fractions of a pixel and so glides;
  // scrolling the box instead snaps to whole pixels and stutters at slow speeds.
  const lay = () => {
    // width of one set, gap included
    const btns = box.querySelectorAll('.parade__bike'), W = box.clientWidth;
    const one = btns[btns.length - 1].getBoundingClientRect().right - btns[0].getBoundingClientRect().left + parseFloat(getComputedStyle(btns[0]).marginLeft);
    if (one < 40) { rowLoading(false); return; }
    const copies = Math.max(2, Math.ceil((W + one) / one) + 1), full = one * copies;
    box.innerHTML = `<div class="parade__track">${set(false)}${Array.from({ length: copies - 1 }, () => set(true)).join('')}</div>`;
    const track = box.firstElementChild;
    // x is the track's offset: it starts fully off the left edge, so the bikes ride in, and grows as they move right
    let led = keep != null || phone.matches; // true once the row has filled the header and is looping
    parade.x = keep != null ? keep : -full;
    if (keep == null && phone.matches) { // phones: start with the newest bike (the last of the second set) in the middle
      const li = track.children[riders.length * 2 - 1] ? riders.length * 2 - 1 : riders.length - 1, lead = track.children[li];
      parade.x = W / 2 - (lead.offsetLeft + lead.offsetWidth / 2);
      [...track.children].slice(li + 1).forEach(el => el.classList.add('is-ahead')); // nothing shows ahead of the newest bike to start with
      document.body.classList.add('has-row'); // the swipe hint shows only once there are bikes to swipe
    }
    parade.target = null;
    const fit = () => { // keep x inside the loop, so the repeat is seamless whichever way it is pushed
      if (!led && parade.x >= W - full) led = true;
      if (led) { while (parade.x > 0) parade.x -= one; while (parade.x < W - full) parade.x += one; }
      else if (parade.x < -full) parade.x = -full;
    };
    parade.nudge = dx => { if (dx < 0) track.querySelectorAll('.is-ahead').forEach(el => el.classList.remove('is-ahead')); /* pulled back: show what was ahead */ beganScrolling(); parade.x += dx; fit(); track.style.transform = `translate3d(${parade.x}px,0,0)`; };
    parade.rolling = true;
    rowLoading(false);
    let last = 0;
    const step = t => {
      flow = requestAnimationFrame(step);
      const dt = Math.min(64, t - (last || t)); last = t;
      if (parade.target != null) { // a chevron press: ease toward the spot
        const d = parade.target - parade.x;
        if (Math.abs(d) < 0.5) { parade.x = parade.target; parade.target = null; } else parade.x += d * Math.min(1, dt / 120);
      } else if (!still && !waiting() && !parade.over && t >= (parade.held || 0)) parade.x += dt * speed / 1000; // one steady pace, to the right (phones: once they have begun scrolling)
      const before = parade.x; fit();
      if (parade.target != null) parade.target += parade.x - before;
      track.style.transform = `translate3d(${parade.x}px,0,0)`;
      const ahead = track.querySelector('.is-ahead');
      if (ahead && ahead.getBoundingClientRect().left > W) track.querySelectorAll('.is-ahead').forEach(el => el.classList.remove('is-ahead')); // gone off the right: safe to show
      if (noHover.matches && !state.editing) { if (state.open && phone.matches) { if (tipFor) setTip(null); } else centerTip(box); } // phones: no label once a bike is open
    };
    flow = requestAnimationFrame(step);
  };
  const imgs = [...box.querySelectorAll('img')].filter(i => !i.complete);
  if (!imgs.length) lay(); else { let left = imgs.length; imgs.forEach(i => { i.onload = i.onerror = () => { if (!--left && key === paradeKey) lay(); }; }); }
}

// hovering a bike in the row shows its name in quotes, its year, make and model, and the year it was built,
// in a label that stays over it as it rolls
let tipFor = null, tipLoop = 0;
function placeTip() {
  const tip = $('#tip');
  if (!tipFor || !tipFor.isConnected) { tip.hidden = true; tipFor = null; return; }
  const r = tipFor.getBoundingClientRect();
  const half = tip.offsetWidth / 2 + 8, h = tip.offsetHeight + 12;
  tip.style.left = `${Math.min(innerWidth - half, Math.max(half, r.left + r.width / 2))}px`;
  const g = tipFor.classList.contains('gridbike') && tipFor.parentNode, topRow = g && [...g.children].indexOf(tipFor) < (parseInt(g.style.getPropertyValue('--cols'), 10) || 1);
  tip.style.top = `${topRow || r.top - h < 0 ? r.bottom + h : r.top}px`; // the grid's top row, or no room above: under the bike
  tipLoop = requestAnimationFrame(placeTip);
}
function setTip(b) {
  cancelAnimationFrame(tipLoop);
  tipFor = b || null;
  if (!b) { $('#tip').hidden = true; return; }
  $('#tip').innerHTML = `<i>\u2018${esc(b.dataset.tip)}\u2019</i>${b.dataset.line ? `<span>${esc(b.dataset.line)}</span>` : ''}${b.dataset.built ? `<small>${b.dataset.builtWord === 'Restored' ? 'Restored' : 'Built'} in ${esc(b.dataset.built)}</small>` : ''}`;
  $('#tip').hidden = false;
  $('#tip').classList.toggle('is-tappable', b.classList.contains('gridbike'));
  placeTip();
}
// grid: tapping the label opens that bike, the same as a second tap on the bike
$('#tip').addEventListener('click', e => {
  if (!tipFor || !tipFor.classList.contains('gridbike')) return;
  e.stopPropagation();
  const bike = tipFor;
  if (!bike.classList.contains('is-picked')) { bike.classList.add('is-picked'); $('#grid').classList.add('has-pick'); } // desktop: treat as already picked
  bike.click();
});
document.addEventListener('pointerover', e => {
  if (e.pointerType !== 'mouse') return;
  if (e.target.closest?.('#tip.is-tappable')) return; // moving onto a grid label keeps it up, so it can be clicked
  const b = e.target.closest?.('.parade__bike, .gridbike') || null;
  parade.over = !!b && b.classList.contains('parade__bike'); // the row waits only while the pointer is on a bike, and rolls on the moment it leaves
  if (b !== tipFor) setTip(b);
});
document.addEventListener('pointerleave', () => { parade.over = false; });
addEventListener('blur', () => { parade.over = false; });
// Phones and tablets have no hover: the label shows over whichever bike is passing the middle of the screen.
const noHover = matchMedia('(hover: none)');
function centerTip(box) {
  const mid = innerWidth / 2;
  const b = [...box.querySelectorAll('.parade__bike')].find(x => { const r = x.getBoundingClientRect(), c = r.left + r.width / 2; return Math.abs(c - mid) < r.width * 0.3; }) || null;
  if (b !== tipFor) setTip(b);
}

/* ---------- the grid view: every bike in a grid in the upper right, growing on hover ---------- */
let gridKey = '';
function bikeGrid(bikes) {
  const g = $('#grid');
  const key = bikes.map(b => `${b.slug}:${b.cutout.id}${b.cutout.v || ''}:${b.cutout_flip || ''}:${cutStyle(b)}:${b.name}`).join('|') + '@' + state.open;
  g.hidden = !bikes.length;
  if (bikes.length) rowLoading(false);
  if (key === gridKey) { fitGrid(); return; }
  gridKey = key;
  g.innerHTML = bikes.map(b => `<button type="button" class="gridbike${b.slug === state.open ? ' is-on' : ''}" data-open="${esc(b.slug)}" data-tip="${esc(b.name)}" data-line="${esc(modelLine(b))}" data-built="${esc(builtOf(b).year)}" data-built-word="${builtOf(b).word}" aria-label="${esc([b.name, modelLine(b)].filter(Boolean).join(', '))}" aria-expanded="${b.slug === state.open}">
      <img src="${esc(cutSrc(b))}" alt="" draggable="false" style="${cutStyle(b)}"${/^(yes|true|1)$/i.test(b.cutout_flip || '') ? ' class="is-flipped"' : ''}></button>`).join('');
  fitGrid(); setTimeout(fitGrid, 400); // again once the logo and fonts have settled
}

/**
 * The grid takes the whole header (no photo in this view): either the space right of the logo or the space below it,
 * whichever lets the bikes be bigger, with as many columns as gives each bike the most room. Phones: full width, in the flow.
 */
function fitGrid() {
  const g = $('#grid'), top = $('#top');
  if (!g || g.hidden || document.body.dataset.view !== 'grid') return;
  const n = g.children.length, gx = innerWidth <= 620 ? 18 : 44, gy = innerWidth <= 620 ? 22 : 40, ratio = 0.62; // generous white space between bikes
  if (!n) return;
  const best = (w, h) => {
    let out = { cell: 0, cols: 1 };
    for (let c = 1; c <= n; c++) {
      const r = Math.ceil(n / c), cell = Math.min((w - (c - 1) * gx) / c, (h - (r - 1) * gy) / r / ratio);
      if (cell > out.cell) out = { cell, cols: c };
    }
    return out;
  };
  if (innerWidth <= 620) {
    const w = top.clientWidth - 2 * parseFloat(getComputedStyle(top).paddingLeft), f = best(w, innerHeight * 0.72);
    Object.assign(g.style, { left: '', top: '', width: '', height: '' });
    g.style.setProperty('--cols', f.cols); g.style.setProperty('--cell', `${Math.floor(Math.min(f.cell, 220))}px`); g.style.setProperty('--gx', `${gx}px`); g.style.setProperty('--gy', `${gy}px`);
    return;
  }
  const cs = getComputedStyle(top), pad = parseFloat(cs.paddingLeft), pt = parseFloat(cs.paddingTop), tr = top.getBoundingClientRect();
  const parts = [$('#logo'), $('#welcome')].filter(el => el && el.offsetHeight).map(el => el.getBoundingClientRect());
  const right = Math.max(...parts.map(r => r.right)) - tr.left, bottom = Math.max(...parts.map(r => r.bottom)) - tr.top;
  const m = 48; // margin round the grid
  const side = { x: right + m, y: pt, w: tr.width - pad - right - 2 * m, h: tr.height - pt - pad - m / 2 };
  const below = { x: pad + m, y: bottom + m, w: tr.width - 2 * pad - 2 * m, h: tr.height - bottom - pad - 1.5 * m };
  const a = best(side.w, side.h), b = best(below.w, below.h), use = a.cell >= b.cell ? [side, a] : [below, b];
  const [box, f] = use, cell = Math.floor(Math.min(f.cell, 300));
  Object.assign(g.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
  g.style.setProperty('--cols', f.cols); g.style.setProperty('--cell', `${cell}px`); g.style.setProperty('--gx', `${gx}px`); g.style.setProperty('--gy', `${gy}px`);
}
addEventListener('resize', () => fitGrid());

// moving the row by hand: drag (mouse or finger), sideways wheel or trackpad, arrow keys, chevrons.
// Each pauses the roll, which picks up again two seconds after the last touch. A drag is not a click.
const hold = () => { parade.held = performance.now() + 2000; };
let drag = null;
addEventListener('pointerdown', e => {
  const box = e.target.closest?.('#parade');
  if (!box || !parade.nudge || e.button > 0 || e.pointerType === 'touch') return; // fingers: handled by the touch events below
  drag = { x: e.clientX, moved: false, id: e.pointerId }; parade.target = null; hold();
});
// Fingers use touch events, which iPhones deliver reliably (pointer events there can be cut off by the browser's own
// gestures). A sideways swipe moves the row and is kept from the page; an up-and-down one scrolls the page as usual.
let swipe = null;
addEventListener('touchstart', e => {
  if (!e.target.closest?.('#parade') || !parade.nudge || e.touches.length !== 1) { swipe = null; return; }
  const t = e.touches[0];
  swipe = { x: t.clientX, y: t.clientY, dir: '' }; parade.target = null; hold();
}, { passive: true });
addEventListener('touchmove', e => {
  if (!swipe || e.touches.length !== 1) return;
  const t = e.touches[0], dx = t.clientX - swipe.x, dy = t.clientY - swipe.y;
  if (!swipe.dir) { if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return; swipe.dir = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'; }
  if (swipe.dir !== 'x') return;
  e.preventDefault();
  parade.nudge(dx); swipe.x = t.clientX; swipe.y = t.clientY; swipe.moved = true; hold();
}, { passive: false });
addEventListener('touchend', () => {
  if (swipe && swipe.moved) { const stop = ev => { ev.stopPropagation(); ev.preventDefault(); }; addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => removeEventListener('click', stop, { capture: true }), 400); }
  swipe = null;
});
addEventListener('touchcancel', () => { swipe = null; });
addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x;
  if (!drag.moved && Math.abs(dx) < 6) return;
  drag.moved = true; drag.x = e.clientX; parade.nudge(dx); hold();
});
const endDrag = () => {
  if (drag && drag.moved) { const stop = ev => { ev.stopPropagation(); ev.preventDefault(); }; addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => removeEventListener('click', stop, { capture: true }), 60); }
  drag = null;
};
addEventListener('pointerup', endDrag);
addEventListener('pointercancel', endDrag);
document.addEventListener('wheel', e => {
  if (!e.target.closest?.('#parade') || !parade.nudge) return;
  const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
  if (!dx) return; // up-and-down wheel stays with the page
  e.preventDefault(); parade.target = null; parade.nudge(-dx); hold();
}, { passive: false });
document.addEventListener('keydown', e => {
  if (!e.target.closest?.('#parade') || !parade.nudge || !/^Arrow(Left|Right)$/.test(e.key)) return;
  e.preventDefault(); parade.target = null; parade.nudge(e.key === 'ArrowLeft' ? 120 : -120); hold();
});
document.addEventListener('click', e => {
  const c = e.target.closest('.rowchev');
  if (!c || parade.x == null) return;
  hold();
  beganScrolling();
  if (+c.dataset.row > 0) document.querySelectorAll('#parade .is-ahead').forEach(el => el.classList.remove('is-ahead'));
  parade.target = (parade.target ?? parade.x) - +c.dataset.row * $('#parade').clientWidth * 0.7;
});

function pills(cfg) {
  // button_style in Config: poster (cream blocks), night (dark blocks, extruded letters) or enamel (blue sign)
  const look = new URLSearchParams(location.search).get('buttons') || cfg.button_style || 'poster';
  document.body.dataset.buttons = ['poster', 'night', 'enamel'].includes(look) ? look : 'poster';
  const pl = $('#plate'), on = String(cfg.corner_plate || 'on').toLowerCase() !== 'off';
  pl.hidden = !on;
  if (on) pl.innerHTML = plate(cfg);
  // icon buttons: Instagram (a camera) and his Bring a Trailer profile (an auction gavel)
  const icons = {
    instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h2l1.5-2h6l1.5 2h2A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/><circle cx="12" cy="13" r="4"/><circle cx="17.6" cy="9.2" r=".6" class="fill"/></svg>',
    bat: '<span class="bat-mark" aria-hidden="true"></span>', // the Bring a Trailer lettering from the badge Alex supplied, inked in the button's colour
  };
  [['instagram', cfg.instagram_url, cfg.instagram_label || 'Instagram'], ['bat', cfg.bat_url || 'https://bringatrailer.com/member/blunksgarage/', cfg.bat_label || 'Bring a Trailer']].forEach(([id, url, label]) => {
    const a = $('#' + id);
    a.hidden = !safeUrl(url);
    a.href = safeUrl(url) || '#';
    a.title = label; a.setAttribute('aria-label', `${label} (opens in a new tab)`);
    a.innerHTML = icons[id];
  });
  $('#clock').hidden = !cfg.clock_label;
  $('#clock .pill__label').textContent = cfg.clock_label || '';
  tick();
}

export const galleries = {};
export const caption = name => name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ');

/** "1988 BMW R100GS". A model that already starts with the brand (older rows) is not given it twice. */
const modelLine = b => [b.year, b.brand && !String(b.model || '').toLowerCase().startsWith(String(b.brand).toLowerCase()) ? b.brand : '', b.model].filter(Boolean).join(' ');

function pressHtml(b) {
  const items = press(b.press).filter(i => i.url || i.title);
  if (!items.length) return '';
  return `<div class="press"><h3>Press</h3><ul>${items.map(i => {
    const g = pressGuess(i.url), date = i.date || g.date, icon = i.icon || g.icon;
    return `<li>${icon ? `<img class="press__ico" src="${esc(icon)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : '<span class="press__ico"></span>'}
      <span>${i.url ? `<a href="${esc(i.url)}" target="_blank" rel="noopener">${esc(i.title || g.host)}</a>` : esc(i.title)}
      <small class="mono">${esc([g.host, date && niceDate(date)].filter(Boolean).join(' \u00b7 '))}</small></span></li>`;
  }).join('')}</ul></div>`;
}

const NOTE_ICON = '<svg class="press__ico note__ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="13" height="18" rx="1.5"/><path d="M4 7H2.5M4 12H2.5M4 17H2.5M7.5 8h6M7.5 11.5h6M7.5 15h3.5"/><path d="m20.5 6.5-6 9-1 2.5 2.2-1.5 6-9z"/></svg>';
/** Judd's build notes: Instagram posts about the build, oldest first, each the caption linking to the post. */
window.NOTE_SVG = NOTE_ICON;
function notesHtml(b, cfg) {
  const items = press(b.notes).filter(i => i.url || i.title).map(i => ({ ...i, date: i.date || pressGuess(i.url).date }))
    .sort((x, y) => (x.date || '9').localeCompare(y.date || '9'));
  if (!items.length) return '';
  return `<div class="press notes"><h3>${NOTE_ICON}${esc(cfg.notes_label || 'Build notes')}</h3><ul>${items.map(i => `<li>${/^https:\/\/lh3\.googleusercontent\.com\/d\//.test(i.icon || '') ? `<a class="note__pic" href="${esc(i.url)}" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true"><img class="note__thumb" src="${esc(i.icon)}" alt="" loading="lazy" onerror="this.parentNode.classList.add('note__pic--none');this.outerHTML=window.NOTE_SVG||''"></a>` : `<span class="note__pic note__pic--none">${NOTE_ICON}</span>`}
      <span>${i.url ? `<a href="${esc(i.url)}" target="_blank" rel="noopener">${esc(i.title || 'Post on Instagram')}</a>` : esc(i.title)}
      <small class="mono">${esc([i.date && niceDate(i.date), 'Instagram'].filter(Boolean).join(' \u00b7 '))}</small></span></li>`).join('')}</ul></div>`;
}

function bikeHtml(b, cfg) {
  galleries[b.slug] = b.images || [];
  const dots = colors(b.colors).map(c => `<a href="#" class="swatch${same(c.name, state.color) ? ' is-on' : ''}" data-color="${esc(c.name)}" title="${esc(c.name)}" aria-label="Color: ${esc(c.name)}" style="--c:${esc(c.hex || '#ccc')}"></a>`).join('');
  const meta = [[builtOf(b).word, esc(builtOf(b).year)], ['Weight', esc(b.weight)], ['Colors', dots], ['Shows', links(b.shows)]]
    .filter(([, v]) => v).map(([k, v]) => `<div><b>${k}:</b> ${v}</div>`).join('');
  const tags = list(b.tags).map(t => `<a href="#" data-tag="${esc(t)}" class="${same(t, state.tag) ? 'is-on' : ''}">${esc(t)}</a>`).join(', ');
  const thumbs = (b.images || []).map((im, i) =>
    `<button class="thumb" type="button" data-i="${i}" aria-label="Open photo ${i + 1} of ${esc(b.name)}"><img loading="lazy" data-id="${esc(im.id || '')}" data-w="640" src="${esc(imgUrl(im, 640))}" alt="${esc(b.name)}, photo ${i + 1}"></button>`).join('');
  return `<article class="bike-row is-open" id="${esc(b.slug)}">
    <button type="button" class="rowclose" data-open="${esc(b.slug)}" aria-label="Close ${esc(b.name)}">Close &times;</button>
    <header><h2 class="nick">${esc(b.name)}</h2><p class="mono">${esc(modelLine(b))}</p>
      ${engineOf(b) ? `<p class="mono"><a href="#" data-engine="${esc(engineOf(b))}" title="Show all ${esc(engineOf(b))} bikes">${esc(engineOf(b))}</a></p>` : ''}</header>
    <div class="bike-row__text"><div class="meta">${meta}</div><div class="prose">${rich(b.description)}</div>${notesHtml(b, cfg)}${pressHtml(b)}</div>
    <div class="bike-row__tags">${tags ? `<h3>${esc(cfg.tags_label || 'Category')}</h3><p class="mono">${tags}</p>` : ''}</div>
    <div class="thumbs" data-gallery="${esc(b.slug)}">${thumbs}</div>
  </article>`;
}

/* ---------- filters ---------- */

function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  state.engine = p.get('show') || '';
  state.tag = p.get('tag') || '';
  state.color = p.get('color') || '';
  state.open = p.get('bike') || '';
}
function writeHash() {
  const p = new URLSearchParams();
  if (state.engine) p.set('show', state.engine);
  if (state.tag) p.set('tag', state.tag);
  if (state.color) p.set('color', state.color);
  if (state.open) p.set('bike', state.open);
  history.replaceState(null, '', p.toString() ? `#${p}` : location.pathname + location.search);
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-engine], [data-tag], [data-color]');
  if (!a || state.editing) return;
  e.preventDefault();
  if ('engine' in a.dataset) state.engine = a.dataset.engine;
  // clicking the active tag or color again clears it
  if ('tag' in a.dataset) state.tag = same(a.dataset.tag, state.tag) ? '' : a.dataset.tag;
  if ('color' in a.dataset) state.color = same(a.dataset.color, state.color) ? '' : a.dataset.color;
  writeHash();
  render();
});
// open a bike from the header row; the same bike again, or its Close button, shuts it
document.addEventListener('click', e => {
  const t = e.target.closest('[data-open]');
  // grid on a phone: the first tap on a bike lifts it and shows its label, a second tap on it opens it
  if (noHover.matches && !state.editing) {
    const picked = $('.gridbike.is-picked');
    if (t && t.classList.contains('gridbike') && t !== picked) {
      picked?.classList.remove('is-picked'); t.classList.add('is-picked'); $('#grid').classList.add('has-pick'); setTip(t);
      $('#tip').insertAdjacentHTML('beforeend', '<svg class="tip__more" viewBox="0 0 20 8" aria-hidden="true"><polyline points="1,1 10,7 19,1"/></svg>'); // tap again: more below
      return;
    }
    if (picked && t !== picked) { picked.classList.remove('is-picked'); $('#grid').classList.remove('has-pick'); setTip(null); if (!t) return; }
    if (picked && t === picked) { picked.classList.remove('is-picked'); $('#grid').classList.remove('has-pick'); setTip(null); }
  }
  if (!t || state.editing) return;
  state.open = state.open === t.dataset.open ? '' : t.dataset.open;
  writeHash();
  render();
  if (state.open) document.getElementById(state.open)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
addEventListener('hashchange', () => { if (!state.editing) { readHash(); render(); } });

/* ---------- lightbox ---------- */

const lb = $('#lightbox');
function showPhoto(i) {
  const { list: l } = state.lightbox;
  state.lightbox.i = (i + l.length) % l.length;
  const im = l[state.lightbox.i], img = $('img', lb);
  delete img.dataset.retried;
  img.dataset.id = im.id || ''; img.dataset.w = 2000;
  img.src = imgUrl(im, 2000); img.alt = caption(im.name);
  $('.lb__count', lb).textContent = `${state.lightbox.i + 1} / ${l.length}`;
  lb.classList.toggle('is-single', l.length < 2);
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-gallery] [data-i]');
  if (!b || state.editing) return;
  state.lightbox.list = galleries[b.closest('[data-gallery]').dataset.gallery] || [];
  if (!state.lightbox.list.length) return;
  lb.hidden = false; document.body.classList.add('is-locked');
  showPhoto(+b.dataset.i);
  $('.lb__close', lb).focus();
});
/** The yellow banner shown from the third click until the editor (or its passcode box) is on screen. */
export function loading(on, msg = 'Opening the editor') {
  $('#adminload')?.remove();
  if (on) document.body.insertAdjacentHTML('beforeend', `<div id="adminload" role="status"><span>${esc(msg)}</span></div>`);
}
function openEditor() {
  loading(true);
  import(`./admin.js?v=${BUILD}`).then(m => m.open()).catch(() => loading(false));
}

/** The About photos do not open the viewer. Three quick clicks on the map open the editor. */
let secret = { n: 0, timer: 0 };
document.addEventListener('click', e => {
  if (state.editing || !e.target.closest('[data-secret]')) return;
  secret.n++;
  clearTimeout(secret.timer);
  if (secret.n >= 3) { secret.n = 0; openEditor(); return; }
  secret.timer = setTimeout(() => { secret.n = 0; }, 600);
});
const closeLb = () => { lb.hidden = true; document.body.classList.remove('is-locked'); };
lb.addEventListener('click', e => {
  if (e.target.closest('.lb__prev')) showPhoto(state.lightbox.i - 1);
  else if (e.target.closest('.lb__next') || e.target.tagName === 'IMG') showPhoto(state.lightbox.i + 1);
  else closeLb();
});
addEventListener('keydown', e => {
  if (lb.hidden) return;
  if (e.key === 'Escape') closeLb();
  if (e.key === 'ArrowLeft') showPhoto(state.lightbox.i - 1);
  if (e.key === 'ArrowRight') showPhoto(state.lightbox.i + 1);
});

/* ---------- clock ---------- */

function tick() {
  if (!state.site) return;
  let t;
  const o = { hour: 'numeric', minute: '2-digit' };
  try { t = new Intl.DateTimeFormat('en-US', { ...o, timeZone: state.site.config.timezone || 'America/Los_Angeles' }).format(new Date()); }
  catch { t = new Intl.DateTimeFormat('en-US', o).format(new Date()); }
  $('#clock time').textContent = t;
}
setInterval(tick, 5000);

/* ---------- data ---------- */

const valid = d => d && d.config && Array.isArray(d.bikes);
async function getJson(url) { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return r.json(); }

let snapshot = null;
/** Until a bike's photos are in Drive, show the copies listed in the repo snapshot. */
export function useSite(d) {
  if (snapshot) d.bikes.forEach(b => { if (!(b.images || []).length) b.images = (snapshot.bikes.find(s => s.slug === b.slug) || {}).images || []; });
  state.site = d;
}

async function start() {
  readHash();
  initLogo();
  // 1. last good copy from this browser, so repeat visits paint instantly
  try { const c = JSON.parse(localStorage.getItem(CACHE_KEY)); if (valid(c)) { state.site = c; render(); } } catch { /* no cache */ }
  // 2. the snapshot in the repo: shown while there is no API, and on a first visit while it loads
  try { const f = await getJson('data/fallback.json'); if (valid(f)) { snapshot = f; if (!state.site || !API_URL) { state.site = f; render(); } } } catch { /* keep going */ }
  // 3. the live sheet
  if (API_URL) {
    try {
      const d = await getJson(API_URL);
      if (valid(d) && !state.editing) {
        useSite(d); render();
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(d)); } catch { /* storage full or blocked */ }
      }
    } catch (err) { console.warn('Live data unavailable, showing the saved copy.', err); }
  }
  liveDone = true;
  if (state.site && !state.editing) parade();
  if (!state.site) $('#bikes').innerHTML = '<p class="empty">The archive could not be loaded. Please try again in a moment.</p>';
}
start();
// a second way into the editor, in case the map photo is ever removed
if (location.hash === '#edit') openEditor();
