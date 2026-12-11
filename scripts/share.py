#!/usr/bin/env python3
"""Writes the link preview (what shows when the site's link is shared in a message or post) from the Config sheet.

Link previews are read by other sites without running the page's scripts, so they must be written into
index.html itself. Run this after changing the share_ rows, then commit and push:  python3 scripts/share.py

Config rows used (all optional): share_title, share_description, share_image, share_image_alt.
share_image is a link to a picture (a Drive share link works) or a path in this repo such as assets/share.jpg.
A picture given by link is copied into the repo as assets/share.jpg, cropped to 1200 x 628 (needs Pillow).
"""
import html, io, json, os, re, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://axrblk.github.io/blunksgarage/'
DEFAULTS = {
    'share_title': "Blunk's Garage",
    'share_description': "An archive of the BMW airheads built at Blunk's Garage in Woodacre, California.",
    'share_image': 'assets/share.jpg',
    'share_image_alt': "Hand-drawn old map showing Blunk's Garage on Kings Highway, by Camp Joy and Johnson Spring",
}


def api_url():
    src = open(os.path.join(ROOT, 'js', 'config.js')).read()
    m = re.search(r"API_URL\s*=\s*'([^']+)'", src)
    return m.group(1) if m else ''


def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'blunksgarage-share/1'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def drive_direct(url):
    m = re.search(r'drive\.google\.com/(?:file/d/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]{20,})', url)
    return f'https://lh3.googleusercontent.com/d/{m.group(1)}=w1600' if m else url


def save_picture(url):
    from PIL import Image
    im = Image.open(io.BytesIO(fetch(drive_direct(url)))).convert('RGB')
    w, h = im.size
    if w / h > 1.91:
        tw = round(h * 1.91); x = (w - tw) // 2; im = im.crop((x, 0, x + tw, h))
    else:
        th = round(w / 1.91); y = (h - th) // 2; im = im.crop((0, y, w, y + th))
    im.resize((1200, 628), Image.LANCZOS).save(os.path.join(ROOT, 'assets', 'share.jpg'), quality=88)
    return 'assets/share.jpg'


def main():
    url, cfg = api_url(), {}
    if url:
        try:
            cfg = json.loads(fetch(url + '?fresh=1')).get('config', {}) or {}
        except Exception as e:  # sheet unreachable: leave the page as it is
            print('Could not read the sheet:', e)
            return 1
    val = lambda k: str(cfg.get(k) or '').strip() or DEFAULTS[k]
    img = val('share_image')
    if re.match(r'https?://', img):
        try:
            img = save_picture(img)
        except Exception as e:
            print('Could not fetch share_image, keeping assets/share.jpg:', e)
            img = 'assets/share.jpg'
    img = img.lstrip('/')
    e = lambda s: html.escape(s, quote=True)
    block = f'''<!-- share:start -->
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="{e(val('share_title'))}">
  <meta property="og:title" content="{e(val('share_title'))}">
  <meta property="og:description" content="{e(val('share_description'))}">
  <meta property="og:url" content="{SITE}">
  <meta property="og:image" content="{SITE}{e(img)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="628">
  <meta property="og:image:alt" content="{e(val('share_image_alt'))}">
  <meta name="twitter:card" content="summary_large_image">
  <!-- share:end -->'''
    path = os.path.join(ROOT, 'index.html')
    page = open(path).read()
    new = re.sub(r'<!-- share:start -->.*?<!-- share:end -->', lambda m: block, page, flags=re.S)
    new = re.sub(r'(<meta name="description" content=")[^"]*(">)', lambda m: m.group(1) + e(val('share_description')) + m.group(2), new, count=1)
    if new != page:
        open(path, 'w').write(new)
        print('Link preview updated in index.html. Commit and push to publish it.')
    else:
        print('Link preview already matches the sheet.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
