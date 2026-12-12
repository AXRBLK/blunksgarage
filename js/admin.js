// The editor. Loaded only after three clicks on the map (or #edit in the address).
// Works on a draft copy of the site; nothing reaches the sheet until Save.
import { LOGO_VIEWS } from './logo.js';
import { state, render, loading, API_URL, esc, list, same, cleanHtml, rich, links, colors, engineOf, builtOf, builtYear, imgUrl, useSite, press, pressText, pressGuess, instaDate, cutData, cutSrc, cutAdj, cutStyle, cutSize, BUILD } from './app.js';

const $ = (s, el = document) => el.querySelector(s);
const clone = o => JSON.parse(JSON.stringify(o));
const PASS_KEY = 'blunksgarage-passcode';
let draft = null, dirty = false, busy = '', passcode = '', savedRange = null, armed = null;

const SETTINGS = [
  ['site_title', 'Site title'], ['location', 'Location line'], ['welcome_text', 'Welcome text (top right)'],
  ['filter_label', 'Filter label'], ['tags_label', 'Tags heading'], ['engine_types', 'Engine models (comma separated, in filter order)'],
  ['instagram_label', 'Instagram button name (shown on hover)'], ['instagram_url', 'Instagram link'], ['bat_url', 'Bring a Trailer link'], ['clock_label', 'Clock label'],
  ['timezone', 'Clock time zone'], ['logo_view', 'Logo view', LOGO_VIEWS], ['logo_invert', 'Logo colours reversed (light on dark)', ['off', 'on']], ['bike_view', 'How the bikes show', ['ride', 'grid']], ['grid_photo', 'Header photo behind the grid', ['off', 'on']], ['button_style', 'Corner buttons', ['poster', 'night', 'enamel']], ['corner_plate', 'Number plate in the lower left corner', ['on', 'off']], ['row_bike_size', 'Size of the bikes in the header row, percent (100 = normal)'], ['row_speed', 'Speed of the header row, pixels a second (30 = normal, 0 = still)'], ['cutout_cleanup', 'Cutout clean-up, 0 to 100 (higher removes more leftover background, and more black bike parts)'], ['cutout_edge', 'Cutout edge hardness, 0 to 127'], ['plate_number', 'Number on the plate'], ['footer_text', 'Footer line']
];

/* ---------- talking to the sheet ---------- */

async function api(action, body = {}) {
  // text/plain keeps this a "simple" request, which is what Apps Script web apps accept cross-site
  const r = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, passcode, ...body }) });
  let d;
  try { d = await r.json(); } catch { throw new Error('The backend did not answer as expected. Deploy the latest backend/Code.gs as a new version.'); }
  if (!d.ok) throw new Error(d.error || 'Something went wrong.');
  return d;
}

/* ---------- opening and closing ---------- */

export async function open() {
  if (state.editing || $('#gate')) { loading(false); return; }
  if (!API_URL) { loading(false); alertBar('The editor needs the Apps Script URL in js/config.js.'); return; }
  try { passcode = sessionStorage.getItem(PASS_KEY) || ''; } catch { passcode = ''; }
  if (passcode) { try { return begin((await api('login')).site); } catch { passcode = ''; } }
  loading(false);
  const gate = document.createElement('form');
  gate.id = 'gate';
  gate.innerHTML = `<div class="gate__box"><h2>Edit Blunk's Garage</h2><label for="gate-pass">Passcode</label>
    <input id="gate-pass" type="password" autocomplete="current-password" required>
    <p class="gate__msg" role="alert"></p>
    <div class="gate__row"><button type="button" data-x>Cancel</button><button type="submit" class="is-main">Open editor</button></div></div>`;
  document.body.append(gate);
  $('input', gate).focus();
  gate.addEventListener('click', e => { if (e.target === gate || e.target.closest('[data-x]')) gate.remove(); });
  gate.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('.is-main', gate);
    passcode = $('input', gate).value;
    btn.disabled = true; btn.textContent = 'Checking…';
    loading(true);
    try {
      const { site } = await api('login');
      try { sessionStorage.setItem(PASS_KEY, passcode); } catch { /* fine without */ }
      gate.remove();
      begin(site);
    } catch (err) {
      loading(false);
      $('.gate__msg', gate).textContent = err.message === 'Failed to fetch' ? 'Could not reach the sheet. Check the connection and try again.' : err.message;
      btn.disabled = false; btn.textContent = 'Open editor';
    }
  });
}

function begin(site) {
  loading(false);
  draft = clone(site);
  dirty = false;
  state.site = site;
  state.editing = true;
  state.adminRender = paint;
  document.body.classList.add('is-editing');
  render();
  scrollTo({ top: 0 });
}

function close() {
  state.editing = false;
  state.adminRender = null;
  document.body.classList.remove('is-editing');
  $('#adminbar')?.remove();
  $('#about').classList.remove('is-edit');
  useSite(state.site);
  render();
}

addEventListener('beforeunload', e => { if (state.editing && dirty) e.preventDefault(); });

/* ---------- painting the editable page ---------- */

