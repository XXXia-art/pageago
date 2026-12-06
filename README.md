<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pageago-wordmark-dark.svg">
    <img src="assets/brand/pageago-wordmark.svg" width="340" alt="PageAgo">
  </picture>
</p>

<p align="center">找到你去过的网页，和其中的时刻。</p>

<p align="center">
  <a href="https://github.com/XXXia-art/pageago/stargazers"><img src="https://img.shields.io/github/stars/XXXia-art/pageago?style=social" alt="PageAgo 的 GitHub Star 数量"></a>
  <a href="https://github.com/XXXia-art/pageago/issues?q=is%3Aissue%20is%3Aopen%20label%3Atheme-submission"><img src="https://img.shields.io/github/issues-raw/XXXia-art/pageago/theme-submission?style=social&amp;label=Theme%20submissions" alt="Open theme submissions"></a>
</p>

<p align="center">
  <a href="https://microsoftedge.microsoft.com/addons/detail/pageago/lchfnbajpmjpbheggjkfojcnclkngmcg?hl=zh-CN">安装</a> · <a href="CONTRIBUTING.md">自己造一套</a> · <a href="https://github.com/XXXia-art/pageago/issues/new?template=theme-submission.yml">投稿主题</a> · <a href="README.en.md">English</a>
</p>

![拖动刻度，从全天缩放到夜间的一小时，书房随之亮灯。悬停查看网页标题，再回到全天。演示使用合成记录。](docs/media/pageago-interactions.gif)

浏览器扩展记录前台网页活动，网页时间线把一天还原成一条可以缩放的时间轴，下方的书房随所选时刻亮灯。记录只留在本机，没有账号，也没有服务器。

## 安装

<a href="https://microsoftedge.microsoft.com/addons/detail/pageago/lchfnbajpmjpbheggjkfojcnclkngmcg?hl=zh-CN"><img src="docs/media/edge-add-ons-zh-cn.png" height="44" alt="从 Microsoft Edge 加载项安装 PageAgo"></a>

**手动安装** · [从 GitHub Releases 下载 0.1.1 安装包](https://github.com/XXXia-art/pageago/releases/download/v0.1.1/pageago-0.1.1.zip) · [所有版本](https://github.com/XXXia-art/pageago/releases)

## 自己造一套

这个仓库是完整的源码，可以 fork 出属于你自己的 PageAgo：换书房、换配色、改时间轴、接自己的主题服务。

```sh
git clone https://github.com/XXXia-art/pageago.git
cd pageago
python build.py --in-place --demo-date 2026-12-02
```

然后在 `edge://extensions` 或 `chrome://extensions` 开启开发人员模式，「加载已解压的扩展」选择 `extension/`。仓库里已提交一份可直接加载的 `extension/`，也可以先跳过构建。**改完 `src/` 记得重新构建**，CI 会检查两者是否一致。

构建需要 Python 3.10+，测试需要 Node.js 22+，运行时没有 npm 依赖。目录说明、测试命令和再分发注意事项见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 制作并投稿主题

主题是标准的 `.pageago-theme` 文件包（本质是 ZIP），可以自定义配色、字体、时间轴路线、分时场景图和拨动音效。从[江岸环行示例](community/examples/riverline/riverline.pageago-theme)开始，在扩展的「主题库 → 投稿」里预览，满意后直接提交审核。审核通过后，所有用户刷新「社区」即可安装——投稿不需要会 Git，作品也只对维护者可见。只想先聊设计、或扩展是离线构建时，改用 [主题投稿表](https://github.com/XXXia-art/pageago/issues/new?template=theme-submission.yml)。

字段说明、投稿流程、以及自己部署一套主题服务见 [community/README.md](community/README.md)。

## 数据保留在本机

记录只保存在本机，无需账号或服务器。仅保存当前获得焦点的正常窗口中，活跃 HTTP(S) 网页的 **URL、标题和前台活动时间**。不采集无痕窗口，不读取网页正文、Cookie、密码、表单或浏览器历史。

记录和显示时间轴不发起远程请求；网站图标来自本机缓存或内置素材。导入的活动区间只在当前页面内存中查看。前台时间为估计值，不代表阅读、专注或学习时长。计时方式见 [src/RECORDER.md](src/RECORDER.md)，导入导出格式见 [docs/import-format.md](docs/import-format.md)，界面交互细节见 [docs/interaction.md](docs/interaction.md)。[隐私政策](PRIVACY.md)

## 许可

代码与原创素材采用 [MIT 许可](LICENSE)。`vendor/` 中的 three.js、tldts，品牌字体，以及 `assets/` 中的电影海报、网站图标和各品牌徽标不属于该许可，再分发前请自行核对。

---

欢迎提交 Issue 或 PR；也可以通过 pz.xia@qq.com 联系。
