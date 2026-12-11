/**
 * Blunk's Garage API (Google Apps Script web app).
 *
 * GET  = read-only: the Config and Bikes tabs plus the image files found in Drive.
 *        No sign-in for visitors.
 * POST = the editor (triple-click the map on the site), including press link look-ups
 *        and imports from the seller's own Bring a Trailer listings. Every POST must carry the
 *        passcode stored in Project Settings > Script properties > ADMIN_PASSCODE.
 *
 * Master copy lives in the repo at backend/Code.gs. Paste it into the Apps
 * Script editor, run authorize() once, then Deploy > Manage deployments > edit >
 * New version (Execute as: Me, Who has access: Anyone).
 */

var SHEET_ID = '1371wSScajnVecEvNOq5V3LQquVI9coOsvqYGucQ3_yM';
var IMAGES_FOLDER_ID = '1WQ95qV__LaY7syWmsUKQrKrKUssiMb2r';
var CACHE_KEY = 'site-v1';
var CACHE_SECONDS = 300; // photos added to Drive by hand show up within 5 minutes; sheet edits and editor saves show at once
var BIKE_COLUMNS = ['order', 'slug', 'name', 'year', 'brand', 'model', 'engine', 'built', 'weight', 'colors', 'press', 'notes', 'shows', 'tags', 'description', 'cutout_flip', 'cutout_brightness', 'cutout_contrast', 'cutout_saturation', 'cutout_size', 'added', 'visible'];
var CUTOUT = /^_cutout\.(png|webp)$/i; // the background-free photo used for the ride across the header
var MAX_FAILS = 8; // wrong passcodes allowed per 10 minutes