const field = (f, v, ph, cls = '') => `<input class="ed ${cls}" data-f="${f}" value="${esc(v)}" placeholder="${esc(ph)}" aria-label="${esc(ph)}">`;
const FMT = `<div class="rte__bar" aria-label="Text formatting"><button type="button" data-fmt="bold" title="Bold"><b>B</b></button><button type="button" data-fmt="italic" title="Italic"><i>I</i></button><button type="button" data-fmt="underline" title="Underline"><u>U</u></button><button type="button" data-fmt="mark" title="Highlight"><mark>H</mark></button><button type="button" data-fmt="insertUnorderedList" title="Bulleted list">&bull; List</button><button type="button" data-fmt="link" title="Add a link">Link</button><button type="button" data-fmt="unlink" title="Remove link">Unlink</button><span class="fmt__url" hidden><input type="url" placeholder="https://\u2026" aria-label="Link address"><button type="button" data-fmt="link-ok">Add</button></span><span class="rte__hint" role="status"></span></div>`;
/** A text box with its own formatting buttons above it. */
const richBox = (f, html, ph, inline, attr = 'data-rich') => `<div class="rte${inline ? ' rte--inline' : ''}">${FMT}<div class="ed ed--rich" contenteditable="true" ${attr}="${f}"${inline ? ' data-inline' : ''} data-ph="${esc(ph)}" role="textbox" aria-label="${esc(ph)}">${html}</div></div>`;
const NOTE_ICON = '<svg class="press__ico note__ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="13" height="18" rx="1.5"/><path d="M4 7H2.5M4 12H2.5M4 17H2.5M7.5 8h6M7.5 11.5h6M7.5 15h3.5"/><path d="m20.5 6.5-6 9-1 2.5 2.2-1.5 6-9z"/></svg>';
/** Press articles and Judd's build notes (Instagram posts) share one editor: label, date, link, look-up and remove. */
const LISTS = {
  press: { title: 'Press', label: 'Link label', date: 'Date published', add: 'Paste an article link', more: 'Add another article', del: 'Remove this link' },
  notes: { title: 'Build notes', label: 'Caption', date: 'Date posted', add: 'Paste an Instagram post link', more: 'Add another build note', del: 'Remove this note' },
};
function linkList(b, f) {
  const L = LISTS[f], items = press(b[f]), adding = !items.length || (b.adding || {})[f];
  return `<div class="pressed${f === 'notes' ? ' pressed--notes' : ''}" data-list="${f}"><h3>${L.title}</h3>
    ${items.map((it, k) => { const g = pressGuess(it.url); return `<div class="pressed__item" data-k="${k}">
      ${f === 'notes' ? (notePic(it) ? `<img class="note__thumb" src="${esc(notePic(it))}" alt="" onerror="this.outerHTML=NOTE_SVG">` : NOTE_ICON) : `<img class="press__ico" src="${esc(it.icon || g.icon)}" alt="" onerror="this.style.visibility='hidden'">`}
      <input class="ed" data-press="title" value="${esc(it.title)}" placeholder="${L.label}" aria-label="${L.label}">
      <input class="ed ed--date" type="date" data-press="date" value="${esc(it.date || g.date)}" aria-label="${L.date}">
      <input class="ed ed--url" type="url" data-press="url" value="${esc(it.url)}" placeholder="https://\u2026" aria-label="Link">
      <button type="button" data-act="press-refresh" title="Look the link up again">&#8635;</button>${twoStep('press-del', '&times;', L.del)}</div>`; }).join('')}
    ${adding
      ? `<div class="pressed__add">${f === 'notes' ? NOTE_ICON : '<span class="press__ico"></span>'}<input class="ed ed--url" type="url" placeholder="${L.add}" aria-label="${L.add}" data-press-add></div>`
      : `<button type="button" class="pressed__more" data-act="press-more" title="${L.more}" aria-label="${L.more}">+</button>`}
  </div>`;
}
/** A build note's picture: the copy kept in Drive (its icon field), not the Instagram favicon. */
const notePic = it => (/^https:\/\/lh3\.googleusercontent\.com\/d\//.test(it.icon || '') ? it.icon : '');
window.NOTE_SVG = NOTE_ICON;
const listOf = el => el.closest('[data-list]')?.dataset.list || 'press';
const twoStep = (act, label, title) => `<button type="button" data-act="${act}" data-confirm title="${esc(title)}">${label}</button>`;

/** "Added Dec 10, 2026, 8:55 PM" from the bike's added stamp, in the reader's own time zone. */
function addedText(b) {
  const t = Date.parse(b.added || '');
  return isNaN(t) ? 'Added: not recorded' : `Added ${new Date(t).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}`;
}

/** Every color named on any bike, once each (first spelling and shade win), for suggestions. */
/** A name for a colour picked out of a cutout: a colour already used on another bike if it is close, else a plain name. */
const PLAIN = [['Black', '#151515'], ['Charcoal', '#3a3a3c'], ['Grey', '#7d7f84'], ['Silver', '#c4c6ca'], ['White', '#f2f2f0'], ['Cream', '#e9dfc4'], ['Tan', '#b89a6e'], ['Brown', '#6b4a2f'],
  ['Red', '#b8242a'], ['Maroon', '#6a1c22'], ['Orange', '#e2622a'], ['Yellow', '#e8c42a'], ['Olive', '#6d6b34'], ['Green', '#3f8a4a'], ['Teal', '#2f8a8a'], ['Light blue', '#7fb3d9'], ['Blue', '#2f5fb3'], ['Navy', '#1f2d55'], ['Purple', '#6a3f8f']];
function colorName(hex) {
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), d = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  const t = rgb(hex), near = (list, max) => list.map(c => ({ ...c, dd: d(t, rgb(c.hex)) })).filter(c => c.dd < max).sort((a, b) => a.dd - b.dd)[0];
  const known = near(knownColors().filter(c => /^#[0-9a-f]{6}$/i.test(c.hex || '')), 45);
  return known ? { name: known.name, hex: known.hex } : { name: near(PLAIN.map(([name, h]) => ({ name, hex: h })), 999).name, hex };
}
/** Works out the cutout's three main colours and offers them under the bike's Colors. */
async function suggestColors(b) {
  const src = b.cutout && cutData[b.cutout.id];
  if (!src) return;
  try {
    const { topColors } = await import(`./cutout.js?v=${BUILD}`);
    const seen = new Set();
    b.suggest = (await topColors(src)).map(c => colorName(c.hex)).filter(c => !seen.has(c.name.toLowerCase()) && seen.add(c.name.toLowerCase()));
    render();
  } catch { /* no suggestions */ }
}

function knownColors() {
  const seen = new Map();
  draft.bikes.forEach(b => colors(b.colors).forEach(c => { const k = c.name.toLowerCase(); if (c.name && !seen.has(k)) seen.set(k, c); }));
  return [...seen.values()];
}

function engineTypes() {
  const out = list(draft.config.engine_types);
  draft.bikes.forEach(b => { const e = engineOf(b); if (e && !out.some(o => same(o, e))) out.push(e); });
  return out;
}

const SHARE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M12 15V3M7.5 7.5 12 3l4.5 4.5"/></svg>';
function photoTiles(images, slug, reorder = true) {
  const shareFrom = String(draft.config.share_from || '');
  return images.map((im, i) => `<div class="tile${im.id ? '' : ' is-borrowed'}${slug === 'site' && im.id && im.id === shareFrom ? ' is-share' : ''}" data-id="${esc(im.id || '')}">
      <img loading="lazy" data-id="${esc(im.id || '')}" data-w="640" src="${esc(imgUrl(im, 640))}" alt="">
      ${im.id ? `<div class="tile__btns">${reorder ? `<button type="button" data-act="img-left" title="Move earlier"${i ? '' : ' disabled'}>&larr;</button><button type="button" data-act="img-right" title="Move later"${i < images.length - 1 ? '' : ' disabled'}>&rarr;</button>` : ''}${reorder ? '<button type="button" data-act="img-cut" title="Cut this photo out for the ride across the header">&#9986;</button>' : ''}${slug === 'site' ? `<button type="button" data-act="img-share" class="tile__share" title="Use as the link preview (the picture shown when the site's link is shared)">${SHARE_ICON}</button>` : ''}${twoStep('img-del', '&times;', 'Remove photo')}</div>`
    : '<span class="tile__note" title="Still on the old site. Run importFromCargo to copy it to Drive.">old site</span>'}
    </div>`).join('')
    + `<label class="tile tile--add"><input type="file" accept="image/*" multiple data-upload="${esc(slug)}" hidden><span>+ Add photos</span></label>`;
}

function bikeRow(b, i) {
  const tagChips = list(b.tags).map(t => `<span class="chip">${esc(t)}<button type="button" data-act="tag-del" data-v="${esc(t)}" aria-label="Remove ${esc(t)}">&times;</button></span>`).join('');
  const colorChips = colors(b.colors).map((c, k) => `<span class="chip"><i class="swatch" style="--c:${esc(c.hex || '#ccc')}"></i>${esc(c.name)}<button type="button" data-act="color-del" data-v="${k}" aria-label="Remove ${esc(c.name)}">&times;</button></span>`).join('');
  return `<article class="bike-row is-edit${b.visible === false ? ' is-hidden' : ''}" data-slug="${esc(b.slug)}">
    <header>
      <label class="lbl">Nickname ${field('name', b.name, 'Nickname', 'ed--nick')}</label>
      <label class="lbl">Year ${field('year', b.year, 'Model year', 'ed--mono')}</label>
      <label class="lbl">Brand <input class="ed ed--mono" data-f="brand" value="${esc(b.brand)}" list="all-brands" placeholder="Brand" aria-label="Brand"></label>
      <label class="lbl">Model ${field('model', b.model, 'Model', 'ed--mono')}</label>
      <label class="lbl">Engine model <input class="ed ed--mono" data-f="engine" data-engine-pick value="${esc(engineOf(b))}" list="all-engines" placeholder="Type to search" aria-label="Engine model" autocomplete="off"></label>
      <div class="rowbtns"><button type="button" data-act="up" title="Move up"${i ? '' : ' disabled'}>&uarr;</button><button type="button" data-act="down" title="Move down"${i < draft.bikes.length - 1 ? '' : ' disabled'}>&darr;</button>
      <button type="button" data-act="hide">${b.visible === false ? 'Show on site' : 'Hide'}</button>${twoStep('del', 'Delete', 'Delete this bike')}</div>
      ${b.visible === false ? '<p class="rownote">Hidden from the site</p>' : ''}
      <p class="rowadded">${addedText(b)}</p></header>
    <div class="bike-row__text">
      <div class="meta meta--edit">
        <span class="builtpick"><label class="switch"><span class="switch__side">Built</span><input type="checkbox" role="switch" data-built-word aria-label="Restored rather than built"${builtOf(b).word === 'Restored' ? ' checked' : ''}><span class="switch__track" aria-hidden="true"></span><span class="switch__side">Restored</span></label><input class="ed" data-built-year value="${esc(builtOf(b).year)}" placeholder="${builtOf(b).word === 'Restored' ? 'Year restored' : 'Year built'}" aria-label="Year"></span>
        <label>Weight ${field('weight', b.weight, 'Weight')}</label>
        <div class="chips"><span class="chips__label">Colors</span>${colorChips}<span class="chipadd"><input type="color" value="#2f6fb3" aria-label="Pick a color"><input type="text" placeholder="Color name" aria-label="Color name" data-color-name list="all-colors" autocomplete="off"><button type="button" data-act="color-add">Add</button></span>
          ${(() => { const mine = colors(b.colors).map(c => c.name.toLowerCase()), picks = knownColors().filter(c => !mine.includes(c.name.toLowerCase())).slice(0, 12);
            const mineAll = colors(b.colors).map(c => c.name.toLowerCase()), sugg = (b.suggest || []).filter(c => !mineAll.includes(c.name.toLowerCase()));
            const fromCut = sugg.length ? `<span class="colorpicks colorpicks--cut"><span class="colorpicks__label">From the cutout:</span>${sugg.map(c => `<button type="button" class="colorpick" data-act="color-pick" data-v="${esc(c.name)}" data-hex="${esc(c.hex)}" title="Add ${esc(c.name)}"><i class="swatch" style="--c:${esc(c.hex)}"></i>${esc(c.name)}</button>`).join('')}</span>`
              : (b.cutout && !b.suggest ? `<span class="colorpicks colorpicks--cut"><button type="button" class="colorpick" data-act="color-suggest" title="Pick out the cutout's three main colours">Suggest from the cutout</button></span>` : '');
            return fromCut + (picks.length ? `<span class="colorpicks"><span class="colorpicks__label">Used on other bikes:</span>${picks.map(c => `<button type="button" class="colorpick" data-act="color-pick" data-v="${esc(c.name)}" data-hex="${esc(c.hex)}" title="Add ${esc(c.name)}"><i class="swatch" style="--c:${esc(c.hex || '#ccc')}"></i>${esc(c.name)}</button>`).join('')}</span>` : ''); })()}</div>
        <div class="richrow"><span>Shows</span>${richBox('shows', links(b.shows), 'Shows', true)}</div>
      </div>
      ${richBox('description', rich(b.description), 'The story of this bike…')}
      ${linkList(b, 'notes')}
      ${linkList(b, 'press')}
    </div>
    <div class="bike-row__tags"><h3>${esc(draft.config.tags_label || 'Category')}</h3>
      <div class="chips chips--col">${tagChips}<input type="text" class="ed" list="all-tags" placeholder="Add a tag, press Enter" aria-label="Add a tag" data-tag-add></div></div>
    <div class="bike-row__photos">
      <div class="thumbs thumbs--edit">${photoTiles(b.images || [], b.slug)}</div>
      <div class="cutbox"><h3>Header ride</h3>
        ${erase && erase.slug === b.slug ? eraserHtml() : b.cutout ? `<div class="cutbox__stage"><div class="cutbox__img">${cutSrc(b) ? `<img src="${esc(cutSrc(b))}" alt="Cutout of ${esc(b.name)}" style="${cutStyle(b)}"${/^(yes|true|1)$/i.test(b.cutout_flip || '') ? ' class="is-flipped"' : ''}>` : '<span class="cutbox__wait">Loading the cutout\u2026</span>'}</div>
            <label class="cutbox__size" title="Size of this bike in the header row"><input type="range" min="60" max="135" step="5" value="${Math.round(cutSize(b) * 100)}" data-cut-size aria-label="Size of this bike in the header row"><output>${Math.round(cutSize(b) * 100)}%</output></label></div>
          ${[['brightness', 'Brightness'], ['contrast', 'Contrast'], ['saturation', 'Saturation']].map(([k, label]) => `<label class="cutbox__bright">${label} <input type="range" min="50" max="170" step="5" value="${Math.round(cutAdj(b, k) * 100)}" data-cut-adj="${k}" aria-label="Cutout ${k}"><output>${Math.round(cutAdj(b, k) * 100)}%</output></label>`).join('')}
          <p class="cutbox__note">It faces right in the header. If it is pointing backwards, flip it.</p>
          <div class="rowbtns"><button type="button" data-act="cut-flip">Flip</button><button type="button" data-act="cut-erase" title="Paint out parts of the cutout, such as the side stand"${cutSrc(b) ? '' : ' disabled'}>Erase</button>${twoStep('cut-del', 'Remove', 'Remove the cutout')}</div>`
        : '<p class="cutbox__note">No cutout yet. Press &#9986; on a side-on photo above, or use a new photo:</p>'}
        ${erase && erase.slug === b.slug ? '' : `<label class="cutbox__new"><input type="file" accept="image/*" data-cut-new hidden><span>&#9986; ${b.cutout ? 'Replace with' : 'Cut out'} a new photo</span></label>`}
      </div>
    </div>
  </article>`;
}

function paint() {
  const cfg = draft.config;
  const allTags = [...new Set(draft.bikes.flatMap(b => list(b.tags)))];
  $('#bikes').innerHTML = `<datalist id="all-tags">${allTags.map(t => `<option value="${esc(t)}">`).join('')}</datalist><datalist id="all-engines">${engineTypes().map(t => `<option value="${esc(t)}">`).join('')}</datalist><datalist id="all-colors">${knownColors().map(c => `<option value="${esc(c.name)}">`).join('')}</datalist><datalist id="all-brands">${[...new Set(draft.bikes.map(b => b.brand).filter(Boolean))].map(t => `<option value="${esc(t)}">`).join('')}</datalist>
    <div class="adders"><form class="addbike"><input class="ed" name="name" placeholder="Name of the new bike" aria-label="Name of the new bike" required><button type="submit">+ Add bike</button></form>
      <form class="importbike"><input class="ed" name="url" type="url" placeholder="Or paste one of your Bring a Trailer listing links" aria-label="Bring a Trailer listing link" data-bat required><button type="submit">Import listing</button></form>
      <label class="sorter">Sort the list <select class="ed" data-sort aria-label="Sort the list of bikes"><option value="">As arranged</option><option value="added-desc">Newest added first</option><option value="added-asc">Oldest added first</option><option value="built-desc">Newest built first</option><option value="built-asc">Oldest built first</option></select></label></div>
    ${draft.bikes.map(bikeRow).join('')}`;

  const about = $('#about');
  about.hidden = false;
  about.classList.add('is-edit');
  about.innerHTML = `<header><input class="ed ed--label" data-cfg="about_title" value="${esc(cfg.about_title)}" placeholder="About heading" aria-label="About heading"></header>
    <div class="prose">${richBox('about_text', rich(cfg.about_text), 'About the garage…', false, 'data-cfgrich')}</div>
    <div class="thumbs thumbs--edit about__imgs" data-slug="site">${photoTiles((draft.site || []).filter(i => /^about/i.test(i.name)), 'site', false)}</div>`;
  // site-wide settings sit below everything else
  $('#footer').innerHTML = `<details class="settings"><summary>Site settings</summary><div class="settings__grid">${SETTINGS.map(([k, label, opts]) => `<label>${label}${opts
      ? `<select class="ed" data-cfg="${k}">${opts.map(o => `<option${o === (cfg[k] || opts[0]) ? ' selected' : ''}>${o}</option>`).join('')}</select>`
      : `<input class="ed" data-cfg="${k}" value="${esc(cfg[k])}">`}</label>`).join('')}
      <label class="settings__file">Header photo<span><input type="file" accept="image/*" data-header-new hidden><b>Replace the header photo\u2026</b></span></label></div></details>`;
  mountEraser();
  bar();
}

function bar() {
  let el = $('#adminbar');
  if (!el) {
    el = document.createElement('div');
    el.id = 'adminbar';
    el.innerHTML = `<strong>Editing mode</strong><span class="adminbar__note">Changes go live when you press Save</span>
      <span class="adminbar__status" role="status"></span>
      <button type="button" data-bar="settings" class="adminbar__icon" title="Site settings" aria-label="Go to site settings"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 19.5 14.4 9.6M19.5 19.5 9.6 9.6"/><path d="M19.5 7.5A3 3 0 1 1 16.5 4.5M4.5 7.5A3 3 0 1 0 7.5 4.5"/></svg></button>
      <button type="button" data-bar="discard" data-confirm>Discard changes</button><button type="button" data-bar="save" class="is-main">Save and close</button><button type="button" data-bar="exit">Exit</button>`;
    document.body.append(el);
    el.addEventListener('click', onBar);
  }
  status();
}

/** A spoked wheel that turns while something is being worked on. */
const WHEEL = '<svg class="wheel" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2.5v19M2.5 12h19M5.3 5.3l13.4 13.4M18.7 5.3 5.3 18.7" stroke="currentColor" stroke-width="1.1"/></svg>';
/** Over the bike's cutout box: the photo being worked on, with a light sweeping across it, until the work ends. */
function working(slug, src) {
  const box = $(`[data-slug="${slug}"] .cutbox`);
  if (!box) return;
  box.querySelector('.cutwork')?.remove();
  box.classList.add('is-working');
  box.querySelector('h3').insertAdjacentHTML('afterend', `<div class="cutwork">${src ? `<img src="${esc(src)}" alt="">` : ''}<span class="cutwork__sweep"></span>${WHEEL}</div>`);
}
function status(msg) {
  const el = $('#adminbar');
  if (!el) return;
  const text = msg || busy || (dirty ? 'Unsaved changes' : 'All changes saved'), working = !!busy && !msg;
  const box = $('.adminbar__status', el);
  if (working) box.innerHTML = `${WHEEL}<span>${esc(text.replace(/(\u2026|\.\.\.)\s*$/, ''))}</span><span class="dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span>`;
  else box.textContent = text;
  el.classList.toggle('is-busy', working);
  if (!busy) document.querySelectorAll('.cutbox.is-working').forEach(c => { c.classList.remove('is-working'); c.querySelector('.cutwork')?.remove(); });
  $('[data-bar="save"]', el).disabled = !!busy || !dirty;
  $('[data-bar="discard"]', el).disabled = !!busy || !dirty;
  el.classList.toggle('is-dirty', dirty);
}
function alertBar(msg) { state.editing ? status(msg) : console.warn(msg); }
function touch() { dirty = true; status(); }

