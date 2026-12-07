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
  <a href="https://microsoftedge.microsoft.com/addons/detail/pageago/lchfnbajpmjpbheggjkfojcnclkngmcg?hl=en-US">Edge Add-ons</a> · <a href="https://github.com/XXXia-art/pageago/releases">Releases</a> · <a href="https://github.com/XXXia-art/pageago/compare?template=theme-submission.md&quick_pull=1">Submit a theme</a> · <a href="CONTRIBUTING.md#english-summary">Contribute</a> · <a href="README.md">简体中文</a>
</p>

![Scrub from the full day into an evening hour as the study lights up. Hover over a visit to see its title, then return to the full day. Shown with synthetic records.](docs/media/pageago-interactions.gif)

PageAgo records foreground browser activity and turns your day into a zoomable timeline, with a study beneath it that lights up as you scrub. Everything stays on your device — no account, no server.

## Install

| Method | Browser | Notes |
| :--- | :--- | :--- |
| **[Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/pageago/lchfnbajpmjpbheggjkfojcnclkngmcg?hl=en-US)** | Edge | One-click install with automatic updates |
| **[GitHub Releases](https://github.com/XXXia-art/pageago/releases)** | Chrome / Edge 120+ | Download the `.zip`, extract, and load in developer mode |
| **Unpacked from repository** | Chrome / Edge 120+ | Clone this repo and load [`extension/`](extension/) at `edge://extensions` or `chrome://extensions` |

## Scenes & Themes

<p align="center">
  <img src="docs/media/pageago-study-noon.jpg" width="49%" alt="12:00 noon: sunlight reaches the floor beneath the piano">&nbsp;<img src="docs/media/pageago-study-night.jpg" width="49%" alt="23:00 night: city lights show through the curtains and the desk lamp is on">
</p>

Sunlight, sheer curtains and the desk lamp in the default study shift continuously as you scrub ([how the study is drawn](assets/daylight/SHANGHAI.md)). Alongside built-in Cyberpunk, Jianghu and Pokédex themes, community themes run on demand inside an isolated `<iframe sandbox="allow-scripts">` stage:

- **From static illustrations to Three.js 3D worlds**: Restyle the palette, font and custom timeline path in `manifest.json`, and build anything from layered artwork to WebGL shaders, Three.js scenes or interactive characters in `stage.html` (receiving only anonymized time-of-day and coarse activity signals, physically isolated from browsing records).
- **Create & submit**: Start from the [3D stage starter](community/examples/stage-starter/), place your theme in `community/stages/<id>/`, and open a [pull request](https://github.com/XXXia-art/pageago/compare?template=theme-submission.md&quick_pull=1). Merged stages deploy automatically via GitHub Pages with zero extension bloat (personal offline `.pageago-theme` files can also be loaded in *Theme library → Import*). Details: [community/README.md](community/README.md).

## Source Development

To change extension logic, fix bugs or build your own fork, edit [`src/`](src/) (zero runtime npm dependencies) and rebuild `extension/`:

```sh
python build.py --in-place --demo-date 2026-12-02
```

Directory layout, test commands and forking notes are in [CONTRIBUTING.md](CONTRIBUTING.md#english-summary); interaction specs and import format are in [docs/interaction.md](docs/interaction.md) and [docs/import-format.md](docs/import-format.md).

## Privacy & License

- **Local by default**: Recording starts paused. When enabled, only the active HTTP(S) tab's URL, title and estimated foreground time in a focused, normal window are stored locally — never incognito tabs or page contents. See [Privacy Policy](PRIVACY.md#english) and [Recorder details](src/RECORDER.md).
- **License**: Code and original artwork are [MIT licensed](LICENSE) (excluding bundled libraries in `vendor/` and third-party fonts, favicons and posters under `assets/`; check [LICENSE](LICENSE) before redistributing).

---

Issues and pull requests are welcome, or reach out at pz.xia@qq.com.
