# 参与 PageAgo · Contributing

[English summary](#english-summary)

PageAgo 欢迎两类参与：**制作主题**（不用写代码，做好的作品可以投稿上架到商店版扩展），以及**改造代码**（修 bug，或 fork 出属于自己的一套 PageAgo）。

## 一、制作并投稿主题

主题是一个 `.pageago-theme` 文件，本质是标准 ZIP：一份 `manifest.json`，加上 `assets/` 里的图片和音效。它可以改变配色、字体、时间轴走向、分时场景图和拨动音效。

1. 下载示例 [江岸环行](community/examples/riverline/riverline.pageago-theme)，或在扩展里打开「主题库 → 投稿 → 下载完整主题示例」。
2. 解压，修改 `manifest.json` 或替换 `assets/` 中的图片。字段说明见 [主题格式](community/README.md#制作自己的主题)。
3. 重新压缩（打开 ZIP 能直接看到 `manifest.json`），在「主题库 → 投稿」中选择文件，即可在自己的时间轴上实时预览。
4. 满意后，**在扩展内提交是主路径**：勾选素材授权，点击「提交审核」。维护者批准后，所有用户刷新「社区」即可安装。作品文件只在审核期间对维护者可见。

   如果只是想先讨论设计、还没做出能运行的作品包，或者当前版本的扩展没有「提交审核」按钮（离线构建的扩展不连接社区服务），再走 [主题投稿表](https://github.com/XXXia-art/pageago/issues/new?template=theme-submission.yml)，附合成数据截图和作品链接。

投稿会公开。预览请使用内置合成示例，不要附真实浏览记录。图片、字体等素材需要你本人拥有或有权再分发；来源不确定时请在表单中注明。

## 二、改造代码

### 目录

```
src/         源码。时间轴、书房场景、主题库，以及扩展的 manifest.json、worker.js、recorder-core.mjs
extension/   由 build.py 从 src/ 生成，可直接「加载已解压的扩展」。不要手改
assets/      站点图标、书房场景图、字体、品牌图
vendor/      固定版本的 three.js 与 tldts（离线打包，不走 CDN）
community/   主题社区服务（Cloudflare Worker + D1）与示例主题
tests/       Python 打包测试与 Node 测试
build.py     构建入口
```

### 本地运行

需要 Python 3.10+ 和 Node.js 22+（CI 使用 25.4.0）。运行时没有任何 npm 依赖。

```sh
python build.py --in-place --demo-date 2026-12-02   # 重新生成 extension/ 与 output/pageago.html
```

- 打开 `output/pageago.html` 用合成数据预览（Windows 可双击 `Open-PageAgo.cmd`）。
- 在 `edge://extensions` 或 `chrome://extensions` 打开开发人员模式，「加载已解压的扩展」选择 `extension/`。建议用独立的浏览器配置测试，避免混入个人记录。

**改了 `src/` 后，请重新运行上面的构建命令，并把 `extension/` 一起提交。** CI 会检查两者是否一致；固定 `--demo-date` 是为了让产物可复现。

### 测试

```sh
python -m unittest discover -s tests -p 'test_*.py'   # 扩展打包
npm run --prefix tests test:core                        # 记录器、配色、书房、日历统计
npm ci  --prefix tests --ignore-scripts                 # 安装 jsdom（仅测试用）
npm run --prefix tests test:privacy                     # 删除与导出隐私
npm run --prefix tests test:themes                      # 主题包与社区审核
npm run --prefix tests test:browser                     # 真实 Edge 交互（仅 Windows，需安装 Edge）
```

`test:browser` 依赖本机 Microsoft Edge，CI 不运行；涉及界面交互的改动请在本机跑一遍。

### 做一套自己的 PageAgo

想换书房、加新场景或接入自己的主题服务：场景代码在 `src/daylight-*.js`、`src/theme-scenes.js`、`src/cyberpunk-rooftop.js`，图片在 `assets/daylight/`。部署自己的社区服务见 [community/README.md](community/README.md#部署共享目录)，构建时用 `--theme-service-origin https://你的域名` 指向它。

再分发 fork 时请注意：`assets/` 中的电影海报、网站图标和品牌徽标属于各自权利人，不在 MIT 许可范围内，详见 [LICENSE](LICENSE)。

### 提交

- Issue 与 PR 都是公开的。截图、日志、导出文件请只使用合成数据；PageAgo 的导出 JSON 含完整网址和标题。
- PR 说明改了什么、怎么验证的，没跑的测试也请注明。
- 故障请用 [故障报告表](https://github.com/XXXia-art/pageago/issues/new?template=bug-report.yml)。

---

## English summary

**Make a theme.** A `.pageago-theme` file is a ZIP with `manifest.json` and an `assets/` folder. Start from the [Riverline example](community/examples/riverline/riverline.pageago-theme), edit it, and load it in *Theme library → Submit* to preview. Submitting from inside the extension is the primary path: no Git, and the package is visible only to the maintainer until approved. Use the [theme submission form](https://github.com/XXXia-art/pageago/issues/new?template=theme-submission.yml) for design discussions or when your build has no community service configured. Format reference: [community/README.md](community/README.md).

**Change the code.** Edit files in `src/`, then run `python build.py --in-place --demo-date 2026-12-02` and commit the regenerated `extension/` with your change; CI verifies they match. Load `extension/` as an unpacked extension, or open `output/pageago.html` for the synthetic demo. Tests are listed above; `test:browser` needs Microsoft Edge on Windows.

**Fork your own.** Scene code lives in `src/daylight-*.js` and `src/theme-scenes.js`; host your own theme service with `community/` and build with `--theme-service-origin`. Film posters, favicons and brand logos under `assets/` are not covered by the MIT License — see [LICENSE](LICENSE).

Issues and PRs are public: use synthetic data only.