/** Destructive buttons need a second click within 4 seconds. Returns true on the confirming click. */
function confirmed(btn) {
  if (armed === btn) { armed = null; return true; }
  if (armed) disarm();
  armed = btn; btn.dataset.label = btn.innerHTML; btn.textContent = 'Sure?'; btn.classList.add('is-armed');
  setTimeout(() => { if (armed === btn) disarm(); }, 4000);
  return false;
}
function disarm() { if (armed) { armed.innerHTML = armed.dataset.label; armed.classList.remove('is-armed'); armed = null; } }

/* ---------- formatting ---------- */

const richOf = node => (node?.nodeType === 1 ? node : node?.parentElement)?.closest('[data-rich], [data-cfgrich]');
function syncRich(box) {
  const html = cleanHtml(box.innerHTML, 'inline' in box.dataset);
  if (box.dataset.cfgrich) draft.config[box.dataset.cfgrich] = html;
  else bikeOf(box)[box.dataset.rich] = html;
  touch();
}

/** A short note beside the formatting buttons of the box it concerns. */
function hint(wrap, msg) {
  const el = $('.rte__hint', wrap);
  el.textContent = msg;
  clearTimeout(el.timer);
  el.timer = setTimeout(() => { el.textContent = ''; }, 5000);
}

function format(cmd, wrap) {
  const sel = getSelection(), box = $('.ed--rich', wrap), urlBox = $('.fmt__url', wrap);
  hint(wrap, '');
  if (cmd === 'link-ok') {
    let url = $('input', urlBox).value.trim();
    if (url && !/^(https?:\/\/|mailto:)/i.test(url)) url = 'https://' + url;
    urlBox.hidden = true;
    if (!savedRange || !url) return;
    box.focus(); sel.removeAllRanges(); sel.addRange(savedRange);
    document.execCommand('createLink', false, url);
    savedRange = null;
    syncRich(box);
    return;
  }
  const inBox = sel.rangeCount && box.contains(sel.anchorNode);
  if (!inBox) { box.focus(); hint(wrap, 'Select some words in this box first.'); return; }
  const node = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
  if (cmd === 'unlink' && !node.closest('a') && !(sel.rangeCount && sel.getRangeAt(0).cloneContents().querySelector('a'))) { hint(wrap, 'Click on a link first, then Unlink.'); return; }
  if (cmd === 'link') {
    if (sel.isCollapsed) { hint(wrap, 'Select the words to turn into a link first.'); return; }
    savedRange = sel.getRangeAt(0).cloneRange();
    urlBox.hidden = false;
    const input = $('input', urlBox); input.value = ''; input.focus();
    return;
  }
  document.execCommand('styleWithCSS', false, false);
  if (cmd === 'mark') {
    const start = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
    const on = start.closest('mark, [style*="background"]');
    if (on && on !== box && box.contains(on)) { // already highlighted: take it off
      if (/^(MARK|SPAN)$/.test(on.tagName)) on.replaceWith(...on.childNodes); else on.style.backgroundColor = '';
    } else if (!sel.isCollapsed) { document.execCommand('styleWithCSS', false, true); document.execCommand('hiliteColor', false, '#fff1a3'); document.execCommand('styleWithCSS', false, false); }
  } else {
    if (cmd === 'unlink' && sel.isCollapsed && node.closest('a')) sel.selectAllChildren(node.closest('a'));
    document.execCommand(cmd, false, null);
  }
  syncRich(box);
}