function doGet(e) {
  if (e && e.parameter && e.parameter.cutouts) return ContentService.createTextOutput(JSON.stringify({ cutouts: cutouts_() })).setMimeType(ContentService.MimeType.JSON);
  var fresh = e && e.parameter && e.parameter.fresh;
  var cache = CacheService.getScriptCache();
  var json = fresh ? null : cache.get(CACHE_KEY);
  if (!json) {
    json = JSON.stringify(buildSite_());
    try { cache.put(CACHE_KEY, json, CACHE_SECONDS); } catch (err) { /* over 100 KB: skip caching */ }
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

function buildSite_(includeHidden) {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var config = {};
  rows_(ss, 'Config').forEach(function (r) { if (r.key) config[r.key] = r.value; });

  var folders = imageFolders_();
  var bikes = rows_(ss, 'Bikes')
    .filter(function (b) { return b.slug && (includeHidden || (b.name && String(b.visible).toUpperCase() !== 'FALSE')); })
    .sort(function (a, b) { return (parseFloat(a.order) || 0) - (parseFloat(b.order) || 0); })
    .map(function (b) {
      if (!b.engine && b.family) b.engine = b.family; // column was called "family" before the editor
      delete b.family;
      if (includeHidden) b.visible = String(b.visible).toUpperCase() !== 'FALSE'; else delete b.visible;
      b.images = folders[b.slug] ? listImages_(folders[b.slug]) : [];
      b.cutout = folders[b.slug] ? cutout_(folders[b.slug]) : null;
      return b;
    });

  return {
    updated: new Date().toISOString(),
    config: config,
    bikes: bikes,
    site: folders.site ? listImages_(folders.site) : []
  };
}

/** A tab as an array of objects keyed by the header row. */
function rows_(ss, name) {
  var sh = ss.getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  var v = sh.getDataRange().getDisplayValues();
  var head = v.shift().map(function (h) { return String(h).trim().toLowerCase(); });
  return v.map(function (r) {
    var o = {};
    head.forEach(function (h, i) { if (h) o[h] = String(r[i]).trim(); });
    return o;
  });
}

/**
 * { slug: Folder } for every subfolder of the images folder.
 * A bike's folder is named for people ("Beast 1988 BMW R100") and carries the bike's slug in its Drive
 * description, which is what ties it to its row. Folders without a description are matched by name, as before.
 */
function imageFolders_() {
  var out = {};
  var it = DriveApp.getFolderById(IMAGES_FOLDER_ID).getFolders();
  while (it.hasNext()) {
    var f = it.next(), tag = String(f.getDescription() || '').trim().toLowerCase();
    out[/^[a-z0-9-]+$/.test(tag) ? tag : f.getName().trim().toLowerCase()] = f;
  }
  return out;
}

/** The folder for a slug, made if it does not exist yet. */
function folderFor_(folders, slug) {
  if (!folders[slug]) { folders[slug] = DriveApp.getFolderById(IMAGES_FOLDER_ID).createFolder(slug); folders[slug].setDescription(slug); }
  return folders[slug];
}

/** "Beast 1988 BMW R100": nickname, year, make, engine model (the model stands in when no engine model is set). */
function folderName_(b) {
  var parts = [b.name, b.year, b.brand, b.engine || b.model].map(function (v) { return String(v || '').trim(); }).filter(function (v) { return v; });
  return parts.join(' ').replace(/\s+/g, ' ').slice(0, 120) || b.slug;
}

/** Gives every bike's folder its readable name and tags it with the slug. The site folder is left alone. */
function nameFolders_(bikes, folders) {
  var renamed = 0;
  bikes.forEach(function (b) {
    var f = folders[b.slug];
    if (!f || b.slug === 'site') return;
    if (String(f.getDescription() || '').trim().toLowerCase() !== b.slug) f.setDescription(b.slug);
    var name = folderName_(b);
    if (f.getName() !== name) { f.setName(name); renamed++; }
  });
  return renamed;
}

/** {id, name, v} of a folder's cutout file, or null. v changes when the cutout is replaced. */
function cutout_(folder) {
  var it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (CUTOUT.test(f.getName())) return { id: f.getId(), name: f.getName(), v: f.getLastUpdated().getTime() };
  }
  return null;
}

/**
 * Every cutout as a data: address, keyed by file id. Drive's own image links flatten a transparent
 * background to black, so the site gets the cutouts' actual bytes from here instead.
 */
function cutouts_() {
  var out = {}, cache = CacheService.getScriptCache(), folders = imageFolders_();
  Object.keys(folders).forEach(function (slug) {
    var c = cutout_(folders[slug]);
    if (!c) return;
    var key = 'cut-' + c.id + '-' + c.v, data = cache.get(key);
    if (!data) {
      var blob = DriveApp.getFileById(c.id).getBlob();
      data = 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
      if (data.length < 95000) { try { cache.put(key, data, 21600); } catch (err) { /* too big to cache: read from Drive each time */ } }
    }
    out[c.id] = data;
  });
  return out;
}

/** Image files in a folder, ordered by file name. Names starting with "_" are skipped. */
function listImages_(folder) {
  var out = [];
  var it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    var name = f.getName();
    if (name.charAt(0) === '_' || String(f.getMimeType()).indexOf('image/') !== 0) continue;
    out.push({ id: f.getId(), name: name });
  }
  out.sort(function (a, b) { return a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' }); });
  return out;
}

/* ---------- editor (POST) ---------- */

function doPost(e) {
  var out;
  try {
    var req = JSON.parse(e.postData.contents);
    checkPasscode_(req.passcode);
    var lock = LockService.getScriptLock();
    lock.waitLock(25000);
    try {
      if (req.action === 'login') out = { ok: true, site: buildSite_(true) };
      else if (req.action === 'save') out = save_(req);
      else if (req.action === 'upload') out = upload_(req);
      else if (req.action === 'deleteImage') out = deleteImage_(req);
      else if (req.action === 'preview') out = preview_(req);
      else if (req.action === 'imageData') out = imageData_(req);
      else if (req.action === 'setShare') out = setShare_(req);
      else if (req.action === 'importListing') out = importListing_(req);
      else if (req.action === 'importPhotos') out = importPhotos_(req);
      else throw new Error('Unknown action');
    } finally { lock.releaseLock(); }
  } catch (err) {
    out = { ok: false, error: String(err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function checkPasscode_(given) {
  var real = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSCODE');
  if (!real) throw new Error('Editing is off: add ADMIN_PASSCODE under Project Settings > Script properties.');
  var cache = CacheService.getScriptCache();
  var fails = parseInt(cache.get('fails') || '0', 10);
  if (fails >= MAX_FAILS) throw new Error('Too many wrong passcodes. Try again in 10 minutes.');
  if (String(given || '') !== real) {
    cache.put('fails', String(fails + 1), 600);
    throw new Error('Wrong passcode.');
  }
}

/** Sheets would run a cell starting with = + - @ as a formula; keep it as text. */
function cell_(v) {
  v = v === null || v === undefined ? '' : String(v);
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

function save_(req) {
  var ss = SpreadsheetApp.openById(SHEET_ID);

  // Config: update the value of each key sent, append keys the sheet does not have yet
  var cfg = req.config || {};
  var csh = ss.getSheetByName('Config');
  var keys = csh.getRange(1, 1, Math.max(csh.getLastRow(), 1), 1).getDisplayValues().map(function (r) { return r[0].trim(); });
  Object.keys(cfg).forEach(function (k) {
    if (!/^[a-z0-9_]+$/.test(k)) return;
    var i = keys.indexOf(k);
    if (i < 0) { csh.appendRow([k, cell_(cfg[k]), '']); keys.push(k); }
    else csh.getRange(i + 1, 2).setValue(cell_(cfg[k]));
  });

  // Bikes: rewrite every row from what the editor sent, keeping any extra columns by slug
  if (Array.isArray(req.bikes)) {
    var sh = ss.getSheetByName('Bikes');
    var lastCol = Math.max(sh.getLastColumn(), 1);
    var head = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0].map(function (h) { return h.trim().toLowerCase(); });
    var fam = head.indexOf('family');
    if (fam > -1 && head.indexOf('engine') < 0) head[fam] = 'engine';
    BIKE_COLUMNS.forEach(function (c) { if (head.indexOf(c) < 0) head.push(c); });
    var old = {};
    rows_(ss, 'Bikes').forEach(function (r) { old[r.slug] = r; });
    var seen = {};
    var rows = req.bikes.filter(function (b) {
      b.slug = String(b.slug || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
      if (!b.slug || seen[b.slug]) return false;
      return (seen[b.slug] = true);
    }).map(function (b, i) {
      return head.map(function (h) {
        if (h === 'order') return i + 1;
        if (h === 'visible') return b.visible === false ? 'FALSE' : 'TRUE';
        if (h === 'added') return "'" + String(b.added || (old[b.slug] || {}).added || new Date().toISOString()).replace(/^'+/, ''); // text, so Sheets leaves the timestamp alone
        if (BIKE_COLUMNS.indexOf(h) > -1) return cell_(b[h]);
        return cell_((old[b.slug] || {})[h]);
      });
    });
    sh.getRange(1, 1, 1, head.length).setValues([head]);
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(lastCol, head.length)).clearContent();
    if (rows.length) sh.getRange(2, 1, rows.length, head.length).setValues(rows);
  }

  var folders = imageFolders_();
  if (Array.isArray(req.bikes)) nameFolders_(req.bikes, folders); // folder names follow the nickname, year, make and engine model

  // Photo order is the file name order, so reordering renames: slug-01, slug-02, ...
  var order = req.imageOrder || {};
  Object.keys(order).forEach(function (slug) {
    var folder = folders[slug];
    if (!folder) return;
    var byId = {};
    var it = folder.getFiles();
    while (it.hasNext()) { var f = it.next(); byId[f.getId()] = f; }
    order[slug].forEach(function (id, i) {
      var f = byId[id];
      if (!f) return;
      var ext = (f.getName().match(/\.[a-z0-9]+$/i) || ['.jpg'])[0].toLowerCase();
      var name = slug + '-' + ('0' + (i + 1)).slice(-2) + ext;
      if (f.getName() !== name) f.setName(name);
    });
  });

  SpreadsheetApp.flush();
  clearCache();
  return { ok: true, site: buildSite_(true) };
}

function upload_(req) {
  var slug = String(req.slug || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (!slug) throw new Error('Missing folder');
  if (!/^image\/(jpeg|png|webp|gif)$/.test(req.mime)) throw new Error('Only JPEG, PNG, WebP or GIF images can be uploaded.');
  var bytes = Utilities.base64Decode(req.data);
  if (bytes.length > 12 * 1024 * 1024) throw new Error('Image is over 12 MB.');
  var folders = imageFolders_();
  var folder = folderFor_(folders, slug);
  var max = 0;
  var it = folder.getFiles();
  while (it.hasNext()) { var m = it.next().getName().match(/-(\d+)\.[a-z0-9]+$/i); if (m) max = Math.max(max, parseInt(m[1], 10)); }
  var ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' }[req.mime];
  var prefix = slug === 'site' ? String(req.prefix || 'about').toLowerCase().replace(/[^a-z0-9]/g, '') : slug;
  var name = prefix + '-' + ('0' + (max + 1)).slice(-2) + ext;
  if (req.kind === 'cutout' || req.kind === 'header') {
    // one of each: the new file replaces the old one, which goes to the Drive trash
    if (req.kind === 'cutout' && !/^image\/(png|webp)$/.test(req.mime)) throw new Error('A cutout must be a PNG or WebP.');
    if (req.kind === 'header' && slug !== 'site') throw new Error('The header photo belongs in the site folder.');
    name = (req.kind === 'cutout' ? '_cutout' : 'header') + ext;
    var olds = folder.getFiles();
    while (olds.hasNext()) { var o = olds.next(); if (req.kind === 'cutout' ? CUTOUT.test(o.getName()) : /^header\./i.test(o.getName())) o.setTrashed(true); }
  }
  var file = folder.createFile(Utilities.newBlob(bytes, req.mime, name));
  clearCache();
  return { ok: true, image: { id: file.getId(), name: name, v: Date.now() } };
}

/**
 * Looks up a press link for the editor: article title, publish date, site name and favicon.
 * Whatever cannot be read from the page comes back empty and the editor fills in what it can from the URL.
 */
/** Instagram post: the caption from the post's public embed page (best effort; Instagram often refuses),
    and the date from the post code itself. The caption becomes the label. */
function instagram_(code, out, postHtml, slug) {
  out.icon = 'https://www.google.com/s2/favicons?sz=64&domain=instagram.com';
  var caption = '', pic = '', ua = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15' };
  try {
    var res = UrlFetchApp.fetch('https://www.instagram.com/p/' + code + '/embed/captioned/', { muteHttpExceptions: true, followRedirects: true, headers: ua });
    if (res.getResponseCode() === 200) {
      var html = res.getContentText();
      var m = html.match(/<div class="Caption">([\s\S]*?)<div class="CaptionComments/i);
      if (m) caption = decode_(m[1].replace(/<a[^>]*class="CaptionUsername"[^>]*>[\s\S]*?<\/a>/i, '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' '));
      var im = html.match(/<img[^>]+class="[^"]*EmbeddedMediaImage[^"]*"[^>]*>/i);
      if (im) { var src = im[0].match(/\ssrc="([^"]+)"/i); if (src) pic = decode_(src[1]); }
    }
  } catch (err) { /* no caption */ }
  if (!pic && postHtml) { var og = postHtml.match(/<meta[^>]+property=["']og:image["'][^>]*content=["']([^"']+)["']/i) || postHtml.match(/<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:image["']/i); if (og) pic = decode_(og[1]); }
  if (!caption && out.title) { // og:title reads 'Name on Instagram: "caption"'
    var t = out.title.match(/on Instagram:\s*["“]?([\s\S]+?)["”]?\s*$/i);
    if (t) caption = t[1];
  }
  caption = caption.replace(/\s+/g, ' ').trim();
  if (caption) { out.title = caption.length > 120 ? caption.slice(0, 117).replace(/\s+\S*$/, '') + '…' : caption; out.fetched = true; }
  else if (/^(Instagram|Login)/i.test(out.title)) out.title = '';
  // Instagram's picture links expire within days, so a copy is kept in the bike's folder as "_note-<code>.jpg"
  // (the leading _ keeps it out of the bike's gallery). The note's icon field then points at the copy.
  if (pic && slug && /^https:\/\/[^\/]*(cdninstagram\.com|fbcdn\.net)\//i.test(pic)) {
    try {
      var r = UrlFetchApp.fetch(pic, { muteHttpExceptions: true, followRedirects: true, headers: ua });
      var type = String(r.getHeaders()['Content-Type'] || r.getHeaders()['content-type'] || '');
      if (r.getResponseCode() === 200 && /^image\//i.test(type)) {
        var folder = folderFor_(imageFolders_(), slug), name = '_note-' + code + '.jpg';
        var olds = folder.getFilesByName(name);
        while (olds.hasNext()) olds.next().setTrashed(true);
        var file = folder.createFile(r.getBlob().setName(name));
        out.icon = 'https://lh3.googleusercontent.com/d/' + file.getId() + '=w240';
        out.image = true;
      }
    } catch (err) { /* keep the Instagram icon */ }
  }
}

function preview_(req) {
  var url = String(req.url || '').trim();
  if (!/^https?:\/\/[^\s]+$/i.test(url)) throw new Error('That does not look like a web link.');
  var host = url.replace(/^https?:\/\//i, '').split(/[\/?#]/)[0];
  var origin = url.match(/^https?:\/\/[^\/?#]+/i)[0];
  var out = { ok: true, url: url, title: '', date: '', site: '', icon: 'https://www.google.com/s2/favicons?sz=64&domain=' + encodeURIComponent(host), fetched: false };
  var html = '';
  try {
    var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BlunksGarageLinkPreview/1.0)' } });
    if (res.getResponseCode() === 200) { html = res.getContentText().slice(0, 600000); out.fetched = true; }
  } catch (err) { /* site did not answer: fall through with what the URL gives */ }
  if (html) {
    var meta = function (names) {
      for (var i = 0; i < names.length; i++) {
        var n = names[i].replace(/[.:]/g, '\\$&');
        var m = html.match(new RegExp('<meta[^>]+(?:property|name|itemprop)=["\']' + n + '["\'][^>]*content=["\']([^"\']*)["\']', 'i'))
          || html.match(new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]*(?:property|name|itemprop)=["\']' + n + '["\']', 'i'));
        if (m && m[1]) return decode_(m[1]);
      }
      return '';
    };
    var t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    out.title = meta(['og:title', 'twitter:title']) || (t ? decode_(t[1]) : '');
    out.site = meta(['og:site_name', 'application-name']);
    var d = meta(['article:published_time', 'og:article:published_time', 'datePublished', 'date', 'pubdate', 'dc.date', 'parsely-pub-date'])
      || (html.match(/"datePublished"\s*:\s*"([^"]+)"/i) || [])[1] || (html.match(/<time[^>]+datetime=["']([^"']+)["']/i) || [])[1] || '';
    var iso = String(d).match(/\d{4}-\d{2}-\d{2}/);
    if (iso) out.date = iso[0];
    var links = html.match(/<link\b[^>]*>/gi) || [];
    for (var k = 0; k < links.length; k++) {
      if (!/rel=["'][^"']*\bicon\b[^"']*["']/i.test(links[k])) continue;
      var h = links[k].match(/href=["']([^"']+)["']/i);
      if (!h) continue;
      var href = decode_(h[1]);
      if (/^data:/i.test(href)) continue;
      out.icon = /^https?:\/\//i.test(href) ? href : href.indexOf('//') === 0 ? 'https:' + href : href.charAt(0) === '/' ? origin + href : origin + '/' + href;
      break;
    }
  }
  var code = url.match(/instagram\.com\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{6,})/i);
  if (code) instagram_(code[1], out, html, String(req.slug || '').toLowerCase().replace(/[^a-z0-9-]/g, ''));
  out.title = out.title.replace(/\s+/g, ' ').trim().slice(0, 200);
  return out;
}

function decode_(s) {
  var named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…' };
  return String(s).replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(+n); })
    .replace(/&#x([0-9a-f]+);/gi, function (m, n) { return String.fromCharCode(parseInt(n, 16)); })
    .replace(/&([a-z]+);/gi, function (m, n) { return named[n.toLowerCase()] || m; });
}

/* ---------- Bring a Trailer import ---------- */

var BAT_HOST = /^https:\/\/(www\.)?bringatrailer\.com\//i;
var TWO_WORD_MAKES = /^(Moto Guzzi|Royal Enfield|MV Agusta|Alfa Romeo|Aston Martin|Land Rover|Austin Healey|De Tomaso|AM General)\b/i;

/**
 * Reads one of the seller's own Bring a Trailer listings and returns what the editor needs to start a bike:
 * name parts from the headline, the write-up as plain paragraphs, a press entry, and photo addresses
 * (the featured photo and the ones set into the write-up first, then the gallery). Nothing is saved here.
 */
function importListing_(req) {
  var url = String(req.url || '').trim().split('#')[0];
  if (!BAT_HOST.test(url) || url.indexOf('/listing/') < 0) throw new Error('Paste a Bring a Trailer listing link (bringatrailer.com/listing/...).');
  var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BlunksGarageImport/1.0)' } });
  if (res.getResponseCode() !== 200) throw new Error('Bring a Trailer answered ' + res.getResponseCode() + ' for that link.');
  var html = res.getContentText();
  var meta = function (name) {
    var n = name.replace(/[.:]/g, '\\$&');
    var m = html.match(new RegExp('<meta[^>]+(?:property|name)=["\']' + n + '["\'][^>]*content=["\']([^"\']*)["\']', 'i'))
      || html.match(new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]*(?:property|name)=["\']' + n + '["\']', 'i'));
    return m ? decode_(m[1]) : '';
  };
  var pageTitle = decode_((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || ['', ''])[1]);
  var headline = (meta('og:title') || pageTitle.split(' for sale on ')[0]).replace(/\s+/g, ' ').trim();
  var plain = headline.replace(/^No Reserve:\s*/i, '');

  // "R100GS-Style 2000 BMW R1150GS" = nickname hint, year, make, model
  var out = { ok: true, url: url, headline: headline, name: plain, year: '', brand: '', model: '', description: '', images: [] };
  var y = plain.match(/^(.*?)\b((?:19|20)\d{2})\s+(.+)$/);
  if (y) {
    var rest = y[3].trim(), two = rest.match(TWO_WORD_MAKES);
    out.year = y[2];
    out.brand = two ? two[0] : rest.split(' ')[0];
    out.model = rest.slice(out.brand.length).trim();
    out.name = y[1].trim().replace(/[-\s]+$/, '') || out.model || plain;
  }

  // sold or listed date: the page title carries "sold for $8,900 on March 9, 2026"
  var date = '';
  var d = pageTitle.match(/\bon\s+([A-Z][a-z]+ \d{1,2}, \d{4})/);
  if (d) { var dt = new Date(d[1] + ' 12:00:00 UTC'); if (!isNaN(dt)) date = Utilities.formatDate(dt, 'UTC', 'yyyy-MM-dd'); }
  if (!date) date = (meta('article:published_time').match(/\d{4}-\d{2}-\d{2}/) || [''])[0];
  var icon = 'https://www.google.com/s2/favicons?sz=64&domain=bringatrailer.com';
  var links = html.match(/<link\b[^>]*>/gi) || [];
  for (var k = 0; k < links.length; k++) {
    if (!/rel=["'][^"']*\bicon\b[^"']*["']/i.test(links[k])) continue;
    var h = links[k].match(/href=["']([^"']+)["']/i);
    if (h && /^https?:\/\//i.test(h[1])) { icon = decode_(h[1]); break; }
  }
  out.press = { title: headline, url: url, date: date, icon: icon };

  // the write-up: the first "post-excerpt" block, paragraphs with text only
  var block = divAt_(html, html.search(/<div[^>]+class=["'][^"']*\bpost-excerpt\b/i));
  var paras = (block.match(/<p\b[^>]*>[\s\S]*?<\/p>/gi) || []).map(function (p) {
    return decode_(p.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
  }).filter(function (t) { return t.length > 1; });
  out.description = paras.map(function (t) { return '<p>' + t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</p>'; }).join('');

  // photos: featured, then those set into the write-up, then the gallery; the same shot is not taken twice
  var seen = {}, shots = {};
  var add = function (u) {
    u = decode_(String(u || '')).split('?')[0];
    if (!BAT_HOST.test(u) || !/\/wp-content\/uploads\/.+\.(jpe?g|png|webp)$/i.test(u) || seen[u]) return;
    var shot = (u.match(/img[_-]?(\d{3,})/i) || [])[1]; // camera number, shared by the cropped and the gallery copy
    if (shot && shots[shot]) return;
    seen[u] = true; if (shot) shots[shot] = true;
    out.images.push(u);
  };
  add(meta('og:image'));
  (block.match(/<img\b[^>]*>/gi) || []).forEach(function (tag) {
    var m = tag.match(/\bdata-src=["']([^"']+)["']/i) || tag.match(/\bsrc=["']([^"']+)["']/i);
    if (m) add(m[1]);
  });
  var gal = html.match(/data-gallery-items=(["'])([\s\S]*?)\1/i);
  if (gal) {
    try { JSON.parse(decode_(gal[2])).forEach(function (it) { add((it.large || it.full || it.small || {}).url); }); } catch (err) { /* gallery not readable: keep the rest */ }
  }
  out.photoCount = out.images.length;
  out.images = out.images.slice(0, Math.min(Math.max(parseInt(req.max, 10) || 12, 1), 24));
  return out;
}

/** The whole <div>...</div> that starts at index i (nested divs included), or '' if there is none. */
function divAt_(html, i) {
  if (i < 0) return '';
  var re = /<(\/?)div\b[^>]*>/gi, depth = 0, m;
  re.lastIndex = i;
  while ((m = re.exec(html))) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return html.slice(i, re.lastIndex);
  }
  return html.slice(i, i + 60000);
}

/** Copies a few listing photos (Bring a Trailer addresses only) into the bike's Drive folder, in the order given. */
function importPhotos_(req) {
  var slug = String(req.slug || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
  var urls = (req.urls || []).filter(function (u) { return BAT_HOST.test(u) && /\/wp-content\/uploads\//.test(u); }).slice(0, 6);
  if (!slug || slug === 'site' || !urls.length) throw new Error('Nothing to import.');
  var folders = imageFolders_();
  var folder = folderFor_(folders, slug);
  var max = 0, it = folder.getFiles();
  while (it.hasNext()) { var m = it.next().getName().match(/-(\d+)\.[a-z0-9]+$/i); if (m) max = Math.max(max, parseInt(m[1], 10)); }
  var answers = UrlFetchApp.fetchAll(urls.map(function (u) { return { url: u, muteHttpExceptions: true, followRedirects: true }; }));
  var images = [], failed = 0;
  answers.forEach(function (res) {
    var blob = res.getResponseCode() === 200 ? res.getBlob() : null, type = blob ? String(blob.getContentType()) : '';
    var ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[type];
    if (!ext || blob.getBytes().length > 15 * 1024 * 1024) { failed++; return; }
    var name = slug + '-' + ('0' + (++max)).slice(-2) + ext;
    images.push({ id: folder.createFile(blob.setName(name)).getId(), name: name, v: Date.now() });
  });
  clearCache();
  return { ok: true, images: images, failed: failed };
}

/** Moves a photo to the Drive trash (recoverable for 30 days). Only files inside the images folder. */
function deleteImage_(req) {
  var file = sitePhoto_(req.id);
  file.setTrashed(true);
  clearCache();
  return { ok: true };
}

/** A photo's bytes for the editor's cutout tool, which cannot read Drive images directly. */
function imageData_(req) {
  var blob = sitePhoto_(req.id).getBlob();
  if (blob.getBytes().length > 20 * 1024 * 1024) throw new Error('That photo is over 20 MB.');
  return { ok: true, mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
}

/** The Drive file with this id, but only if it sits in one of the folders under the images folder. */
function sitePhoto_(id) {
  var file = DriveApp.getFileById(String(id));
  var parents = file.getParents();
  while (parents.hasNext()) {
    var gp = parents.next().getParents();
    while (gp.hasNext()) if (gp.next().getId() === IMAGES_FOLDER_ID) return file;
  }
  throw new Error('That file is not one of the site photos.');
}

/* ---------- link preview: the picture shown when the site's link is shared ---------- */

// _share.jpg in the site folder. index.html points every link preview at this one file, so choosing a new picture
// in the editor only replaces its contents: no change to the site's files is needed.
var SHARE_FILE_ID = '104wHBTbDy-QzA7jlHK2nH61cg60Y2XiH';

/** Replaces _share.jpg with the picture sent (already cropped to 1200 x 628 in the editor) and notes which photo it came from. */
function setShare_(req) {
  var from = String(req.from || '');
  if (from) sitePhoto_(from); // must be one of the site's photos
  var bytes = Utilities.base64Decode(String(req.data || ''));
  if (!bytes.length || bytes.length > 5 * 1024 * 1024) throw new Error('That picture did not come through.');
  DriveApp.getFileById(SHARE_FILE_ID); // also keeps the Drive permission in the script's grant
  var res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files/' + SHARE_FILE_ID + '?uploadType=media', {
    method: 'patch', contentType: 'image/jpeg', payload: bytes, muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
  });
  if (res.getResponseCode() >= 300) throw new Error('Drive would not take the new picture (' + res.getResponseCode() + ').');
  var sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('Config'), rows = sheet.getDataRange().getValues(), at = -1;
  for (var r = 0; r < rows.length; r++) if (String(rows[r][0]).trim() === 'share_from') at = r;
  if (at < 0) sheet.appendRow(['share_from', from]); else sheet.getRange(at + 1, 2).setValue(from);
  clearCache();
  return { ok: true, from: from };
}

/* ---------- run these from the editor ---------- */

/** Run once: grants Sheets, Drive and external-request access and makes the images viewable. */
function authorize() {
  Logger.log('Sheet: ' + SpreadsheetApp.openById(SHEET_ID).getName());
  shareImages();
  watchSheet();
  UrlFetchApp.fetch('https://www.google.com/generate_204', { muteHttpExceptions: true });
  Logger.log('Bikes found: ' + buildSite_().bikes.map(function (b) { return b.slug + ' (' + b.images.length + ' images)'; }).join(', '));
}

/**
 * Clears the cache the moment the sheet is edited by hand, so the site shows the change on the next reload
 * instead of up to five minutes later. Safe to run more than once.
 */
function watchSheet() {
  var has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'clearCache'; });
  if (!has) ScriptApp.newTrigger('clearCache').forSpreadsheet(SHEET_ID).onEdit().create();
  Logger.log('Sheet edits now clear the cache right away.');
}

/** Makes the images folder "anyone with the link can view" so the site can show the photos. */
function shareImages() {
  DriveApp.getFolderById(IMAGES_FOLDER_ID).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  Logger.log('images folder: anyone with the link can view');
}

/** Run once to rename the photo folders from what the sheet says now. Saving in the editor does the same from then on. */
function nameFolders() {
  var n = nameFolders_(rows_(SpreadsheetApp.openById(SHEET_ID), 'Bikes').map(function (b) { if (!b.engine && b.family) b.engine = b.family; return b; }), imageFolders_());
  clearCache();
  Logger.log(n + ' folder(s) renamed.');
}

/** Run after editing the sheet or adding photos if you do not want to wait for the 5-minute cache. */
function clearCache() {
  CacheService.getScriptCache().remove(CACHE_KEY);
}

/**
 * One-time photo move. Each row of the Import tab is: folder | file_name | source_url | status | note.
 * Copies source_url into images/<folder>/<file_name> and marks the row "done".
 * Safe to run again: finished rows are skipped, and it stops before the 6-minute limit.
 */
function importFromCargo() {
  var started = Date.now();
  var sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName('Import');
  var last = sh.getLastRow();
  if (last < 2) { Logger.log('Import tab is empty.'); return; }
  var rows = sh.getRange(2, 1, last - 1, 5).getDisplayValues();
  var root = DriveApp.getFolderById(IMAGES_FOLDER_ID);
  var folders = imageFolders_();
  var done = 0, failed = 0, left = 0;

  for (var i = 0; i < rows.length; i++) {
    var folderName = rows[i][0].trim().toLowerCase(), fileName = rows[i][1].trim(), url = rows[i][2].trim();
    if (!folderName || !fileName || !url || rows[i][3] === 'done') continue;
    if (Date.now() - started > 5 * 60 * 1000) { left++; continue; }
    var status = 'done', note = '';
    try {
      var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
      if (res.getResponseCode() !== 200 && url.indexOf('/t/original/') > -1) {
        // Cargo did not serve the original: take its largest resized copy instead
        res = UrlFetchApp.fetch(url.replace('/t/original/', '/w/2500/q/90/'), { muteHttpExceptions: true, followRedirects: true });
        note = 'resized copy (original not available)';
      }
      if (res.getResponseCode() !== 200) throw new Error('HTTP ' + res.getResponseCode());
      var blob = res.getBlob();
      if (String(blob.getContentType()).indexOf('image/') !== 0) throw new Error('Not an image: ' + blob.getContentType());
      var folder = folderFor_(folders, folderName);
      var old = folder.getFilesByName(fileName);
      while (old.hasNext()) old.next().setTrashed(true);
      folder.createFile(blob.setName(fileName));
      done++;
    } catch (err) {
      status = 'error'; note = String(err.message || err); failed++;
    }
    sh.getRange(i + 2, 4, 1, 2).setValues([[status, note]]);
  }
  clearCache();
  Logger.log(done + ' copied, ' + failed + ' failed, ' + left + ' left' + (left ? ' (run importFromCargo again)' : ''));
}
