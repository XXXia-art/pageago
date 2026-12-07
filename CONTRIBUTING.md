# 参与 PageAgo · Contributing

[English summary](#english-summary)

PageAgo 欢迎两类参与：**投稿社区主题**（在隔离沙盒舞台中创作插画、Canvas 动画或 Three.js 3D 交互场景，通过 Pull Request 收录并自动部署），以及**改造扩展源码**（修 bug，或 fork 出属于自己的一套 PageAgo）。

## 一、制作并投稿社区主题

社区主题位于 `community/stages/<你的主题ID>/`，运行在 `<iframe sandbox="allow-scripts">` 隔离舞台中，既可以放分时插画，也可以使用 Canvas、WebGL 或 Three.js 编写任意视觉与交互逻辑（主页面仅单向发送脱敏时刻与活跃度等级数字）。

1. 复制示例 [`community/examples/stage-starter/`](community/examples/stage-starter/) 到 `community/stages/<你的主题ID>/`，修改 `manifest.json`（配色、字体、时间轴路径）与 `stage.html`（画面与交互），并附上 `LICENSE`。
2. 运行 `node community/dev-stage.mjs` 与 `python build.py --output-dir output/stage-dev --theme-registry http://127.0.0.1:8787/themes.json`，在本地时间轴上实时拖动预览。通信协议与字段说明见 [community/README.md](community/README.md)。
3. 在 [`community/themes.json`](community/themes.json) 末尾添加 `{"id", "name", "author"}` 记录，运行 `node community/check-registry.mjs` 自检通过后，用[主题投稿模板](https://github.com/XXXia-art/pageago/compare?template=theme-submission.md&quick_pull=1)提交 Pull Request。合并后 GitHub Pages 自动上线，所有用户可按需启用，无需重新打包发布扩展。

*(若仅在本机离线自用，也可在扩展「主题库 → 导入」中加载 `.pageago-theme` 本地包，示例见 [`community/examples/starter/`](community/examples/starter/)。)*

主题包和 PR 都是公开的。预览请使用内置合成示例，不要附真实浏览记录。图片、字体等素材需要你本人拥有或有权再分发；第三方素材请在你仓库的 README 里写明来源。

## 二、改造代码

### 目录

```
src/         源码。时间轴、书房场景、主题库，以及扩展的 manifest.json、worker.js、recorder-core.mjs
extension/   由 build.py 从 src/ 生成，可直接「加载已解压的扩展」。不要手改
assets/      站点图标、书房场景图、字体、品牌图
vendor/      固定版本的 three.js 与 tldts（离线打包，不走 CDN）
community/   社区主题清单 themes.json、清单检查脚本与示例主题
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

想换书房、加新场景或接入自己的主题清单：场景代码在 `src/daylight-*.js`、`src/theme-scenes.js`、`src/cyberpunk-rooftop.js`，图片在 `assets/daylight/`。自己的主题清单见 [community/README.md](community/README.md#给-fork-的开发者自己的主题清单)，构建时用 `--theme-registry` 指向它。

再分发 fork 时请注意：`assets/` 中的电影海报、网站图标和品牌徽标属于各自权利人，不在 MIT 许可范围内，详见 [LICENSE](LICENSE)。

### 提交

- Issue 与 PR 都是公开的。截图、日志、导出文件请只使用合成数据；PageAgo 的导出 JSON 含完整网址和标题。
- PR 说明改了什么、怎么验证的，没跑的测试也请注明。
- 故障请用 [故障报告表](https://github.com/XXXia-art/pageago/issues/new?template=bug-report.yml)。

---

## English summary

**Make a theme.** Community themes live in `community/stages/<id>/` and run on demand inside an isolated `<iframe sandbox="allow-scripts">` stage — supporting everything from static artwork to Canvas, WebGL shaders and Three.js 3D scenes (receiving only anonymized time-of-day and coarse activity signals). Copy [`community/examples/stage-starter/`](community/examples/stage-starter/) to `community/stages/<id>/`, include a `LICENSE`, add `{"id", "name", "author"}` to `community/themes.json`, run `node community/check-registry.mjs`, and open a [pull request](https://github.com/XXXia-art/pageago/compare?template=theme-submission.md&quick_pull=1). Merged themes deploy automatically via GitHub Pages without rebuilding the extension. Full SDK & local preview guide: [community/README.md](community/README.md).

**Change the code.** Edit files in `src/`, then run `python build.py --in-place --demo-date 2026-12-02` and commit the regenerated `extension/` with your change; CI verifies they match. Load `extension/` as an unpacked extension, or open `output/pageago.html` for the synthetic demo. Tests are listed above; `test:browser` needs Microsoft Edge on Windows.

**Fork your own.** Scene code lives in `src/daylight-*.js` and `src/theme-scenes.js`; keep your own `themes.json` and build with `--theme-registry`. Film posters, favicons and brand logos under `assets/` are not covered by the MIT License — see [LICENSE](LICENSE).

Issues and PRs are public: use synthetic data only.