// formatting buttons: keep the text selection while one is pressed
document.addEventListener('mousedown', e => { if (state.editing && e.target.closest('.rte__bar [data-fmt]') && !e.target.closest('input')) e.preventDefault(); });
document.addEventListener('click', e => { const f = state.editing && e.target.closest('.rte__bar [data-fmt]'); if (f) format(f.dataset.fmt, f.closest('.rte')); });

/* ---------- events ---------- */

const bikeOf = el => draft.bikes.find(b => b.slug === el.closest('[data-slug]')?.dataset.slug);
const slugify = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'bike';

document.addEventListener('input', e => {
  if (!state.editing) return;
  const t = e.target;
  if (t.dataset.cfg) { draft.config[t.dataset.cfg] = t.value; touch(); }
  else if ('colorName' in t.dataset) { // a name already used elsewhere brings its shade with it
    const known = knownColors().find(c => same(c.name, t.value.trim()));
    if (known && known.hex) t.parentElement.querySelector('input[type=color]').value = known.hex.length === 4 ? '#' + [...known.hex.slice(1)].map(x => x + x).join('') : known.hex.slice(0, 7);
  }
  else if ('eraseBrush' in t.dataset && erase) { erase.brush = +t.value; t.nextElementSibling.textContent = t.value; }
  else if (t.dataset.rich || t.dataset.cfgrich) syncRich(t);
  else if ('cutSize' in t.dataset) { // this bike's own size against the others; the preview follows the slider
    const b = bikeOf(t); b.cutout_size = t.value === '100' ? '' : t.value;
    t.nextElementSibling.textContent = `${t.value}%`;
    t.closest('.cutbox').querySelector('.cutbox__img img')?.style.setProperty('--s', cutSize(b));
    touch();
  }
  else if (t.dataset.cutAdj) { // live: the preview follows the slider, the header row follows on the next paint
    const b = bikeOf(t); b['cutout_' + t.dataset.cutAdj] = t.value === '100' ? '' : t.value;
    t.nextElementSibling.textContent = `${t.value}%`;
    const img = t.closest('.cutbox').querySelector('.cutbox__img img');
    if (img) img.style.cssText = cutStyle(b);
    touch();
  }
  else if (t.dataset.press) { const b = bikeOf(t), f = listOf(t), items = press(b[f]); items[+t.closest('[data-k]').dataset.k][t.dataset.press] = t.value.trim(); b[f] = pressText(items); touch(); }
  else if (('builtWord' in t.dataset || 'builtYear' in t.dataset) && bikeOf(t)) {
    const box = t.closest('.builtpick'), word = box.querySelector('[data-built-word]').checked ? 'Restored' : 'Built', yr = box.querySelector('[data-built-year]').value.trim();
    box.querySelector('[data-built-year]').placeholder = word === 'Restored' ? 'Year restored' : 'Year built';
    bikeOf(t).built = word === 'Restored' ? `Restored ${yr}`.trim() : yr; touch();
  }
  else if (t.dataset.f && bikeOf(t)) { bikeOf(t)[t.dataset.f] = t.value; touch(); }
});

