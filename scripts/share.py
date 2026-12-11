#!/usr/bin/env python3
"""Writes the link preview (what shows when the site's link is shared in a message or post) from the Config sheet.

Link previews are read by other sites without running the page's scripts, so they must be written into
index.html itself. Run this after changing the share_ rows, then commit and push:  python3 scripts/share.py

Config rows used (all optional): share_title, share_description, share_image_alt.
The picture itself is chosen in the editor (the share button on an About photo), which replaces _share.jpg in
Drive; the page always points at that file, so changing the picture needs no run of this script.
"""
import html, io, json, os, re, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://axrblk.github.io/blunksgarage/'
DEFAULTS = {
    'share_title': "Blunk's Garage",
    'share_description': "An archive of the BMW airheads built at Blunk's Garage in Woodacre, California.",
    'share_image': 'https://lh3.googleusercontent.com/d/104wHBTbDy-QzA7jlHK2nH61cg60Y2XiH=w1200',
    'share_image_alt': "Blunk's Garage",
}


def api_url():
    src = open(os.path.join(ROOT, 'js', 'config.js')).read()
    m = re.search(r"API_URL\s*=\s*'([^']+)'", src)
    return m.group(1) if m else ''


def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'blunksgarage-share/1'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def main():
    url, cfg = api_url(), {}
    if url:
        try:
            cfg = json.loads(fetch(url + '?fresh=1')).get('config', {}) or {}
        except Exception as e:  # sheet unreachable: leave the page as it is
            print('Could not read the sheet:', e)
            return 1
    val = lambda k: str(cfg.get(k) or '').strip() or DEFAULTS[k]
    img = DEFAULTS['share_image']  # the Drive file the editor replaces
    e = lambda s: html.escape(s, quote=True)
    block = f'''<!-- share:start -->
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="{e(val('share_title'))}">
  <meta property="og:title" content="{e(val('share_title'))}">
  <meta property="og:description" content="{e(val('share_description'))}">
  <meta property="og:url" content="{SITE}">
  <meta property="og:image" content="{e(img)}">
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
