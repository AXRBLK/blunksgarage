#!/bin/sh
# Stamps a new version on the site's files so phones and browsers fetch the fresh copies after a change
# (GitHub Pages lets browsers keep old copies for ten minutes, and a mix of old and new files can break the page).
cd "$(dirname "$0")"
V=$(date -u +%Y%m%d%H%M)
sed -i.bak "s#href=\"css/style.css[^\"]*\"#href=\"css/style.css?v=$V\"#; s#src=\"js/app.js[^\"]*\"#src=\"js/app.js?v=$V\"#" index.html
sed -i.bak "s#from './config.js[^']*'#from './config.js?v=$V'#; s#from './logo.js[^']*'#from './logo.js?v=$V'#; s/BUILD = '[^']*'/BUILD = '$V'/" js/app.js
rm -f index.html.bak js/app.js.bak
echo "version $V"