document.addEventListener('change', e => {
  if (!state.editing) return;
  const t = e.target;
  if ('enginePick' in t.dataset) {
    // settle on the list's own spelling; a model that is not in the list yet joins it for every bike
    const v = t.value.trim(), known = engineTypes().find(o => same(o, v));
    if (v && !known) draft.config.engine_types = [...list(draft.config.engine_types), v].join(', ');
    bikeOf(t).engine = known || v; touch(); render();
  }
  if ('sort' in t.dataset && t.value) {
    // re-arranges the editor's list (and the sheet's row order once saved); the header row keeps its own order by build year
    const [by, dir] = t.value.split('-'), sign = dir === 'desc' ? -1 : 1;
    const val = b => (by === 'added' ? Date.parse(b.added || '') || 0 : builtYear(b) || parseInt(b.year, 10) || 0);
    draft.bikes = draft.bikes.map((b, i) => ({ b, i })).sort((x, y) => sign * (val(x.b) - val(y.b)) || x.i - y.i).map(x => x.b);
    touch(); render();
  }
  if (t.dataset.cfg === 'engine_types') render();
  if ('pressAdd' in t.dataset && t.value.trim()) addPress(t); // typed rather than pasted: looked up on leaving the field
  if (t.dataset.press === 'url' && t.value.trim()) lookUp(bikeOf(t), +t.closest('[data-k]').dataset.k, listOf(t));
  if (t.dataset.upload) upload(t);
  if ('cutNew' in t.dataset && t.files[0]) { const f = t.files[0], b = bikeOf(t); t.value = ''; cut(b, async () => f); }
  if ('headerNew' in t.dataset && t.files[0]) { const f = t.files[0]; t.value = ''; newHeader(f); }
});

document.addEventListener('keydown', e => {
  if (!state.editing) return;
  const t = e.target;
  if (e.key === 'Enter' && t.closest?.('[data-inline]')) e.preventDefault();
  if (e.key === 'Enter' && t.closest?.('.fmt__url')) { e.preventDefault(); format('link-ok', t.closest('.rte')); }
  if ((e.key === 'Enter' || e.key === ',') && 'tagAdd' in (t.dataset || {})) {
    e.preventDefault();
    const b = bikeOf(t), v = t.value.trim().replace(/,/g, '');
    if (v && !list(b.tags).some(x => same(x, v))) { b.tags = [...list(b.tags), v].join(', '); touch(); render(); $(`[data-slug="${b.slug}"] [data-tag-add]`)?.focus(); }
  }
  if (e.key === 'Enter' && 'pressAdd' in (t.dataset || {})) { e.preventDefault(); addPress(t); }
  if (e.key === 'Enter' && 'colorName' in (t.dataset || {})) { e.preventDefault(); t.parentElement.querySelector('[data-act="color-add"]').click(); }
});

// pasted text comes in plain, so Word or web styling never reaches the sheet
document.addEventListener('paste', e => {
  if (!state.editing) return;
  const t = e.target;
  // a link pasted into a press row is looked up straight away, once the paste has landed in the field
  if ('pressAdd' in (t.dataset || {})) { setTimeout(() => addPress(t)); return; }
  if ('bat' in (t.dataset || {})) { setTimeout(() => importListing(t)); return; } // a pasted listing link starts the import by itself
  if (t.dataset?.press === 'url') { const b = bikeOf(t), k = +t.closest('[data-k]').dataset.k, f = listOf(t); setTimeout(() => lookUp(b, k, f)); return; }
  if (!richOf(t)) return;
  e.preventDefault();
  document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain'));
});

