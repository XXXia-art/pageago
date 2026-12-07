<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pageago-wordmark-dark.svg">
    <img src="assets/brand/pageago-wordmark.svg" width="320" alt="PageAgo">
  </picture>
</p>

<p align="center">Find the pages you visited, and when.</p>

<p align="center">
  <a href="https://github.com/XXXia-art/pageago/stargazers"><img src="https://img.shields.io/github/stars/XXXia-art/pageago?style=social" alt="GitHub Stars"></a>
</p>

<p align="center">
  <a href="https://microsoftedge.microsoft.com/addons/detail/pageago/lchfnbajpmjpbheggjkfojcnclkngmcg?hl=en-US">Install</a> · <a href="https://github.com/XXXia-art/pageago/compare?template=theme-submission.md&quick_pull=1">Submit a theme</a> · <a href="CONTRIBUTING.md#english-summary">Contribute</a> · <a href="README.md">简体中文</a>
</p>

![Scrub from the full day into an evening hour as the study lights up. Hover over a visit to see its title, then return to the full day. Shown with synthetic records.](docs/media/pageago-interactions.gif)

PageAgo records foreground browser activity and turns your day into a zoomable timeline, with a study beneath it that lights up as you scrub. Everything stays on your device — no account, no server.

## Install

<a href="https://microsoftedge.microsoft.com/addons/detail/pageago/lchfnbajpmjpbheggjkfojcnclkngmcg?hl=en-US"><img src="docs/media/edge-add-ons-en.png" height="44" alt="Install PageAgo from Microsoft Edge Add-ons"></a>

Or download a ZIP from [GitHub Releases](https://github.com/XXXia-art/pageago/releases), or enable developer mode in `edge://extensions` / `chrome://extensions` and load [`extension/`](extension/) as an unpacked extension.

## Themes

A `.pageago-theme` package (ZIP) can customize the palette, font, timeline path, time-of-day scenes and dial sounds. Download the [starter theme](community/examples/starter/starter.pageago-theme) and preview it in *Theme library → Import*.

To publish a theme to the community library, follow the Obsidian model: host the package in your own GitHub repository, then open a [pull request](https://github.com/XXXia-art/pageago/compare?template=theme-submission.md&quick_pull=1) adding an entry to [`community/themes.json`](community/themes.json). Format and submission rules: [community/README.md](community/README.md).

## Development

Source files live in [`src/`](src/) with zero runtime npm dependencies. Rebuild `extension/` after editing `src/`:

```sh
python build.py --in-place --demo-date 2026-12-02
```

Directory layout, test commands and forking notes are in [CONTRIBUTING.md](CONTRIBUTING.md#english-summary); import format is in [docs/import-format.md](docs/import-format.md).

## Privacy & License

- **Local by default**: Recording starts paused. When enabled, only the active HTTP(S) tab's URL, title and estimated foreground time in a focused, normal window are stored locally — never incognito tabs or page contents. See [Privacy Policy](PRIVACY.md#english) and [Recorder details](src/RECORDER.md).
- **License**: Code and original artwork are [MIT licensed](LICENSE) (excluding bundled libraries in `vendor/` and third-party fonts, favicons and posters under `assets/`; check [LICENSE](LICENSE) before redistributing).

---

Issues and pull requests are welcome, or reach out at pz.xia@qq.com.
