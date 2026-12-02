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
  <a href="#installation">Installation</a>
  &nbsp; · &nbsp; <a href="https://github.com/XXXia-art/pageago/issues/new?template=theme-submission.yml">Submit a theme</a>
  &nbsp; · &nbsp; <a href="README.md">简体中文</a>
</p>

![Scrub from the full day into an evening hour as the study lights up. Hover over a visit to see its title, then return to the full day. Shown with synthetic records.](docs/media/pageago-interactions.gif)

<details>
<summary>The study beneath the timeline · noon and late night</summary>

Scrub the timeline to see daylight move across the piano, the curtains close and the desk lamp come on.

![At noon, sunlight reaches the floor beneath the piano.](docs/media/pageago-study-noon.jpg)
![At 23:00, city lights show through the curtains and the desk lamp is on.](docs/media/pageago-study-night.jpg)

[How the study is drawn and where its artwork comes from](prototypes/trace-next/assets/daylight/SHANGHAI.md)

</details>

## Installation

Supports **desktop Edge / Chrome 120+**, primarily tested on Windows. The interface is currently in Simplified Chinese.

Download the [project ZIP](https://github.com/XXXia-art/pageago/archive/refs/heads/main.zip) and extract it.

Open `pageago-main` (or your extracted repository folder), then find `prototypes/trace-next/extension`. The folder to load must directly contain `manifest.json`, `worker.js`, and `dashboard.html`. If you built `output/pageago-extension.zip` locally, extract it and select the folder directly containing `manifest.json`. Selecting the repository root, `dist`, or a ZIP file will fail.

1. Open `edge://extensions` or `chrome://extensions` and enable **Developer mode**.
2. Select **Load unpacked** and choose [`prototypes/trace-next/extension`](prototypes/trace-next/extension).
3. Pin PageAgo to the toolbar and click its icon to open the local timeline.
4. Click the **设置** (Settings) gear in the lower-right corner of the timeline and select **开始记录** (Start recording).

**Recording is off after installation.** Start or pause it in Settings; the choice persists across browser restarts.

To check your first recording, open an HTTP(S) sample page without private information in a normal window. Keep it in the foreground and interact normally for a few seconds, then click PageAgo's toolbar icon and view **today**. Search for the page title: clicking its title should reopen it, and clicking its time should locate the interval. PageAgo does not import browsing history from before installation. If nothing appears, check the **网页记录** (Recording) status in Settings. The offline preview, incognito windows, browser internal pages, and system idle periods do not produce recordings. Keep the extracted folder in place after installation; moving or deleting it can prevent the extension from loading.

### Offline preview

Open [`prototypes/trace-next/dist/index.html`](prototypes/trace-next/dist/index.html), or double-click `Open-PageAgo.cmd` on Windows. The preview uses synthetic data; recording requires the extension.

Open these files from your downloaded and extracted local folder. GitHub file links display source code. To record pages, open the extension from PageAgo's browser toolbar icon.

## Your data stays on your device

PageAgo keeps recordings in your browser. It records the active HTTP(S) page's **URL, title and foreground time** in a focused, normal window. Recording and viewing the timeline work offline. Icons come from the browser's local cache or bundled assets.

The theme library accepts editable `.pageago-theme` packages with custom timeline paths, time-of-day artwork and sounds. Builds connected to a community catalog can submit themes for review and install approved designs in the library. Browsing records stay on the device. [Create and share a theme](community/README.md)

Incognito windows are excluded. It does not read page content, cookies, passwords, forms or browser history.

**Foreground time is an estimate**, not a measure of reading, attention or learning.

<details>
<summary>Timing and data details</summary>

- **Timing.** The system-idle threshold is 60 seconds; checkpoints run about every 30 seconds. Gaps over 45 seconds are discarded, and a crash may lose the last unsaved interval.
- **Exports contain full URLs**, including query parameters and fragments. URL username/password fields are removed. Imported JSON stays in the current page's memory and is not added to the recorder.
- **At about 8 MiB, recording pauses** instead of deleting older data. Export before clearing or uninstalling; uninstalling removes the extension's local data.

See the [recorder notes](prototypes/trace-next/extension/RECORDER.md) for measurement and recovery details, and the [technical guide](prototypes/trace-next/README.md) for the import format.

</details>

## What's next

The current release is a local preview, loaded manually as an unpacked extension. Planned work: simplify installation, add interface languages, and keep refining browser compatibility and keyboard navigation.

Issues and pull requests are welcome. See the [contributing guide](CONTRIBUTING.md#english) for build steps, local checks, and bug reports.
