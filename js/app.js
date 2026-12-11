import { API_URL } from './config.js';
import { LOGO_VIEWS, logoHtml, plate, ride } from './logo.js';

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
/** What can be told from the address alone: many sites put the date in the path (/2021/11/30/...). */
export function pressGuess(url) {
  const m = String(url).match(/\/((?:19|20)\d{2})\/(0[1-9]|1[0-2])\/(0[1-9]|[12]\d|3[01])(?:\/|$)/);
  const host = hostOf(url);
  return { date: m ? `${m[1]}-${m[2]}-${m[3]}` : '', icon: host ? `https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(host)}` : '', host };
}
export const niceDate = iso => { const [y, m, d] = iso.split('-').map(Number); return y ? new Date(y, m - 1, d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : ''; };

/** "Gulf blue #6bb7e0, Orange #f26b1d" to [{name, hex}]. */
export function colors(text) {
  return list(text).map(c => { const m = c.match(/^(.*?)\s*(#[0-9a-f]{3,8})$/i); return m ? { name: m[1].trim() || m[2], hex: m[2] } : { name: c, hex: '' }; });
}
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
  parade();
  // ?logo=ridge previews a view without changing the sheet
  const view = new URLSearchParams(location.search).get('logo') || cfg.logo_view || 'stacked';
  if (!$('#logo').innerHTML || view !== state.logoView) setLogo(view, !$('#logo').innerHTML);

  if (state.editing && state.adminRender) { $('#filters').innerHTML = ''; state.adminRender(); pills(cfg); return; }

  // Show filter: the engine models in Config order, limited to ones a bike actually uses
  const used = [...new Set(bikes.map(engineOf).filter(Boolean))];
  const engines = [...list(cfg.engine_types).filter(e => used.some(u => same(u, e))), ...used.filter(u => !list(cfg.engine_types).some(e => same(u, e)))];
  if (state.engine && !engines.some(f => same(f, state.engine))) state.engine = '';
  const opt = (label, v) => `<a href="#" data-engine="${esc(v)}" class="${same(v, state.engine) ? 'is-on' : ''}">${esc(label)}</a>`;
  const chip = (kind, v) => (v ? `<a href="#" class="filters__tag is-on" data-${kind}="" title="Clear">${esc(v)} &times;</a>` : '');
  $('#filters').innerHTML = `<div class="filters__in"><span>${esc(cfg.filter_label || 'Show')}:</span>${opt('All', '')}${engines.map(f => opt(f, f)).join('')}${chip('tag', state.tag)}${chip('color', state.color)}</div>`;

  const shown = bikes.filter(b => b.visible !== false
    && (!state.engine || same(engineOf(b), state.engine))
    && (!state.tag || list(b.tags).some(t => same(t, state.tag)))
    && (!state.color || colors(b.colors).some(c => same(c.name, state.color))));
  $('#bikes').innerHTML = shown.map(b => bikeHtml(b, cfg)).join('') || `<p class="empty">No bikes match that filter. <a href="#" data-engine="" data-tag="" data-color="">Show all</a></p>`;

  const about = $('#about'), aboutImgs = (state.site.site || []).filter(i => /^about/i.test(i.name));
  about.hidden = !cfg.about_text && !aboutImgs.length;
  about.innerHTML = `<h2 class="label">${esc(cfg.about_title || 'About')}</h2><div class="prose">${rich(cfg.about_text)}</div>
    <div class="about__imgs">${aboutImgs.map(im => `<figure${/map/i.test(im.name) ? ' data-secret' : ''}><img loading="lazy" data-id="${esc(im.id || '')}" data-w="1200" src="${esc(imgUrl(im, 1200))}" alt="${esc(caption(im.name))}"></figure>`).join('')}</div>`;
  $('#footer').textContent = cfg.footer_text || '';

  pills(cfg);
}

/* ---------- the ride along the bottom of the header ---------- */

/** Cutout pictures by Drive file id, as data: addresses fetched from the API (Drive's image links lose the transparency). */
export const cutData = {};
export const cutSrc = b => (b.cutout && (cutData[b.cutout.id] || '')) || '';
let cutAsked = '';
async function loadCutouts() {
  const need = state.site.bikes.filter(b => b.cutout && b.cutout.id && !cutData[b.cutout.id]).map(b => b.cutout.id + ':' + (b.cutout.v || '')).join('|');
  if (!need || need === cutAsked || !API_URL) return;
  cutAsked = need;
  try {
    const d = await getJson(API_URL + '?cutouts=1');
    Object.assign(cutData, d.cutouts || {});
    parade();
    if (state.editing && state.adminRender) state.adminRender();
  } catch (err) { console.warn('Cutouts unavailable.', err); }
}

const yearOf = b => parseInt(b.built, 10) || parseInt(b.year, 10) || 9999;
let paradeKey = '';
/**
 * Every bike with a cutout crosses the header left to right, oldest build first, at one steady speed.
 * The gaps between them are uneven and re-drawn on each visit. One lap lasts until the last bike is across.
 * Clicking a rider opens that bike's section below.
 */
function parade() {
  const box = $('#parade');
  loadCutouts();
  const riders = state.site.bikes.filter(b => cutSrc(b) && b.visible !== false).map((b, i) => ({ b, i })).sort((x, y) => yearOf(x.b) - yearOf(y.b) || x.i - y.i).map(x => x.b);
  const key = riders.map(b => `${b.cutout.id}:${b.cutout.v || ''}:${b.cutout_flip || ''}`).join('|') + '@' + Math.round(innerWidth / 50);
  if (key === paradeKey) return;
  paradeKey = key;
  box.innerHTML = '';
  if (!riders.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const W = box.clientWidth || innerWidth, run = 260, speed = 46 + W / 60; // px per second: unhurried at any width
  const cross = (W + run * 2) / speed * 1000;
  let at = 600;
  const starts = riders.map(() => { const t = at; at += 5200 + Math.random() * 7800; return t; });
  const lap = Math.max(at, starts[starts.length - 1] + cross + 1500);
  riders.forEach((b, n) => {
    const el = document.createElement('div');
    el.className = 'parade__bike';
    el.innerHTML = `<img src="${esc(cutSrc(b))}" data-open="${esc(b.slug)}" title="${esc(b.name)}" alt=""${/^(yes|true|1)$/i.test(b.cutout_flip || '') ? ' class="is-flipped"' : ''} style="animation-delay:-${(Math.random() * 0.9).toFixed(2)}s">`;
    box.append(el);
    el.animate([{ transform: `translateX(${-run}px)`, offset: 0 }, { transform: `translateX(${W + run}px)`, offset: cross / lap }, { transform: `translateX(${W + run}px)`, offset: 1 }],
      { duration: lap, delay: starts[n], iterations: Infinity, fill: 'backwards' });
  });
}
let resizeTimer = 0;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (state.site) parade(); }, 300); });

function pills(cfg) {
  const pl = $('#plate'), on = String(cfg.corner_plate || 'on').toLowerCase() !== 'off';
  pl.hidden = !on;
  if (on) pl.innerHTML = plate(cfg);
  const ig = $('#instagram');
  ig.hidden = !safeUrl(cfg.instagram_url);
  ig.href = safeUrl(cfg.instagram_url) || '#';
  ig.innerHTML = `${esc(cfg.instagram_label || 'Instagram')} <span aria-hidden="true">↗</span>`;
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

function bikeHtml(b, cfg) {
  galleries[b.slug] = b.images || [];
  const dots = colors(b.colors).map(c => `<a href="#" class="swatch${same(c.name, state.color) ? ' is-on' : ''}" data-color="${esc(c.name)}" title="${esc(c.name)}" aria-label="Color: ${esc(c.name)}" style="--c:${esc(c.hex || '#ccc')}"></a>`).join('');
  const meta = [['Built', esc(b.built)], ['Weight', esc(b.weight)], ['Colors', dots], ['Shows', links(b.shows)]]
    .filter(([, v]) => v).map(([k, v]) => `<div><b>${k}:</b> ${v}</div>`).join('');
  const tags = list(b.tags).map(t => `<a href="#" data-tag="${esc(t)}" class="${same(t, state.tag) ? 'is-on' : ''}">${esc(t)}</a>`).join(', ');
  const thumbs = (b.images || []).map((im, i) =>
    `<button class="thumb" type="button" data-i="${i}" aria-label="Open photo ${i + 1} of ${esc(b.name)}"><img loading="lazy" data-id="${esc(im.id || '')}" data-w="640" src="${esc(imgUrl(im, 640))}" alt="${esc(b.name)}, photo ${i + 1}"></button>`).join('');
  const open = state.open === b.slug;
  // closed by default: only the name block shows, and a click anywhere on the row opens it
  return `<article class="bike-row${open ? ' is-open' : ' is-closed'}" id="${esc(b.slug)}"${open ? '' : ` data-open="${esc(b.slug)}"`}>
    <header><h2 class="nick"><button type="button" data-open="${esc(b.slug)}" aria-expanded="${open}">${esc(b.name)}</button></h2><p class="mono">${esc(modelLine(b))}</p>
      ${engineOf(b) ? `<p class="mono"><a href="#" data-engine="${esc(engineOf(b))}" title="Show all ${esc(engineOf(b))} bikes">${esc(engineOf(b))}</a></p>` : ''}</header>
    <div class="bike-row__text"><div class="meta">${meta}</div><div class="prose">${rich(b.description)}</div>${pressHtml(b)}</div>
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
// open or close one bike; a rider in the header or a closed row both lead here
document.addEventListener('click', e => {
  const t = e.target.closest('[data-open]');
  if (!t || state.editing || e.target.closest('a')) return;
  const slug = t.dataset.open, fromRide = !!t.closest('#parade');
  state.open = state.open === slug && !fromRide ? '' : slug;
  if (fromRide) { state.engine = state.tag = state.color = ''; } // make sure the bike is not filtered out
  writeHash();
  render();
  if (state.open) { const row = document.getElementById(slug); if (row && (fromRide || row.getBoundingClientRect().top < 60)) row.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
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
  import('./admin.js').then(m => m.open()).catch(() => loading(false));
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
  if (!state.site) $('#bikes').innerHTML = '<p class="empty">The archive could not be loaded. Please try again in a moment.</p>';
}
start();
// a second way into the editor, in case the map photo is ever removed
if (location.hash === '#edit') openEditor();