document.addEventListener('submit', e => {
  if (state.editing && e.target.classList.contains('importbike')) { e.preventDefault(); importListing(e.target.url); return; }
  if (!state.editing || !e.target.classList.contains('addbike')) return;
  e.preventDefault();
  const name = e.target.name.value.trim();
  if (!name) return;
  let slug = slugify(name), n = 2;
  while (draft.bikes.some(b => b.slug === slug)) slug = `${slugify(name)}-${n++}`;
  draft.bikes.unshift({ slug, name, added: new Date().toISOString(), cutout: null, cutout_flip: '', cutout_brightness: '', cutout_contrast: '', cutout_saturation: '', cutout_size: '', year: '', brand: '', model: '', engine: '', built: '', weight: '', colors: '', press: '', notes: '', shows: '', tags: '', description: '', visible: true, images: [] });
  touch(); render();
  $(`[data-slug="${slug}"]`)?.scrollIntoView({ block: 'center' });
});

document.addEventListener('click', e => {
  if (!state.editing) return;
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act, b = bikeOf(btn), i = draft.bikes.indexOf(b);
  if ('confirm' in btn.dataset && !confirmed(btn)) return;
  const imgs = btn.closest('[data-slug]')?.dataset.slug === 'site' ? draft.site : b?.images;
  const id = btn.closest('.tile')?.dataset.id, k = imgs ? imgs.findIndex(im => im.id === id) : -1;

  if (act === 'up' || act === 'down') { const j = act === 'up' ? i - 1 : i + 1; [draft.bikes[i], draft.bikes[j]] = [draft.bikes[j], draft.bikes[i]]; }
  else if (act === 'hide') b.visible = b.visible === false;
  else if (act === 'del') draft.bikes.splice(i, 1); // its photo folder stays in Drive
  else if (act === 'tag-del') b.tags = list(b.tags).filter(t => !same(t, btn.dataset.v)).join(', ');
  else if (act === 'color-del') b.colors = list(b.colors).filter((c, n) => n !== +btn.dataset.v).join(', ');
  else if (act === 'color-pick') b.colors = [...list(b.colors), `${btn.dataset.v} ${btn.dataset.hex}`.trim()].join(', ');
  else if (act === 'color-add') {
    const wrap = btn.parentElement, hex = $('input[type=color]', wrap).value, name = $('[data-color-name]', wrap).value.trim().replace(/[,#]/g, '');
    if (!name) { status('Give the color a name, then Add.'); $('[data-color-name]', wrap).focus(); return; }
    if (colors(b.colors).some(c => same(c.name, name))) { status(`${name} is already on this bike.`); return; }
    const known = knownColors().find(c => same(c.name, name)); // a known color keeps its usual spelling
    b.colors = [...list(b.colors), `${known ? known.name : name} ${hex}`].join(', ');
  } else if (act === 'img-left' || act === 'img-right') {
    const j = act === 'img-left' ? k - 1 : k + 1;
    [imgs[k], imgs[j]] = [imgs[j], imgs[k]];
    b.reordered = true;
  } else if (act === 'img-del') { removePhoto(imgs, k); return; }
  else if (act === 'img-share') { useForShare(imgs[k]); return; }
  else if (act === 'color-suggest') { suggestColors(b); return; }
  else if (act === 'img-cut') { const im = imgs[k]; cut(b, async () => { const d = await api('imageData', { id: im.id }); return new Blob([Uint8Array.from(atob(d.data), c => c.charCodeAt(0))], { type: d.mime }); }); return; }
  else if (act === 'cut-flip') b.cutout_flip = /^(yes|true|1)$/i.test(b.cutout_flip || '') ? '' : 'yes';
  else if (act === 'cut-del') { removeCutout(b); return; }
  else if (act === 'cut-erase') { startErase(b); return; }
  else if (act === 'erase-undo') { eraseUndo(); return; }
  else if (act === 'erase-save') { eraseSave(b); return; }
  else if (act === 'erase-cancel') { erase = null; render(); return; }
  else if (act === 'press-more') { const f = listOf(btn); b.adding = { ...(b.adding || {}), [f]: true }; render(); $(`[data-slug="${b.slug}"] [data-list="${f}"] [data-press-add]`)?.focus(); return; }
  else if (act === 'press-refresh') { lookUp(b, +btn.closest('[data-k]').dataset.k, listOf(btn)); return; }
  else if (act === 'press-del') { const f = listOf(btn); b[f] = pressText(press(b[f]).filter((x, n) => n !== +btn.closest('[data-k]').dataset.k)); }
  else return;
  touch(); render();
});

function onBar(e) {
  const btn = e.target.closest('[data-bar]');
  if (!btn) return;
  if (btn.dataset.bar === 'settings') { const d = $('#footer details.settings'); if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); } return; }
  if (btn.dataset.bar === 'save') save();
  if (btn.dataset.bar === 'discard' && confirmed(btn)) { draft = clone(state.site); dirty = false; render(); }
  if (btn.dataset.bar === 'exit') {
    if (dirty && !confirmed(btn)) { status('Unsaved changes will be lost. Click Exit again to leave.'); return; }
    close();
  }
}

/* ---------- press links ---------- */

// a link dragged from the address bar or another page lands in the add box and is looked up at once
document.addEventListener('drop', e => {
  const box = state.editing && e.target.closest?.('[data-press-add]');
  if (!box) return;
  const url = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain') || '').split('\n')[0].trim();
  if (!url) return;
  e.preventDefault();
  box.value = url;
  addPress(box);
});

function addPress(box) {
  let url = box.value.trim();
  if (!url) return;
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  const b = bikeOf(box);
  if (!b) return;
  const f = instaDate(url) ? 'notes' : listOf(box); // an Instagram post is a build note, wherever it was pasted
  const items = press(b[f]), g = pressGuess(url);
  if (items.some(i => i.url === url)) return; // paste and Enter can both fire: add once
  box.value = '';
  b.adding = { ...(b.adding || {}), [listOf(box)]: false };
  items.push({ title: f === 'notes' ? '' : g.host, url, date: g.date, icon: '' });
  if (f === 'notes') items.sort((x, y) => (x.date || '9').localeCompare(y.date || '9')); // a build log reads oldest first
  b[f] = pressText(items);
  touch(); render();
  lookUp(b, items.findIndex(i => i.url === url), f);
}

/** Asks the backend to read the article's title, date and favicon; keeps what the address gave if it cannot. */
async function lookUp(b, k, f = 'press') {
  const url = press(b[f])[k]?.url;
  if (!url || busy) return;
  busy = 'Looking up the link\u2026'; status();
  let note = 'Link details filled in. Edit the label or date if they are off.';
  try {
    const d = await api('preview', f === 'notes' ? { url, slug: b.slug } : { url });
    const items = press(b[f]), it = items[k];
    if (it && it.url === url) {
      if (d.title) it.title = d.title;
      const fromLink = instaDate(url);
      if (fromLink) it.date = fromLink; // exact, from the post code
      else if (d.date) it.date = d.date;
      if (d.icon) it.icon = d.icon;
      b[f] = pressText(items);
      if (fromLink) note = `Instagram post: date taken from the link${d.title ? ', caption filled in' : ''}${d.image ? ', picture saved to Drive' : ''}.${d.title ? '' : ' Instagram would not share the caption, so type a label.'}${d.image ? '' : ' No picture came through; the refresh button tries again.'}`;
      else if (!d.fetched) note = 'That site would not let the page be read, so the label and date come from the address. Edit them as needed.';
      else if (!d.date && !it.date) note = 'Found the title but no publish date. Add the date by hand if you know it.';
    }
  } catch (err) { note = `Could not look the link up (${err.message}). The label and date can be typed in.`; }
  busy = ''; touch(); render(); status(note);
}

