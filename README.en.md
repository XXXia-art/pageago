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

PageAgo works on **desktop Edge and Chrome 120+**. The interface is in Simplified Chinese. PageAgo has no published store listing yet.

[Search Microsoft Edge Add-ons for PageAgo](https://microsoftedge.microsoft.com/addons/search/PageAgo) · [Search the Chrome Web Store for PageAgo](https://chromewebstore.google.com/search/PageAgo)

**[Download the PageAgo 0.1.1 extension (ZIP)](https://raw.githubusercontent.com/XXXia-art/pageago/main/downloads/pageago-0.1.1.zip)**

1. Extract the ZIP to a folder you plan to keep.
2. Enter `edge://extensions` (Edge) or `chrome://extensions` (Chrome) in the address bar and enable **Developer mode**.
3. Click **Load unpacked** and select the extracted folder that directly contains `manifest.json`.
4. Open **PageAgo** from the browser’s **Extensions** menu. Click the **设置** (Settings) gear in the lower-right corner of the timeline and select **开始记录** (Start recording).

Recording is off after installation. You can pin PageAgo to the toolbar for easy access.

To check your first recording, open an HTTP(S) sample page without private information in a normal window. Keep it in the foreground and interact normally for a few seconds, then click PageAgo's toolbar icon and view **today**. Search for the page title: clicking its title should reopen it, and clicking its time should locate the interval. PageAgo does not import browsing history from before installation. If nothing appears, check the **网页记录** (Recording) status in Settings. The offline preview, incognito windows, browser internal pages, and system idle periods do not produce recordings. Keep the extracted folder in place after installation; moving or deleting it can prevent the extension from loading.

### Offline preview

[Download the project ZIP](https://github.com/XXXia-art/pageago/archive/refs/heads/main.zip), extract it and open `prototypes/trace-next/dist/index.html` to try the timeline with synthetic data. On Windows, you can also double-click `Open-PageAgo.cmd` in the extracted project.

## Your data stays on your device

PageAgo keeps recordings in your browser. It records the active HTTP(S) page's **URL, title and foreground time** in a focused, normal window. Recording and viewing the timeline work offline. Icons come from the browser's local cache or bundled assets.

The theme library accepts editable `.pageago-theme` packages with custom timeline paths, time-of-day artwork and sounds. Builds connected to a community catalog can submit themes for review and install approved designs in the library. Browsing records stay on the device. [Create and share a theme](community/README.md)

Incognito windows are excluded. It does not read page content, cookies, passwords, forms or browser history.

**Foreground time is an estimate**, not a measure of reading, attention or learning. [Privacy policy](PRIVACY.md#english)

<details>
<summary>Timing and data details</summary>

- **Timing.** The system-idle threshold is 60 seconds; checkpoints run about every 30 seconds. Gaps over 45 seconds are discarded, and a crash may lose the last unsaved interval.
- In **Settings → Export**, choose one day or a date range, including both the start and end dates. Dates use local time. A visit that crosses midnight is clipped to the selected dates. When viewing an imported file, you export records from that file.
- **Exports contain page titles and full URLs**, including query parameters and fragments. Username and password fields are removed from URLs. Imported JSON stays in the current page’s memory.
- **Recording pauses at about 8 MiB** and keeps older records. Export every date you want to keep before clearing data or uninstalling.

See the [recorder notes](prototypes/trace-next/extension/RECORDER.md) for measurement and recovery details, and the [technical guide](prototypes/trace-next/README.md) for the import format.

</details>

## What's next

The current release is a local preview, loaded manually as an unpacked extension. Planned work: simplify installation, add interface languages, and keep refining browser compatibility and keyboard navigation.

Issues and pull requests are welcome. See the [contributing guide](CONTRIBUTING.md#english) for build steps, local checks, and bug reports.
