# Blunk's Garage

An archive of the BMW airheads built at Blunk's Garage in Woodacre, California.

Static site on GitHub Pages (no build step). Text comes from a Google Sheet and photos from Google Drive, through a small read-only Apps Script API. Nobody signs in to view it.

## Editing the site

Everything lives in the **Blunk's Garage** folder in Google Drive (ab@xerophytelabs.dev).

**Blunk's Garage — Site Database** (Google Sheet)

| Tab | What it holds |
| --- | --- |
| `Config` | One setting per row: title, welcome text, Instagram link, clock, About text, default logo view |
| `Bikes` | One bike per row |
| `Import` | Work list for the one-time photo move from Cargo |

`Bikes` columns:

| Column | Notes |
| --- | --- |
| `order` | Sort order on the page, lowest first |
| `slug` | Short id, lowercase with dashes (`silver-wasp`). Must match the bike's photo folder name |
| `name`, `model` | The two lines in the left column |
| `family` | Drives the **Show** filter. Each distinct value becomes a filter option, in order of first appearance |
| `built`, `weight` | Shown as written. Leave blank to hide the line |
| `press`, `shows` | One per line. `Label \| https://url` makes a link; plain text stays text |
| `tags` | Comma separated. Shown under **Category**; clicking one filters the page |
| `description` | Blank line = new paragraph. Links: `[text](https://url)` |
| `visible` | `FALSE` hides the bike without deleting the row |

**Photos** go in `images/<slug>/`, one folder per bike. Any image dropped in the folder shows up; file name sets the order (`beast-01.jpg`, `beast-02.jpg`, ...). A name starting with `_` is skipped. `images/site/` holds site art: files starting with `about` appear in the About section.

Edits show up within about five minutes (the API caches). To see them immediately, run `clearCache` in the Apps Script editor.

**Filters.** Show (model family) and Category (tag) combine: a bike must match both. Clicking the active tag again clears it. The current filter is kept in the URL, so a filtered view can be shared.

**Logo.** Three views, traced from the original drawing: `stacked`, `badge`, `mark`. `logo_view` in Config picks the one shown first; clicking the logo rides it off and brings back the next one. A fourth, horizontal view sits in the bar that appears when scrolling.

## Layout

| Path | What |
| --- | --- |
| `index.html`, `css/style.css`, `js/app.js` | The site |
| `js/config.js` | `API_URL`, the only value to fill in |
| `js/logo.js` | Logo drawing as SVG paths |
| `data/fallback.json` | Snapshot shown while `API_URL` is empty, or if the API cannot be reached on a first visit |
| `backend/Code.gs` | Apps Script API. Master copy; paste into the Apps Script editor |

## Backend setup (once)

1. Go to script.google.com as ab@xerophytelabs.dev, **New project**, name it `Blunk's Garage API`.
2. Replace `Code.gs` with `backend/Code.gs` from this repo and save.
3. Pick `authorize` in the function dropdown and **Run**. Approve the access prompt. This also sets the `images` folder to "anyone with the link can view", which the site needs to show photos.
4. **Deploy > New deployment > Web app**. Execute as **Me**, who has access **Anyone**. Copy the URL ending in `/exec`.
5. Put that URL in `js/config.js` as `API_URL` and push.

After changing `Code.gs` later: **Deploy > Manage deployments > edit > New version**, so the URL stays the same.

## Moving the photos from Cargo (once)

Fill the `Import` tab, one row per photo: `folder` (bike slug, or `site`), `file_name`, `source_url`. Then run `importFromCargo` in the Apps Script editor. It copies each photo into `images/<folder>/`, marks the row `done`, and can be run again if it stops early.
