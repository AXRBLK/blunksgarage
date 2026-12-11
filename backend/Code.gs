/**
 * Blunk's Garage API (Google Apps Script web app).
 *
 * Read-only: the site calls this with a plain GET and gets back the Config and
 * Bikes tabs plus the image files found in Drive. No sign-in for visitors.
 *
 * Master copy lives in the repo at backend/Code.gs. Paste it into the Apps
 * Script editor, run authorize() once, then Deploy > New deployment > Web app
 * (Execute as: Me, Who has access: Anyone).
 */

var SHEET_ID = '1371wSScajnVecEvNOq5V3LQquVI9coOsvqYGucQ3_yM';
var IMAGES_FOLDER_ID = '1WQ95qV__LaY7syWmsUKQrKrKUssiMb2r';
var CACHE_KEY = 'site-v1';
var CACHE_SECONDS = 300; // sheet and Drive edits show up within 5 minutes

function doGet(e) {
  var fresh = e && e.parameter && e.parameter.fresh;
  var cache = CacheService.getScriptCache();
  var json = fresh ? null : cache.get(CACHE_KEY);
  if (!json) {
    json = JSON.stringify(buildSite_());
    try { cache.put(CACHE_KEY, json, CACHE_SECONDS); } catch (err) { /* over 100 KB: skip caching */ }
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

function buildSite_() {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var config = {};
  rows_(ss, 'Config').forEach(function (r) { if (r.key) config[r.key] = r.value; });

  var folders = imageFolders_();
  var bikes = rows_(ss, 'Bikes')
    .filter(function (b) { return b.slug && b.name && String(b.visible).toUpperCase() !== 'FALSE'; })
    .sort(function (a, b) { return (parseFloat(a.order) || 0) - (parseFloat(b.order) || 0); })
    .map(function (b) {
      delete b.visible;
      b.images = folders[b.slug] ? listImages_(folders[b.slug]) : [];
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

/** { folderName: Folder } for every subfolder of the images folder. */
function imageFolders_() {
  var out = {};
  var it = DriveApp.getFolderById(IMAGES_FOLDER_ID).getFolders();
  while (it.hasNext()) { var f = it.next(); out[f.getName().trim().toLowerCase()] = f; }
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

/* ---------- run these from the editor ---------- */

/** Run once: grants Sheets, Drive and external-request access and makes the images viewable. */
function authorize() {
  Logger.log('Sheet: ' + SpreadsheetApp.openById(SHEET_ID).getName());
  shareImages();
  UrlFetchApp.fetch('https://www.google.com/generate_204', { muteHttpExceptions: true });
  Logger.log('Bikes found: ' + buildSite_().bikes.map(function (b) { return b.slug + ' (' + b.images.length + ' images)'; }).join(', '));
}

/** Makes the images folder "anyone with the link can view" so the site can show the photos. */
function shareImages() {
  DriveApp.getFolderById(IMAGES_FOLDER_ID).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  Logger.log('images folder: anyone with the link can view');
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
      var folder = folders[folderName] || (folders[folderName] = root.createFolder(folderName));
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
