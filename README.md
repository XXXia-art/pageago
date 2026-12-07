<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pageago-wordmark-dark.svg">
    <img src="assets/brand/pageago-wordmark.svg" width="320" alt="PageAgo">
  </picture>
</p>

<p align="center">找到你去过的网页，和其中的时刻。</p>

<p align="center">
  <a href="https://github.com/XXXia-art/pageago/stargazers"><img src="https://img.shields.io/github/stars/XXXia-art/pageago?style=social" alt="GitHub Stars"></a>
</p>

<p align="center">
  <a href="https://microsoftedge.microsoft.com/addons/detail/pageago/lchfnbajpmjpbheggjkfojcnclkngmcg?hl=zh-CN">安装扩展</a> · <a href="https://github.com/XXXia-art/pageago/compare?template=theme-submission.md&quick_pull=1">投稿主题</a> · <a href="CONTRIBUTING.md">参与开发</a> · <a href="README.en.md">English</a>
</p>

![拖动刻度，从全天缩放到夜间的一小时，书房随之亮灯。悬停查看网页标题，再回到全天。演示使用合成记录。](docs/media/pageago-interactions.gif)

PageAgo 记录浏览器前台网页活动，把一天还原成一条可缩放的时间轴，下方的书房随所选时刻亮灯。数据只留在本机，没有账号，也没有服务器。

## 安装

<a href="https://microsoftedge.microsoft.com/addons/detail/pageago/lchfnbajpmjpbheggjkfojcnclkngmcg?hl=zh-CN"><img src="docs/media/edge-add-ons-zh-cn.png" height="44" alt="从 Microsoft Edge 加载项安装 PageAgo"></a>

也可以从 [GitHub Releases](https://github.com/XXXia-art/pageago/releases) 下载安装包，或在 `edge://extensions` / `chrome://extensions` 开启开发者模式，「加载已解压的扩展」直接选择仓库中的 [`extension/`](extension/)。

## 主题

主题是 `.pageago-theme` 压缩包，可自定义配色、字体、时间轴路径、分时场景图与拨轮音效。你可以下载[起步主题](community/examples/starter/starter.pageago-theme)，在扩展的「主题库 → 导入」中实时预览。

想分享到社区主题库？做法与 Obsidian 一致：将主题包放在你自己的 GitHub 仓库，再提交 [Pull Request](https://github.com/XXXia-art/pageago/compare?template=theme-submission.md&quick_pull=1) 向 [`community/themes.json`](community/themes.json) 添加一条记录。格式与收录说明见 [community/README.md](community/README.md)。

## 开发与定制

源码位于 [`src/`](src/)，运行时零 npm 依赖。修改源码后重新生成 `extension/`：

```sh
python build.py --in-place --demo-date 2026-12-02
```

目录结构、测试命令与 Fork 定制指南见 [CONTRIBUTING.md](CONTRIBUTING.md)，界面交互与导入格式见 [docs/interaction.md](docs/interaction.md)、[docs/import-format.md](docs/import-format.md)。

## 隐私与许可

- **本地优先**：默认暂停记录；开启后仅保存焦点正常窗口中活跃 HTTP(S) 网页的 URL、标题与估计前台时间，不采集无痕窗口或网页正文。详见 [隐私政策](PRIVACY.md) 与 [计时规则](src/RECORDER.md)。
- **开源许可**：代码与原创素材采用 [MIT 许可](LICENSE)（`vendor/` 第三方库及 `assets/` 中的部分字体、站点图标与海报除外，再分发前请核对 [LICENSE](LICENSE)）。

---

欢迎提交 Issue 或 PR，也可通过 pz.xia@qq.com 联系。
