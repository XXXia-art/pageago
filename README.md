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

支持 **PC 端 Edge / Chrome 120+**，目前主要在 Windows 上测试。[下载 ZIP](https://github.com/XXXia-art/pageago/archive/refs/heads/main.zip) 并解压，然后：

解压后先打开 `pageago-main`（或实际的仓库文件夹），再找到 `prototypes/trace-next/extension`。应选择的文件夹内直接包含 `manifest.json`、`worker.js` 和 `dashboard.html`，不要选择 ZIP、仓库根目录或 `dist`。若使用本地构建生成的 `output/pageago-extension.zip`，则选择它解压后直接包含 `manifest.json` 的文件夹。

1. 打开 `edge://extensions` 或 `chrome://extensions`，开启**开发人员模式**。
2. 点击**加载解压缩的扩展**，选择 [`prototypes/trace-next/extension`](prototypes/trace-next/extension) 文件夹。
3. 将 PageAgo 固定到工具栏，点击图标打开本机时间轴。
4. 点击时间轴右下角的**设置**（齿轮图标），选择**开始记录**。

**安装后默认暂停**，开始或暂停状态会在重启浏览器后保留。

想先试用，可打开 [`prototypes/trace-next/dist/index.html`](prototypes/trace-next/dist/index.html) 离线演示；Windows 也可双击根目录的 [`Open-PageAgo.cmd`](Open-PageAgo.cmd)。

以上文件需在下载解压后的本地文件夹中打开；GitHub 上的文件链接只展示源码。离线演示使用合成数据；开始采集请从浏览器工具栏的 PageAgo 图标进入扩展。

首次验证：开始记录后，在普通窗口打开一个不含私人信息的 HTTP(S) 示例网页，保持窗口在前台并正常操作几秒，再点击 PageAgo 图标查看**今天**的时间轴。用搜索查找该网页标题，点击标题应能重新打开，点击时间可定位访问区间。它不会补录安装前的浏览历史。若没有记录，点击右下角的设置，查看「网页记录」状态；离线演示、无痕窗口、浏览器内部页和系统空闲时不会采集。加载扩展后保留解压目录，移动或删除目录会使扩展无法正常加载。

## 数据保留在本机

记录只保存在本机，无需账号或服务器。仅保存当前获得焦点的正常窗口中，活跃 HTTP(S) 网页的 **URL、标题和前台活动时间**。不采集无痕窗口，不读取网页正文、Cookie、密码、表单或浏览器历史。

记录和显示时间轴不发起远程请求；网站图标来自本机缓存或内置素材。右下角的主题库支持导入完整的 `.pageago-theme` 作品包，预览自定义时间轴路线、分时场景与音效。接入社区服务的版本可直接投稿和安装审核通过的作品。浏览记录始终保存在本机。[制作与分享主题](community/README.md)

前台时间为估计值，不代表阅读、专注或学习时长。

<details>
<summary>计时与数据细节</summary>

- 系统空闲阈值为 60 秒，约每 30 秒保存一次；超过 45 秒的保存间隔不补算，崩溃可能丢失最后未保存的一段。
- **导出包含完整 URL**，包括查询参数和片段，可能涉及隐私；URL 中的用户名、密码字段会移除。导入 JSON 仅在当前页面内存中查看，不写入记录器。
- **约 8 MiB 时暂停记录**，不会自动删除旧数据。清空或卸载前请先导出；卸载会移除扩展本地数据。

计时与恢复机制见[记录器说明](prototypes/trace-next/extension/RECORDER.md)，导入格式见[技术文档](prototypes/trace-next/README.md)。

</details>

## 接下来

当前为本地预览版，需手动加载扩展。后续计划简化安装、增加界面语言，继续完善浏览器兼容性与键盘操作。

欢迎提交 Issue 或 PR。构建、验证和反馈方式见[贡献指南](CONTRIBUTING.md)。
