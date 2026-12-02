<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pageago-wordmark-dark.svg">
    <img src="assets/brand/pageago-wordmark.svg" width="340" alt="PageAgo">
  </picture>
</p>

<p align="center">Find the pages you visited, and when.</p>

<p align="center">
  <a href="https://github.com/XXXia-art/pageago/stargazers"><img src="https://img.shields.io/github/stars/XXXia-art/pageago?style=social" alt="PageAgo 的 GitHub Star 数量"></a>
  <a href="https://github.com/XXXia-art/pageago/issues?q=is%3Aissue%20is%3Aopen%20label%3Atheme-submission"><img src="https://img.shields.io/github/issues-raw/XXXia-art/pageago/theme-submission?style=social&amp;label=Theme%20submissions" alt="Open theme submissions"></a>
</p>

<p align="center">
  <a href="#安装指南">安装指南</a> · <a href="https://github.com/XXXia-art/pageago/issues/new?template=theme-submission.yml">投稿主题</a> · <a href="README.en.md">English</a>
</p>

![拖动刻度，从全天缩放到夜间的一小时，书房随之亮灯。悬停查看网页标题，再回到全天。演示使用合成记录。](docs/media/pageago-interactions.gif)

<details>
<summary>看一眼时间轴下的书房 · 正午与深夜</summary>

拖动时间刻度，窗外的天光、窗帘和书桌上的灯会随所选时刻变化。

![12:00，阳光从钢琴上方的窗户照进书房。](docs/media/pageago-study-noon.jpg)
![23:00，窗帘透出城市灯光，台灯照亮书桌。](docs/media/pageago-study-night.jpg)

[书房绘制与素材出处](prototypes/trace-next/assets/daylight/SHANGHAI.md)

</details>

## 安装指南

支持桌面版 **Edge / Chrome 120+**。PageAgo 尚未上架，可在官方商店中搜索。

[在 Microsoft Edge 加载项中搜索 PageAgo](https://microsoftedge.microsoft.com/addons/search/PageAgo) · [在 Chrome 应用商店中搜索 PageAgo](https://chromewebstore.google.com/search/PageAgo)

**[下载 PageAgo 0.1.1 扩展安装包（ZIP）](https://raw.githubusercontent.com/XXXia-art/pageago/main/downloads/pageago-0.1.1.zip)**

1. 将 ZIP 解压到一个准备长期保留的文件夹。
2. 在浏览器地址栏输入 `edge://extensions`（Edge）或 `chrome://extensions`（Chrome），按回车，开启**开发人员模式**。
3. 点击**加载解压缩的扩展**（Chrome 中为**加载已解压的扩展程序**），选择解压后直接包含 `manifest.json` 的文件夹。
4. 从浏览器工具栏的**扩展**菜单打开 **PageAgo**，点击时间轴右下角的**设置 → 开始记录**。

安装后默认暂停。可将 PageAgo 固定到工具栏，方便下次打开。

只想看看效果？[下载项目 ZIP](https://github.com/XXXia-art/pageago/archive/refs/heads/main.zip) 并解压，打开 `prototypes/trace-next/dist/index.html` 即可体验合成数据演示。Windows 用户也可双击项目中的 `Open-PageAgo.cmd`。

首次验证：开始记录后，在普通窗口打开一个不含私人信息的 HTTP(S) 示例网页，保持窗口在前台并正常操作几秒，再点击 PageAgo 图标查看**今天**的时间轴。用搜索查找该网页标题，点击标题应能重新打开，点击时间可定位访问区间。它不会补录安装前的浏览历史。若没有记录，点击右下角的设置，查看「网页记录」状态；离线演示、无痕窗口、浏览器内部页和系统空闲时不会采集。加载扩展后保留解压目录，移动或删除目录会使扩展无法正常加载。

## 数据保留在本机

记录只保存在本机，无需账号或服务器。仅保存当前获得焦点的正常窗口中，活跃 HTTP(S) 网页的 **URL、标题和前台活动时间**。不采集无痕窗口，不读取网页正文、Cookie、密码、表单或浏览器历史。

记录和显示时间轴不发起远程请求；网站图标来自本机缓存或内置素材。右下角的主题库支持导入完整的 `.pageago-theme` 作品包，预览自定义时间轴路线、分时场景与音效。接入社区服务的版本可直接投稿和安装审核通过的作品。浏览记录始终保存在本机。[制作与分享主题](community/README.md)

前台时间为估计值，不代表阅读、专注或学习时长。[隐私政策](PRIVACY.md)

<details>
<summary>计时与数据细节</summary>

- 系统空闲阈值为 60 秒，约每 30 秒保存一次；超过 45 秒的保存间隔不补算，崩溃可能丢失最后未保存的一段。
- 在**设置 → 导出**中选择一天或一段连续日期（含首尾两天）。日期按本地时间计算，跨午夜的访问只导出所选日期内的部分。查看导入文件时，导出的记录也来自该文件。
- **导出包含网页标题和完整 URL**，包括查询参数和片段。URL 中的用户名和密码会移除。导入 JSON 仅在当前页面内存中查看。
- **约 8 MiB 时暂停记录**，不会自动删除旧数据。清空或卸载前，请导出所有希望保留的日期。

计时与恢复机制见[记录器说明](prototypes/trace-next/extension/RECORDER.md)，导入格式见[技术文档](prototypes/trace-next/README.md)。

</details>

## 接下来

当前为本地预览版，需手动加载扩展。后续计划简化安装、增加界面语言，继续完善浏览器兼容性与键盘操作。

欢迎提交 Issue 或 PR。构建、验证和反馈方式见[贡献指南](CONTRIBUTING.md)。
