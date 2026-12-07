# PageAgo 社区主题

社区主题全部运行在隔离的 `<iframe sandbox="allow-scripts">` **沙盒网页舞台**中，审核合并后由本仓库的 GitHub Actions 自动发布到官方 GitHub Pages（`https://xxxia-art.github.io/pageago/stages/`）。

- **创作不设上限**：无论是静态插画、动态 SVG、Canvas 2D 桌宠，还是 **Three.js 3D 场景、GLSL 着色器、物理粒子交互**，只要能在断网静态页面里运行，都可以投稿。
- **用户按需加载，无需重发扩展商店**：主题代码不打入浏览器扩展安装包（默认扩展 0 膨胀）；只有当用户在「主题库 → 社区」中主动启用某款主题时，才按需加载对应舞台。
- **物理隔离隐私 + 版本锁定防篡改**：沙盒不授予 `allow-same-origin`，处于独立空域渲染进程，拿不到任何 `chrome.*` 权限或本地浏览记录；主页面仅单向发送脱敏的「当前时刻」与「0–4 级活跃度」数字。所有已上线文件均经 PR 审核并锁定在官方 GitHub Pages，且强制 `connect-src 'none'` 禁止外联。

---

## 一、制作自己的社区主题

每个社区主题是 `community/stages/<你的主题ID>/` 下的一个文件夹，最少包含三份文件：`manifest.json`、`stage.html` 和 `LICENSE`（总体积不超过 **5 MiB**）。

1. **从起步模板开始**：将 [`community/examples/stage-starter/`](examples/stage-starter/) 复制为 `community/stages/<你的主题ID>/`。
   - 如果需要 Three.js，直接在 `stage.html` 中写 `<script src="../vendor/three.min.js"></script>` 即可引用官方同源部署的 Three.js（无需重复提交几百 KB 的库文件），也可在目录内放入自己的 `.js`、`.glb` 模型、图片或着色器。
   - 如果只想做纯插画主题，把 `stage.html` 里的 3D 脚本换成你自己的 `<img>` 或 `<svg>` 即可。
2. **本地实时联调**：
   ```sh
   node community/dev-stage.mjs
   python build.py --output-dir output/stage-dev --theme-registry http://127.0.0.1:8787/themes.json
   ```
   用浏览器打开 `output/stage-dev/output/pageago.html`（或加载解压扩展 `output/stage-dev/extension/`），打开「主题库 → 社区」即可一边拖动时间轴刻度一边调试你的舞台交互。

### `manifest.json` 字段说明

| 字段 | 说明 |
| --- | --- |
| `schemaVersion`、`id`、`version` | `schemaVersion` 填 `2`。`id` 使用小写字母、数字和连字符（最多 48 个字符，与目录名一致）。`version` 形如 `1.0.0`。 |
| `name`、`author` | 展示在社区列表中的作品名称与作者署名，各 1–60 个字符。 |
| `palette` | `{ "paper": "#RRGGBB", "ink": "#RRGGBB", "accent": "#RRGGBB" }`，分别控制全局底色（自动推导深浅色模式与热力图色阶）、文字色与强调色。 |
| `shape`、`font` | 标签圆角可选 `square` / `soft` / `pill`；字体可选 `system` / `serif` / `mono`。 |
| `timeline` | `points` 为 2–64 个 `[0..1, 0..1]` 归一化坐标点（可画折线、山脉、环形回路）；可选 `stroke`、`width`（1–12）、`marker`（`circle` / `square` / `diamond`）、`labelSide`（`above` / `below` / `alternate`）。 |
| `layout`（可选） | `scenePosition` 填 `before`（舞台置顶）或 `after`（舞台置底）；`sceneWidth` 填 `compact`、`wide` 或 `full`。 |
| `stage` | `{ "path": "<你的主题ID>/stage.html", "placement": "room" \| "backdrop", "aspectRatio": 2.4 }`。`room` 为独立交互画框（直接响应鼠标点击与拖拽）；`backdrop` 为铺满全屏的沉浸式背景舞台（保持主页面原生滚动，通过 `postMessage` 接收鼠标坐标）。 |

### `stage.html` 安全要求与 `postMessage` 通信协议

- **必须包含断网 CSP 标签**：
  ```html
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'">
  ```
  不得引用任何 `http://` 或 `https://` 外部资源。
- **主页面 → 舞台（`window.addEventListener('message', ...)`）**：
  - 初始化：`{ type: "pageago:init", version: 1, state }`
  - 状态更新：`{ type: "pageago:state", minute, dayProgress, period, scrubbing, activityLevel, dark, reducedMotion, palette, placement }`
    - `minute`：`0–1440`（当前刻度对应的本地分钟，如 `720` 为正午 12:00）
    - `period`：`"night" | "dawn" | "morning" | "noon" | "afternoon" | "sunset"`
    - `scrubbing`：用户是否正在拖动时间刻度
    - `activityLevel`：`0–4`（当天前台总时长粗粒度等级，不含任何网址与标题）
  - 全屏背景指针（当 `placement: "backdrop"` 时）：`{ type: "pageago:pointer", x, y, down, clicked }`（归一化 `0..1` 坐标）
- **舞台 → 主页面（`window.parent.postMessage(..., '*')`）**：
  - 首帧就绪：`{ type: "pageago:stage-ready" }`
  - 播放反馈音：`{ type: "pageago:stage-sound", cue: "select" | "dial" }`（自动遵循用户的静音设置）

---

## 二、投稿与收录步骤

1. 将作品放在 `community/stages/<id>/`（含 `manifest.json`、`stage.html`、`LICENSE` 及所需本地资源）。
2. 在 [`community/themes.json`](themes.json) 数组末尾添加一条记录：
   ```json
   {"id": "my-stage", "name": "我的主题", "author": "你的署名"}
   ```
3. 在本地运行校验脚本，确保全部通过：
   ```sh
   node community/check-registry.mjs
   ```
4. 使用[主题投稿模板](https://github.com/XXXia-art/pageago/compare?template=theme-submission.md&quick_pull=1)提交 Pull Request。CI 会自动执行格式、体积、CSP 断网头与许可证检查；维护者人工审核画面与素材授权后合并，GitHub Pages 即自动部署上线。

*(注：如果只想在本机离线自用而不公开投稿，仍可使用传统的 `.pageago-theme` ZIP 包（参考 [`examples/starter/`](examples/starter/)），在扩展的「主题库 → 导入」中直接加载。)*

---

## 三、给 Fork 开发者：配置自己的主题源与舞台域

默认构建连接本项目的 `themes.json` 与 `xxxia-art.github.io` 舞台。如果你 Fork 了本项目并开启了自己的 GitHub Pages，只需传入 `--theme-registry`（构建脚本会自动推导对应的 `<你的用户名>.github.io/<仓库>/stages/`，也可通过 `--theme-stage-base` 显式指定）：

```sh
python build.py --in-place --theme-registry https://raw.githubusercontent.com/你的用户名/你的仓库/main/community/themes.json
```

若想构建完全离线、不连接任何社区主题的版本，可传入 `--no-theme-registry`。
