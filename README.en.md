<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pageago-wordmark-dark.svg">
    <img src="assets/brand/pageago-wordmark.svg" width="340" alt="PageAgo">
  </picture>
</p>

<p align="center">Find the pages you visited, and when.</p>

<p align="center">
  <a href="https://github.com/XXXia-art/pageago/stargazers"><img src="https://img.shields.io/github/stars/XXXia-art/pageago?style=social" alt="PageAgo GitHub star count"></a>
  <a href="https://github.com/XXXia-art/pageago/issues?q=is%3Aissue%20is%3Aopen%20label%3Atheme-submission"><img src="https://img.shields.io/github/issues-raw/XXXia-art/pageago/theme-submission?style=social&amp;label=Theme%20submissions" alt="Open theme submissions"></a>
</p>

<p align="center">
  <a href="https://microsoftedge.microsoft.com/addons/detail/pageago/lchfnbajpmjpbheggjkfojcnclkngmcg?hl=en-US">Install</a>
  &nbsp; · &nbsp; <a href="CONTRIBUTING.md#english-summary">Build your own</a>
  &nbsp; · &nbsp; <a href="https://github.com/XXXia-art/pageago/issues/new?template=theme-submission.yml">Submit a theme</a>
  &nbsp; · &nbsp; <a href="README.md">简体中文</a>
</p>

![Scrub from the full day into an evening hour as the study lights up. Hover over a visit to see its title, then return to the full day. Shown with synthetic records.](docs/media/pageago-interactions.gif)

A browser extension records foreground page activity; a timeline page turns your day back into a single zoomable line, with a study beneath it that lights up as you scrub. Records stay on your device — no account, no server.

## Install

<a href="https://microsoftedge.microsoft.com/addons/detail/pageago/lchfnbajpmjpbheggjkfojcnclkngmcg?hl=en-US"><img src="docs/media/edge-add-ons-en.png" height="44" alt="Install PageAgo from Microsoft Edge Add-ons"></a>

**Manual installation** · [Download the 0.1.1 extension ZIP from GitHub Releases](https://github.com/XXXia-art/pageago/releases/download/v0.1.1/pageago-0.1.1.zip) · [All releases](https://github.com/XXXia-art/pageago/releases)

## Build your own

This repository is the full source. Fork it to change the study, the palette, the timeline itself, or to point it at your own theme service.

```sh
git clone https://github.com/XXXia-art/pageago.git
cd pageago
python build.py --in-place --demo-date 2026-12-02
```

Then open `edge://extensions` or `chrome://extensions`, enable developer mode, and load `extension/` as an unpacked extension. A ready-to-load `extension/` is committed, so you can skip the build at first. **Rebuild after editing `src/`** — CI checks that the two match.

Building needs Python 3.10+; tests need Node.js 22+. There are no npm dependencies at runtime. Layout, test commands and redistribution caveats are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Make and submit a theme

A theme is a `.pageago-theme` package (a ZIP) that can restyle the palette, font, timeline path, time-of-day scenes and dial sounds. Start from the [Riverline example](community/examples/riverline/riverline.pageago-theme), preview it in *Theme library → Submit*, then submit for review right there — the primary path. It needs no Git, and the package stays visible only to the maintainer until it is approved, after which it appears in every user's community catalog. If you only want to discuss a design, or your build is offline-only, use the [theme submission form](https://github.com/XXXia-art/pageago/issues/new?template=theme-submission.yml) instead.

Field reference, review flow and hosting your own catalog: [community/README.md](community/README.md).

## Your data stays on your device

PageAgo keeps recordings in your browser. It records the active HTTP(S) page's **URL, title and foreground time** in a focused, normal window. Recording and viewing the timeline work offline. Icons come from the browser's local cache or bundled assets. Imported ranges are viewed in the current page's memory only.

Incognito windows are excluded. It does not read page content, cookies, passwords, forms or browser history.

**Foreground time is an estimate**, not a measure of reading, attention or learning. Timing is documented in [src/RECORDER.md](src/RECORDER.md); the import format is in [docs/import-format.md](docs/import-format.md). [Privacy policy](PRIVACY.md#english)

<details>
<summary>The study beneath the timeline · noon and late night</summary>

![At noon, sunlight reaches the floor beneath the piano.](docs/media/pageago-study-noon.jpg)
![At 23:00, city lights show through the curtains and the desk lamp is on.](docs/media/pageago-study-night.jpg)

[How the study is drawn and where its artwork comes from](assets/daylight/SHANGHAI.md)

</details>

<details>
<summary>Timing and data details</summary>

- **Timing.** The system-idle threshold is 60 seconds; checkpoints run about every 30 seconds. Gaps over 45 seconds are discarded, and a crash may lose the last unsaved interval.
- In **Settings → Export**, choose one day or a date range, including both the start and end dates. Dates use local time. A visit that crosses midnight is clipped to the selected dates. When viewing an imported file, you export records from that file.
- **Exports contain page titles and full URLs**, including query parameters and fragments. Username and password fields are removed from URLs.
- **Recording pauses at about 8 MiB** and keeps older records. Export every date you want to keep before clearing data or uninstalling.

</details>

## License

Code and original artwork are [MIT licensed](LICENSE). Three.js and tldts in `vendor/`, the brand font, and the film posters, favicons and brand logos under `assets/` are not — check their terms before redistributing.

## What's next

Interface languages, better browser compatibility and keyboard navigation. Issues and pull requests are welcome.
