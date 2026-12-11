# Blunk's Garage

An archive of the BMW airheads built at Blunk's Garage in Woodacre, California.

Static site on GitHub Pages (no build step). Text comes from a Google Sheet and photos from Google Drive, through a small Apps Script API. Nobody signs in to view it. A passcode-protected editor on the page itself writes back to the sheet and Drive.

## Editing on the page

Click the map in the About section three times (or add `#edit` to the address), then enter the passcode.

- Every text on a bike is editable in place. Press, Shows, the description and the About text take **bold**, *italic*, highlight and links from the bar at the top: select the words, then press the button.
- Engine is a dropdown; "+ New engine type" adds a choice for every bike and a new option in the Show filter.
- Colors are a picked swatch plus a name. On the site they show as dots, and clicking one filters the page.
- Tags: type and press Enter. Click the x to remove.
- Photos: "+ Add photos" uploads straight to the bike's Drive folder (large files are shrunk to 2400 px first). The x moves a photo to the Drive trash. Arrows change the order.
- Bikes can be added, moved up and down, hidden, or deleted. Deleting removes the row; the photo folder stays in Drive.
- "Site settings" holds the title, welcome text, Instagram link, clock, logo view and engine type list.

Text, order, tags, colors and settings reach the sheet when **Save** is pressed. Photo uploads and removals happen at once.

The passcode is not in this repo or in the sheet. It is the `ADMIN_PASSCODE` script property (Apps Script editor > Project Settings > Script properties). Change it there at any time. Eight wrong tries lock the editor for ten minutes.

## Editing in the sheet

Everything lives in the **Blunk's Garage** folder in Google Drive (ab@xerophytelabs.dev). The editor writes to these same places, so hand edits and editor edits can be mixed.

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
| `engine` | Engine type. Drives the **Show** filter, in the order of `engine_types` in Config |
| `built`, `weight` | Shown as written. Leave blank to hide the line |
| `colors` | Comma separated, each a name and a hex code: `Gulf blue #6bb7e0, Orange #f26b1d` |
| `press`, `shows` | HTML from the editor, or by hand one per line: `Label \| https://url` makes a link |
| `tags` | Comma separated. Shown under **Category**; clicking one filters the page |
| `description` | HTML from the editor, or by hand: blank line = new paragraph, links as `[text](https://url)` |
| `visible` | `FALSE` hides the bike without deleting the row |

**Photos** go in `images/<slug>/`, one folder per bike. Any image dropped in the folder shows up; file name sets the order (`beast-01.jpg`, `beast-02.jpg`, ...). A name starting with `_` is skipped. `images/site/` holds site art: files starting with `about` appear in the About section.

Edits show up within about five minutes (the API caches). To see them immediately, run `clearCache` in the Apps Script editor.

**Filters.** Show (engine type), Category (tag) and color combine: a bike must match all that are set. Clicking the active tag or color again clears it. The current filter is kept in the URL, so a filtered view can be shared.

**Logo.** Six views built on a trace of the original drawing: `stacked`, `badge`, `ridge`, `redwoods`, `sign`, `mark`. `logo_view` in Config picks one. Clicking the logo sends the bike for a lap; in the framed views (`badge`, `ridge`, `redwoods`) it leaves and returns inside the frame. All six are side by side at `/logos.html`, and `?logo=ridge` on the home page previews one without changing the sheet. A horizontal version sits in the bar that appears when scrolling.

**Landscape.** The band behind the header is an abstract drawing of the Woodacre hills and redwoods. `header_art` in Config turns it `on` or `off`.

## Layout

| Path | What |
| --- | --- |
| `index.html`, `css/style.css`, `js/app.js` | The site |
| `js/admin.js` | The editor, loaded only when opened |
| `js/config.js` | `API_URL`, the only value to fill in |
| `js/logo.js` | Logo drawing as SVG paths |
| `data/fallback.json` | Snapshot shown while `API_URL` is empty, or if the API cannot be reached on a first visit |
| `backend/Code.gs` | Apps Script API. Master copy; paste into the Apps Script editor |

## Backend setup (once)

1. Go to script.google.com as ab@xerophytelabs.dev, **New project**, name it `Blunk's Garage API`.
2. Replace `Code.gs` with `backend/Code.gs` from this repo and save.
3. In **Project Settings > Script properties**, add `ADMIN_PASSCODE` with a passcode of your choosing. Without it the editor stays off.
4. Pick `authorize` in the function dropdown and **Run**. Approve the access prompt. This also sets the `images` folder to "anyone with the link can view", which the site needs to show photos.
5. **Deploy > New deployment > Web app**. Execute as **Me**, who has access **Anyone**. Copy the URL ending in `/exec`.
6. Put that URL in `js/config.js` as `API_URL` and push.

After changing `Code.gs` later: **Deploy > Manage deployments > edit > New version**, so the URL stays the same.

## Moving the photos from Cargo (once)

Fill the `Import` tab, one row per photo: `folder` (bike slug, or `site`), `file_name`, `source_url`. Then run `importFromCargo` in the Apps Script editor. It copies each photo into `images/<folder>/`, marks the row `done`, and can be run again if it stops early.
