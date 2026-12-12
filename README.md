# Blunk's Garage

An archive of the BMW airheads built at Blunk's Garage in Woodacre, California.

Static site on GitHub Pages (no build step). Text comes from a Google Sheet and photos from Google Drive, through a small Apps Script API. Nobody signs in to view it. A passcode-protected editor on the page itself writes back to the sheet and Drive.

## Editing on the page

Click the map in the About section three times in a row (or add `#edit` to the address), then enter the passcode.

- A bike's name is five fields: Nickname (shown large and italic), Year, Brand, Model and Engine model.
- Shows, the description and the About text each have their own **bold**, *italic*, underline, highlight, bulleted list and link buttons above the box: select the words, then press the button.
- Press sits under the description. Paste an article link and, with no further click, the backend reads the article's title, publish date and favicon; the label, date and link stay editable, and the round arrow looks the link up again. The + under the list opens a row for the next article. If a site refuses to be read, the date is taken from the address when it has one.
- Engine model is a search box over the list: type a few characters and pick. A model that is not in the list is added to it for every bike, and becomes an option in the Show filter once a bike uses it.
- Colors are a picked swatch plus a name. Colors already used on other bikes are offered as one-click chips, and typing a known name brings its shade with it. On the site they show as dots, and clicking one filters the page.
- Tags: type and press Enter. Click the x to remove.
- Photos: "+ Add photos" uploads straight to the bike's Drive folder (large files are shrunk to 2400 px first). The x moves a photo to the Drive trash. Arrows change the order.
- Header ride: the scissors button on a photo cuts its background away in the browser and stores the result as that bike's cutout (`_cutout.webp` or `_cutout.png` in its Drive folder; the site loads cutouts through the API, because Drive's own image links turn a transparent background black). "Cut out a new photo" does the same from a fresh file without adding it to the gallery. A new cutout is levelled automatically, so both tyres sit on the bottom edge even if the photo was taken at a slant. Erase opens the cutout for painting out parts such as the side stand (Undo steps back; Save cutout replaces the cutout in Drive). Flip turns a bike that points backwards, the vertical slider beside the cutout makes that one bike larger or smaller against the others (saved as `cutout_size`, 100 = untouched), and the Brightness, Contrast and Saturation sliders adjust one cutout so the row looks even (saved per bike as `cutout_brightness`, `cutout_contrast` and `cutout_saturation`, 100 = untouched). If a cutout loses black parts of the bike, lower `cutout_cleanup` in Site settings (0 turns the clean-up off) and press the scissors again; `cutout_edge` sets how hard the outline is. The first cutout downloads the tool, which takes a minute or two.
- Site settings has "Replace the header photo".
- Import listing: paste one of the garage's own Bring a Trailer listing links at the top of the editor. It starts a bike with the year, brand and model from the headline, the write-up as the description, the listing under Press, and the first 12 photos copied into Drive (the featured and in-text photos first, then the gallery). The bike stays unsaved until **Save and close**.
- Each bike shows when it was added to the site (the `added` column, stamped when the bike is created). "Sort the list" at the top re-arranges the editor's list by date added or year built; the arrows still move single bikes.
- Bikes can be added, moved up and down, hidden, or deleted. Deleting removes the row; the photo folder stays in Drive.
- "Site settings" holds the title, welcome text, Instagram link, clock, logo view and engine model list.

Text, order, tags, colors and settings reach the sheet when **Save and close** is pressed, which also leaves the editor. A bright yellow banner stays at the top for as long as the editor is open. Photo uploads and removals happen at once.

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
| `name` | The nickname, shown large and italic |
| `year`, `brand`, `model` | Shown together on the line below the nickname |
| `engine` | Engine model. Drives the **Show** filter, in the order of `engine_types` in Config |
| `built` | A year (shown as "Built 1994") or `Restored` and a year (shown as "Restored 1994", and "Restored in" on the hover label). The editor has a Built / Restored switch beside the year. Leave blank to hide the line |
| `weight` | Shown as written. Leave blank to hide the line |
| `colors` | Comma separated, each a name and a hex code: `Gulf blue #6bb7e0, Orange #f26b1d` |
| `press` | One article per line: `Title \| https://url \| 2021-11-30 \| https://icon-url`. Only the title and link are required |
| `notes` | Judd's build notes: Instagram posts, one per line in the same form as `press` (caption | link | date). Shown as "Build notes" above Press, oldest first, with a notebook icon. In the editor an Instagram link pasted anywhere lands here; the date is read from the post code in the link, and the caption and picture are pulled from the post when Instagram allows it. The picture is copied into the bike's Drive folder as `_note-<post code>.jpg` (kept out of the gallery by the leading _) and shown as a small thumbnail; its link goes in the line's fourth field |
| `shows` | HTML from the editor, or plain text |
| `tags` | Comma separated. Shown under **Category**; clicking one filters the page |
| `description` | HTML from the editor, or by hand: blank line = new paragraph, links as `[text](https://url)` |
| `visible` | `FALSE` hides the bike without deleting the row |