/** Link preview: crops the chosen About photo to the 1200 x 628 shape preview cards use (centred) and sends it to Drive. */
async function useForShare(im) {
  if (!im || !im.id || busy) return;
  busy = 'Making the link preview…'; status();
  try {
    const d = await api('imageData', { id: im.id });
    const url = `data:${d.mime};base64,${d.data}`, img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
    const W = 1200, H = 628, c = document.createElement('canvas'); c.width = W; c.height = H;
    const k = Math.max(W / img.naturalWidth, H / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
    const data = c.toDataURL('image/jpeg', 0.88).split(',')[1];
    await api('setShare', { from: im.id, data });
    draft.config.share_from = im.id; state.site.config.share_from = im.id;
    busy = ''; render();
    status('Link preview set. Apps that already showed the old one may keep it for a day or so.');
  } catch (err) { busy = ''; status(`Couldn't set the link preview: ${err.message}`); }
}

/* ---------- Bring a Trailer import ---------- */

/** Starts a bike from one of the seller's own listings: name parts, write-up, a press entry and the first 12 photos. */
async function importListing(box) {
  const url = box.value.trim();
  if (!url || busy) return;
  busy = 'Reading the listing\u2026'; status();
  try {
    const d = await api('importListing', { url, max: 12 });
    if (draft.bikes.some(b => press(b.press).some(i => i.url === d.url))) throw new Error('That listing is already on a bike here.');
    let base = slugify([d.year, d.brand, d.model].filter(Boolean).join(' ') || d.name), slug = base, n = 2;
    while (draft.bikes.some(b => b.slug === slug)) slug = `${base}-${n++}`;
    // pick the engine model from the list when the listing's model matches one, ignoring spaces: "R1150GS" = "R1150 GS"
    const flat = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
    const engine = list(draft.config.engine_types).find(t => flat(t) === flat(d.model)) || '';
    const bike = { slug, name: d.name, added: new Date().toISOString(), cutout: null, cutout_flip: '', cutout_brightness: '', cutout_contrast: '', cutout_saturation: '', cutout_size: '', cutout_brightness: '', cutout_contrast: '', cutout_saturation: '', cutout_size: '', year: d.year, brand: d.brand, model: d.model, engine, built: '', weight: '', colors: '',
      press: pressText([d.press]), notes: '', shows: '', tags: '', description: d.description, visible: true, images: [] };
    draft.bikes.unshift(bike);
    box.value = '';
    touch(); render();
    let failed = 0;
    for (let i = 0; i < d.images.length; i += 4) {
      busy = `Copying photos ${i + 1}\u2013${Math.min(i + 4, d.images.length)} of ${d.images.length} to Drive\u2026`; status();
      const r = await api('importPhotos', { slug, urls: d.images.slice(i, i + 4) });
      bike.images.push(...r.images);
      failed += r.failed || 0;
      render();
    }
    busy = ''; render();
    $(`[data-slug="${slug}"]`)?.scrollIntoView({ block: 'start' });
    status(`Imported with ${bike.images.length} photo${bike.images.length === 1 ? '' : 's'}${failed ? ` (${failed} could not be copied)` : ''}. Check the details, then Save and close.`);
  } catch (err) { busy = ''; render(); status(`Import stopped: ${err.message}`); }
}

/* ---------- eraser: paint parts out of a cutout, then save it as the new cutout ---------- */

let erase = null; // { slug, canvas, history: [canvas snapshots], brush }

async function startErase(b) {
  if (busy || !cutSrc(b)) return;
  try {
    const { toEditable } = await import(`./cutout.js?v=${BUILD}`);
    const canvas = await toEditable(cutSrc(b));
    canvas.className = 'eraser__canvas';
    const ctx = canvas.getContext('2d');
    let last = null, ringAt = null, ringFrame = 0;
    /* The canvas is shown scaled to fit its box, so map the pointer onto the picture actually drawn
       (centred, letterboxed), not onto the whole element. */
    const fit = () => {
      const r = canvas.getBoundingClientRect(), k = Math.min(r.width / canvas.width, r.height / canvas.height);
      return { r, k, ox: (r.width - canvas.width * k) / 2, oy: (r.height - canvas.height * k) / 2 };
    };
    const at = (e, f = fit()) => ({ x: (e.clientX - f.r.left - f.ox) / f.k, y: (e.clientY - f.r.top - f.oy) / f.k });
    const stroke = pts => {
      ctx.save(); ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = Math.max(2, canvas.width * erase.brush / 100); ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath();
      if (pts.length === 1) { ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fill(); } // a single tap still takes out a dot
      else { ctx.moveTo(pts[0].x, pts[0].y); for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y); ctx.stroke(); }
      ctx.restore();
    };
    /* Snapshot for Undo by copying the canvas (stays on the graphics card; reading pixels back stalled each stroke). */
    const snap = () => { const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; c.getContext('2d').drawImage(canvas, 0, 0); return c; };
    const moveRing = () => {
      ringFrame = 0;
      const ring = canvas.parentElement?.querySelector('.eraser__ring');
      if (!ring || !erase || !ringAt) return;
      const f = fit(), size = canvas.width * erase.brush / 100 * f.k, box = canvas.parentElement.getBoundingClientRect();
      Object.assign(ring.style, { width: `${size}px`, height: `${size}px`, transform: `translate3d(${ringAt.x - box.left - size / 2}px, ${ringAt.y - box.top - size / 2}px, 0)`, display: 'block' });
    };
    canvas.addEventListener('pointerdown', e => {
      if (!erase) return;
      erase.history.push(snap());
      if (erase.history.length > 25) erase.history.shift();
      canvas.setPointerCapture(e.pointerId);
      last = at(e); stroke([last]);
      e.preventDefault();
    });
    canvas.addEventListener('pointermove', e => {
      ringAt = { x: e.clientX, y: e.clientY };
      if (!ringFrame) ringFrame = requestAnimationFrame(moveRing);
      if (!last) return;
      const f = fit(), evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      const pts = [last, ...(evs.length ? evs : [e]).map(ev => at(ev, f))];
      stroke(pts); last = pts[pts.length - 1];
    });
    canvas.addEventListener('pointerleave', () => { ringAt = null; const ring = canvas.parentElement?.querySelector('.eraser__ring'); if (ring) ring.style.display = 'none'; });
    const end = () => { if (!last) return; last = null; const u = $('[data-act="erase-undo"]'); if (u) u.disabled = !erase?.history.length; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    erase = { slug: b.slug, canvas, history: [], brush: erase?.brush || 3 };
    render();
    status('Paint over what should go, such as the side stand. Undo steps back; Save cutout keeps it.');
  } catch (err) { status(`Eraser not opened: ${err.message}`); }
}

function eraserHtml() {
  return `<div class="eraser"><div class="eraser__view" data-erase-view><span class="eraser__ring"></span></div>
    <label class="cutbox__bright">Brush <input type="range" min="1" max="10" step="0.5" value="${erase.brush}" data-erase-brush aria-label="Eraser size"><output>${erase.brush}</output></label>
    <p class="cutbox__note">Paint over anything to take out, such as the side stand. The bike shows unflipped here.</p>
    <div class="rowbtns"><button type="button" data-act="erase-undo"${erase.history.length ? '' : ' disabled'}>Undo</button><button type="button" class="is-main" data-act="erase-save">Save cutout</button><button type="button" data-act="erase-cancel">Cancel</button></div></div>`;
}

/** The working canvas survives each repaint of the editor: it is moved into the fresh placeholder. */
function mountEraser() {
  const spot = erase && $(`[data-slug="${erase.slug}"] [data-erase-view]`);
  if (spot) spot.prepend(erase.canvas);
}

function eraseUndo() {
  if (!erase || !erase.history.length) return;
  const ctx = erase.canvas.getContext('2d');
  ctx.clearRect(0, 0, erase.canvas.width, erase.canvas.height);
  ctx.drawImage(erase.history.pop(), 0, 0);
  const u = $('[data-act="erase-undo"]'); if (u) u.disabled = !erase.history.length;
}

async function eraseSave(b) {
  if (!erase || busy) return;
  if (!erase.history.length) { erase = null; render(); return; } // nothing painted
  busy = 'Saving the cutout to Drive…'; status();
  working(b.slug, erase.canvas.toDataURL('image/png'));
  try {
    const { finish } = await import(`./cutout.js?v=${BUILD}`);
    const pic = finish(erase.canvas);
    const { image } = await api('upload', { slug: b.slug, kind: 'cutout', ...pic });
    cutData[image.id] = `data:${pic.mime};base64,${pic.data}`;
    b.cutout = image;
    const saved = state.site.bikes.find(x => x.slug === b.slug);
    if (saved) saved.cutout = image;
    erase = null; busy = ''; render(); status('Cutout saved.'); b.suggest = null; suggestColors(b);
  } catch (err) { busy = ''; status(`Cutout not saved: ${err.message}`); }
}

/* ---------- saving and photos ---------- */

function toast(msg) {
  const el = document.createElement('div');
  el.id = 'toast'; el.setAttribute('role', 'status'); el.textContent = msg;
  $('#toast')?.remove();
  document.body.append(el);
  setTimeout(() => el.remove(), 4000);
}


async function save() {
  if (busy) return;
  busy = 'Saving…'; status();
  const imageOrder = {};
  draft.bikes.forEach(b => { if (b.reordered) imageOrder[b.slug] = b.images.filter(im => im.id).map(im => im.id); });
  const bikes = draft.bikes.map(({ images, cutout, reordered, adding, suggest, ...b }) => b);
  try {
    const { site } = await api('save', { config: draft.config, bikes, imageOrder });
    state.site = site; draft = clone(site); dirty = false; busy = '';
    close(); // saved: back to the site as visitors see it
    toast('Saved. The site is updated.');
  } catch (err) { busy = ''; status(`Not saved: ${err.message}`); }
}

/** Shrinks big camera files in the browser (longest side 2400 px unless told otherwise) before they go to Drive. */
async function shrink(file, max = 2400) {
  const asData = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 1.5e6 && /^image\/(jpeg|png|webp)$/.test(file.type)) return { mime: file.type, data: await asData(file) };
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.88));
    return { mime: 'image/jpeg', data: await asData(blob) };
  } catch { return { mime: file.type, data: await asData(file) }; } // a format the browser cannot draw: send as is
}

