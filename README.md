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
  <a href="https://microsoftedge.microsoft.com/addons/detail/pageago/lchfnbajpmjpbheggjkfojcnclkngmcg?hl=zh-CN">Edge 商店</a> · <a href="https://github.com/XXXia-art/pageago/releases">下载离线包</a> · <a href="https://github.com/XXXia-art/pageago/compare?template=theme-submission.md&quick_pull=1">投稿主题</a> · <a href="CONTRIBUTING.md">参与开发</a> · <a href="README.en.md">English</a>
</p>

![拖动刻度，从全天缩放到夜间的一小时，书房随之亮灯。悬停查看网页标题，再回到全天。演示使用合成记录。](docs/media/pageago-interactions.gif)

PageAgo 记录浏览器前台网页活动，把一天还原成一条可缩放的时间轴，下方的书房随所选时刻亮灯。数据只留在本机，没有账号，也没有服务器。

## 安装

| 安装方式 | 适用浏览器 | 说明 |
| :--- | :--- | :--- |
| **[Microsoft Edge 加载项](https://microsoftedge.microsoft.com/addons/detail/pageago/lchfnbajpmjpbheggjkfojcnclkngmcg?hl=zh-CN)** | Edge | 商店一键安装，自动接收更新 |
| **[GitHub Releases](https://github.com/XXXia-art/pageago/releases)** | Chrome / Edge 120+ | 下载 `.zip` 安装包，解压后在扩展页开启「开发者模式」加载 |
| **加载仓库源码目录** | Chrome / Edge 120+ | 克隆本仓库，在 `edge://extensions` 或 `chrome://extensions` 选择 [`extension/`](extension/) |

## 场景与主题

<p align="center">
  <img src="docs/media/pageago-study-noon.jpg" width="49%" alt="12:00 正午：阳光照在钢琴前的地板上">&nbsp;<img src="docs/media/pageago-study-night.jpg" width="49%" alt="23:00 深夜：拉上纱帘，窗外夜景与书桌台灯亮起">
</p>

默认书房的日照、纱帘与灯光会随时间轴刻度实时变化（[场景绘制与素材来源](assets/daylight/SHANGHAI.md)）。除内置的赛博朋克、江湖武侠、宝可梦主题外，你可以在隔离的 `<iframe sandbox="allow-scripts">` 沙盒舞台中自由创作并按需安装社区主题：

- **从插画到 Three.js 3D 交互，不限形式**：一个主题可同时定义主界面配色、字体、折线/环形时间轴，并在 `stage.html` 沙盒舞台中使用静态插画、Canvas、WebGL 着色器或 Three.js 编写任意交互（仅接收脱敏时间与活跃度等级数字，物理隔离浏览记录）。
- **制作与投稿**：从 [3D 起步舞台示例](community/examples/stage-starter/) 开始，放入 `community/stages/<你的主题ID>/` 并提交 [Pull Request](https://github.com/XXXia-art/pageago/compare?template=theme-submission.md&quick_pull=1)；审核合并后由官方 GitHub Pages 自动部署，所有用户按需启用，无需重新发版（本机离线自用也可在「主题库 → 导入」加载 `.pageago-theme`）。详见 [社区主题开发指南](community/README.md)。

## 源码开发

如需修改功能逻辑、修复问题或 Fork 独立版本，直接编辑 [`src/`](src/)（运行时零 npm 依赖），随后重新构建以同步 `extension/`：

```sh
python build.py --in-place --demo-date 2026-12-02
```

目录说明、测试套件与 Fork 定制指南见 [CONTRIBUTING.md](CONTRIBUTING.md)；界面交互细节与导入导出格式见 [docs/interaction.md](docs/interaction.md)、[docs/import-format.md](docs/import-format.md)。

## 隐私与许可

- **本地优先**：安装后默认暂停；开启后仅在本机保存焦点正常窗口中活跃 HTTP(S) 网页的 URL、标题与估计前台时间，不采集无痕窗口或网页正文。详见 [隐私政策](PRIVACY.md) 与 [计时规则](src/RECORDER.md)。
- **开源许可**：代码与原创素材采用 [MIT 许可](LICENSE)（`vendor/` 第三方库及 `assets/` 中的部分字体、站点图标与海报除外，再分发前请核对 [LICENSE](LICENSE)）。

---

欢迎提交 Issue 或 PR，也可通过 pz.xia@qq.com 联系。
