<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pageago-wordmark-dark.svg">
    <img src="assets/brand/pageago-wordmark.svg" width="320" alt="PageAgo">
  </picture>
</p>

<p align="center">
  <strong>Find the pages you visited, and when.</strong><br>
  <sub>Turn your daily foreground browsing into a zoomable timeline and living study · 100% local, no account, no server</sub>
</p>

<p align="center">
  <a href="https://microsoftedge.microsoft.com/addons/detail/pageago/lchfnbajpmjpbheggjkfojcnclkngmcg?hl=en-US"><img src="https://img.shields.io/badge/Edge_Add--ons-Install-786750?style=flat-square&labelColor=3f403b" alt="Install from Microsoft Edge Add-ons"></a>
  <a href="https://github.com/XXXia-art/pageago/releases"><img src="https://img.shields.io/github/v/release/XXXia-art/pageago?style=flat-square&label=Release&labelColor=3f403b&color=786750" alt="GitHub Release"></a>
  <a href="https://github.com/XXXia-art/pageago/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/XXXia-art/pageago/ci.yml?branch=main&style=flat-square&label=CI&labelColor=3f403b&color=5f7358" alt="CI Status"></a>
  <a href="PRIVACY.md#english"><img src="https://img.shields.io/badge/Storage-100%25_Local-786750?style=flat-square&labelColor=3f403b" alt="100% Local Storage"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-786750?style=flat-square&labelColor=3f403b" alt="MIT License"></a>
  <a href="https://github.com/XXXia-art/pageago/stargazers"><img src="https://img.shields.io/github/stars/XXXia-art/pageago?style=flat-square&label=Stars&labelColor=3f403b&color=786750" alt="GitHub Stars"></a>
</p>

<p align="center">
  <a href="#highlights">Highlights</a> · <a href="#quick-install">Install</a> · <a href="#scenes--sandboxed-stages">Themes & 3D Stages</a> · <a href="#privacy-architecture">Privacy</a> · <a href="#architecture--development">Build</a> · <a href="README.md">简体中文</a>
</p>

![Scrub from the full day into an evening hour as the study lights up. Hover over a visit to see its title, then return to the full day. Shown with synthetic records.](docs/media/pageago-interactions.gif)

---

## Highlights

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>Fluid Zoomable Timeline &amp; Instant Search</strong><br>
      Pinch or scroll down to a <strong>30-minute</strong> window with 8-row collision-free label layout, perceptual OKLab domain colors powered by bundled <code>tldts</code>, and instant in-day lookup via <code>/</code>.
    </td>
    <td width="50%" valign="top">
      <strong>Tactile Sight &amp; Sound</strong><br>
      A 30-stop hour dial drives continuous sunlight, sheer curtains and desk-lamp glow in the study below — paired with a local Three.js <strong>3D flip-key date capsule</strong> and synthesized Web Audio dial ticks.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Union-Accurate Rings &amp; Annual Heatmap</strong><br>
      Explore deduplicated foreground time across <strong>Day / Week / Month circular rings</strong> and a full-year heatmap; jump back to any visit, delete single intervals or whole days (with 10s undo), and import/export JSON.
    </td>
    <td width="50%" valign="top">
      <strong>Unbounded Sandboxed Theme Stages</strong><br>
      PageAgo ships with a single restrained <strong>warm-paper default theme</strong>; community creations run on demand inside process-isolated <code>&lt;iframe sandbox="allow-scripts"&gt;</code> stages supporting custom route geometry and <strong>Three.js 3D worlds</strong>.
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/pageago-overview.jpg" width="92%" alt="Circular weekly overview and annual browsing intensity heatmap (synthetic demo)">
</p>

---

## Quick Install