async function upload(input) {
  const slug = input.dataset.upload, files = [...input.files];
  input.value = '';
  if (busy || !files.length) return;
  const target = () => (slug === 'site' ? (draft.site = draft.site || []) : draft.bikes.find(b => b.slug === slug)?.images);
  let done = 0, failed = '';
  for (const file of files) {
    busy = `Uploading photo ${done + 1} of ${files.length}…`; status();
    try {
      const { image } = await api('upload', { slug, prefix: 'about', ...(await shrink(file)) });
      target()?.push(image);
      // photos are saved to Drive at once, so the last-saved copy gets them too
      const saved = slug === 'site' ? (state.site.site = state.site.site || []) : state.site.bikes.find(b => b.slug === slug)?.images;
      saved?.push(image);
      done++;
    } catch (err) { failed = `${file.name}: ${err.message}`; break; }
  }
  busy = '';
  render();
  status(failed ? `Stopped after ${done} of ${files.length}. ${failed}` : `${done} photo${done === 1 ? '' : 's'} added to Drive.${slug !== 'site' && !state.site.bikes.some(b => b.slug === slug) ? ' Save to keep the new bike.' : ''}`);
}

/** Makes the background-free copy of a photo and stores it as the bike's cutout in Drive. */
async function cut(b, getBlob) {
  if (busy || !b) return;
  busy = 'Fetching the photo\u2026'; status();
  try {
    const blob = await getBlob();
    working(b.slug, URL.createObjectURL(blob));
    busy = 'Cutting away the background\u2026 the first time takes a minute or two'; status();
    const { cutOut } = await import(`./cutout.js?v=${BUILD}`);
    const num = (v, dflt) => (String(v ?? '').trim() !== '' && isFinite(v) ? +v : dflt); // settings as they stand in the editor, saved or not
    const pic = await cutOut(blob, p => { busy = `Downloading the cutout tool\u2026 ${Math.round(p * 100)}%`; status(); }, { cleanup: num(draft.config.cutout_cleanup, 8), edge: num(draft.config.cutout_edge, 40) });
    busy = 'Saving the cutout to Drive\u2026'; status();
    const { image } = await api('upload', { slug: b.slug, kind: 'cutout', ...pic });
    cutData[image.id] = `data:${pic.mime};base64,${pic.data}`; // show it straight from what was just made
    b.cutout = image;
    const saved = state.site.bikes.find(x => x.slug === b.slug);
    if (saved) saved.cutout = image;
    busy = ''; render(); status('Cutout saved. Flip it if it points backwards.');
    suggestColors(b); // offer its main colours under Colors
  } catch (err) { busy = ''; status(`No cutout made: ${err.message}`); }
}

async function removeCutout(b) {
  if (busy || !b.cutout) return;
  busy = 'Removing the cutout\u2026'; status();
  try {
    await api('deleteImage', { id: b.cutout.id });
    b.cutout = null;
    const saved = state.site.bikes.find(x => x.slug === b.slug);
    if (saved) saved.cutout = null;
    busy = ''; render(); status('Cutout moved to the Drive trash.');
  } catch (err) { busy = ''; status(`Not removed: ${err.message}`); }
}

async function newHeader(file) {
  if (busy) return;
  busy = 'Uploading the header photo\u2026'; status();
  try {
    const { image } = await api('upload', { slug: 'site', kind: 'header', ...(await shrink(file, 2800)) });
    [draft, state.site].forEach(s => { s.site = (s.site || []).filter(i => !/^header\./i.test(i.name)); s.site.push(image); });
    busy = ''; render(); status('Header photo replaced.');
  } catch (err) { busy = ''; status(`Header not replaced: ${err.message}`); }
}

async function removePhoto(imgs, k) {
  if (busy || k < 0) return;
  const im = imgs[k];
  busy = 'Removing photo…'; status();
  try {
    await api('deleteImage', { id: im.id });
    imgs.splice(k, 1);
    [state.site.site || [], ...state.site.bikes.map(b => b.images || [])].forEach(l => { const n = l.findIndex(x => x.id === im.id); if (n > -1) l.splice(n, 1); });
    busy = ''; render(); status('Photo moved to the Drive trash.');
  } catch (err) { busy = ''; status(`Not removed: ${err.message}`); }
}