**Photos** live in one Drive folder per bike under `images/`. The folders are named for people: nickname, year, make, engine model ("Beast 1988 BMW R100"), and the name follows those fields whenever the editor saves. What ties a folder to its bike is the slug in the folder's Drive description (Details pane), so renaming a folder by hand does no harm, but clearing that description would orphan it. A new folder made by hand needs the bike's slug as its name or its description. Any image dropped in the folder shows up; file name sets the order (`beast-01.jpg`, `beast-02.jpg`, ...). A name starting with `_` is skipped. `images/site/` holds site art: files starting with `about` appear in the About section.

Sheet edits show on the next reload (running `authorize` sets up a trigger that clears the API's cache whenever the sheet changes). Photos dropped into Drive by hand can take up to five minutes; `clearCache` in the Apps Script editor, or adding `?fresh=1` to the `/exec` URL once, skips the wait.

**Tags, colors and engine model.** Clicking one inside an open bike narrows the header row to the bikes that share it, and a "Showing" chip appears to clear it. There is no separate filter bar.

**Logo.** `logo_view` in Config picks one of ten. Six use a trace of the original bike drawing: `ridge`, `badge`, `redwoods`, `stacked`, `sign`, `mark`. Four are separate marks without it: `boxer`, `townsign`, `stripes`, `plate`. Clicking a bike logo sends the bike for a lap; in the framed views it leaves and returns inside the frame. On `badge` and `ridge` only the lettering ring turns until then; `mark` and `stacked` sit still; the other bike logos also idle and ride in when the page opens. All ten are side by side at `/logos.html`, and `?logo=boxer` on the home page previews one without changing the sheet. `logo_invert` (`off` or `on`, preview with `?invert=on`) shows the logo in reversed colours, light lines on dark: the badge becomes a black disc with white lettering and bike.

**Corner plate.** The number plate fixed in the lower left corner is on while `corner_plate` is `on`; `plate_number` sets its digits (1929 by default). Clicking it returns to the top.

**After a change.** Run `./bump.sh` before pushing: it stamps a new version on the CSS and script links so phones fetch the fresh files instead of mixing old and new.

**Picking a bike.** On phones the row opens still, with the newest bike in the middle, its label above it and a small arrow beside it saying there is more to see; the first swipe takes the arrow away and the row rolls on as usual (remembered until the browser tab is closed). The page has no list. The bikes that have a cutout ride along the bottom of the header: once the cutouts have loaded they come in from the left edge, newest build in front (by `built`, then `year`), evenly spaced, and keep rolling forward, wrapping around. `row_bike_size` in Config sets how tall they are, as a percent of normal, and `row_speed` how fast the row rolls, in pixels a second (30 unless set; 0 holds it still). On phones the bikes are larger, thin chevrons at each end of the row show that it scrolls and step it along when tapped, and the name label appears over whichever bike is passing the middle of the screen. The row also scrolls sideways by trackpad, touch, mouse drag or arrow keys, and the roll resumes two seconds after any touch. Clicking a bike opens it below; clicking it again, or Close, shuts it. The open bike is kept in the address, so a link to one bike can be shared. **A bike without a cutout does not appear on the public page**, so each bike needs one.

**Grid view.** `bike_view` in Config switches between `ride` (the rolling row along the bottom of the header) and `grid`. In the grid view the header photo is dropped and the bikes fill the header, newest first: beside the logo or below it, whichever lets them be bigger, sized to fit them all (on desktop About still shows below, so the page stays one screen). Hovering a bike lifts it, fades the others and shows its label; clicking opens it below. `grid_photo` (`off` or `on`) keeps the header photo behind the grid instead of plain white. `?view=grid` previews it without changing the sheet (add `&gridphoto=on` for the photo).

**First screen.** On a desktop the whole page fits the window with no scrolling: the header takes whatever height is left above the About section. An opened bike appears between the two, and then the page scrolls. On phones and tablets the page scrolls as usual.

**Corner buttons.** `button_style` in Config picks the look of the Instagram and clock buttons: `poster` (cream blocks with a blue extrusion, after the 1930s BMW poster), `night` (dark blocks with cream lettering extruded in blue) or `enamel` (a cobalt enamel sign). `?buttons=night` previews one without changing the sheet.

**Header photo.** The photo behind the logo is `assets/header.jpg`. A file named `header.jpg` (or .png) in `images/site/` in Drive replaces it.

## Layout

| Path | What |
| --- | --- |
| `index.html`, `css/style.css`, `js/app.js` | The site |
| `js/admin.js` | The editor, loaded only when opened |
| `js/cutout.js` | Background removal for the header ride, loaded only when used (pulls @imgly/background-removal from a CDN) |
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

**Link preview.** The picture shown when the site's link is shared (a message, a post) is chosen in the editor: the share button on an About photo crops it to the 1200 × 628 preview shape and puts it in `_share.jpg` in Drive's site folder, which `index.html` always points at, so nothing in the repo changes (the chosen photo is outlined and marked "Link preview", and `share_from` in Config records it). The title and description come from the Config rows `share_title`, `share_description` and `share_image_alt`; previews are read without running the page's scripts, so after changing those three run `python3 scripts/share.py`, then commit and push. Apps that cache previews (iMessage, Slack) may show the old one for a day or so.