| Channel | Browser | Instructions |
| :--- | :--- | :--- |
| **[Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/pageago/lchfnbajpmjpbheggjkfojcnclkngmcg?hl=en-US)** | Microsoft Edge | One-click install with automatic store updates |
| **[GitHub Releases ZIP](https://github.com/XXXia-art/pageago/releases)** | Chrome / Edge 120+ | Download `.zip`, extract, and load in Developer Mode |
| **Unpacked from repository** | Chrome / Edge 120+ | Clone this repo and select [`extension/`](extension/) at `edge://extensions` or `chrome://extensions` |

> **First run**: Recording defaults to **off**. Open PageAgo from the browser toolbar and enable **Settings → Start recording** when you are ready to record future visits.

---

## Scenes & Sandboxed Stages

<p align="center">
  <img src="docs/media/pageago-study-noon.jpg" width="49%" alt="12:00 noon: sunlight reaches the floor beneath the piano">&nbsp;<img src="docs/media/pageago-study-night.jpg" width="49%" alt="23:00 night: city lights show through the curtains and the desk lamp is on">
</p>

Out of the box, PageAgo ships solely with its **warm-paper default theme** and a study whose daylight, curtains and desk lamp respond continuously to the selected minute ([artwork & lighting notes](assets/daylight/SHANGHAI.md)). Custom appearances and interactive worlds live entirely in the on-demand **privileged-host + unprivileged-sandbox** community system:

- **No creative ceiling**: Define palettes, typography and multi-point polyline or orbital-loop timelines in `manifest.json`, and build anything from layered illustrations to Canvas 2D, GLSL shaders or interactive **Three.js 3D worlds** in `stage.html`.
- **Process-isolated privacy**: Stages run inside an opaque-origin `sandbox="allow-scripts"` frame (no `allow-same-origin`) with CI-enforced `connect-src 'none'`. The host posts only anonymized time-of-day and coarse 0–4 activity-tier numbers via `postMessage` — never URLs or titles.
- **On-demand, zero bundle bloat**: Stage assets stay out of the extension ZIP and deploy automatically to official GitHub Pages on PR merge.

👉 **Build a theme**: [Warm-Paper Stage Starter](community/examples/stage-starter/) · [Community & Stage SDK Guide](community/README.md) · [Submit a Theme PR](https://github.com/XXXia-art/pageago/compare?template=theme-submission.md&quick_pull=1) *(offline `.pageago-theme` archives remain supported in Theme library → Import)*

---

## Privacy Architecture

- **No content scripts, no host permissions**: PageAgo never injects scripts into websites and never reads page bodies, form inputs, passwords, cookies or prior browser history. Incognito windows are excluded (`incognito: not_allowed`).
- **Foreground-only accounting**: Only the active HTTP(S) tab in a focused, unminimized normal window accrues time while the OS `idle` API reports active (60s threshold). URL credentials are stripped, and recording pauses safely at an 8 MiB local budget without silently evicting history.
- **Offline timeline**: Recording and viewing the timeline make zero network requests; favicons come from local browser cache or bundled icons. See [Recorder architecture (`src/RECORDER.md`)](src/RECORDER.md) and [Privacy Policy (`PRIVACY.md`)](PRIVACY.md#english).

---

## Architecture & Development

Zero runtime npm dependencies (Python 3.10+ to build; Node.js 22+ to run tests):

```text
src/         Source files (timeline, study renderer, statistics, sandboxed stage bridge & service worker)
extension/   Ready-to-load Manifest V3 extension generated by build.py (verified byte-identical in CI)
community/   Theme registry, Three.js 3D stage starter, local stage dev server & static security scanner
assets/      Bundled site icons, layered WebP study plates, typography & brand marks
vendor/      Pinned offline copies of Three.js and tldts (no external CDN)
tests/       Reproducible Python packaging tests, Node unit suites & real Edge browser smoke tests
```

Rebuild `extension/` and the standalone synthetic demo `output/pageago.html` after editing `src/`:

```sh
python build.py --in-place --demo-date 2026-12-02   # Rebuild extension/ & demo (pass --no-theme-registry for offline build)
python -m unittest discover -s tests -p "test_*.py" # Verify reproducible packaging & CSP rules
npm run --prefix tests test:core                    # Run recorder state-machine, palette & stats tests
npm run --prefix tests test:themes                  # Run theme schema, sandbox isolation & registry checks
```

See [CONTRIBUTING.md](CONTRIBUTING.md#english-summary) for full test suites and custom registry forking, [docs/interaction.md](docs/interaction.md) for UI specifications, and [docs/import-format.md](docs/import-format.md) for the JSON schema.

---

## License

Code and original artwork are [MIT licensed](LICENSE). Bundled Three.js and tldts under `vendor/`, the brand font, and third-party posters, favicons and brand marks under `assets/` are subject to their respective terms — check [LICENSE](LICENSE) before redistributing a fork.

[Issues](https://github.com/XXXia-art/pageago/issues) and [Pull Requests](https://github.com/XXXia-art/pageago/pulls) are welcome, or reach out at `pz.xia@qq.com`.
