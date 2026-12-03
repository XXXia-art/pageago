# Bundled website icons

Icons identify their respective websites. They are stored locally so viewing a
timeline never sends browsing domains to a favicon service.

`extra-icons.json` contains PNG data URLs, decoded and re-encoded from public
official assets on 2026-11-08:

- Figma: https://static.figma.com/app/icon/2/icon-128.png
- Linear: https://linear.app/favicon.ico?v=2
- Notion: https://www.notion.com/front-static/favicon.ico
- Apple Developer: https://developer.apple.com/favicon.ico

The PageAgo extension and the legacy visit timeline share a local catalogue of
website icons, including GitHub, arXiv, ChatGPT and YouTube. To refresh it, run
`python scripts/fetch_site_icons.py` from the repository root. Unknown domains
use a neutral initial. Brand ownership remains with the respective owners.
[Shared catalogue](site_icons.json) · [Icon sources](site-icon-sources.md) · [Refresh script](../../../scripts/fetch_site_icons.py)

`pageago/pageago-*.png` are PageAgo's italic **P** monogram, exported at
16, 32, 48 and 128 pixels. The outlined wordmark, monogram and the Instrument
Serif font's OFL license live in [`assets/brand`](../../../assets/brand/).
`scripts/render_brand.py` reproduces the exports with Pillow and fontTools.
