# PageAgo 社区主题

社区主题库沿用 Obsidian 社区主题的做法：**作品放在作者自己的 GitHub 仓库里，本项目只维护一份清单 `themes.json`**。作者向本仓库提交一个 Pull Request，在清单里加一条指向自己仓库的记录；维护者审核后合并，用户在扩展的「主题库 → 社区」里就能看到并安装它。

没有服务器，没有数据库，也没有审核令牌——审核、讨论、修改、下架都发生在 Pull Request 里。

## 制作自己的主题

1. 在扩展里打开「主题库 → 导入」，点「下载完整主题示例」，或者直接使用仓库里的[起步主题](examples/starter/starter.pageago-theme)。它是标准 ZIP，解压后根目录有一份 `manifest.json`，图片和声音在 `assets/`。
2. 从一个明显的改动开始。将示例中的 `timeline.points` 换成 `[[0.1,0.8],[0.35,0.8],[0.65,0.2],[0.9,0.2]]`，时间轴就会沿这四个点前进。换掉 `assets/day.png`，把时间拖到 12:00，可查看自己画的白天场景；示例的白天从 06:00 到 18:00，其余时间显示 `night.png`。
3. 选择清单和素材目录一起压缩，确保打开 ZIP 就能看见 `manifest.json`。示例也提供[可编辑的工程](examples/starter/)、[打包脚本](examples/starter/pack.py)，以及重新生成占位素材的 [make_assets.py](examples/starter/make_assets.py)。
4. 在「主题库 → 导入」选择打包好的文件，在自己的时间轴上预览。满意后点「安装并使用」保存到本机。在「本机」选中已安装的完整主题，可点「导出主题包」继续编辑。

| 字段 | 可填写的内容 |
| --- | --- |
| `schemaVersion`、`id`、`version` | 完整主题的格式版本填数字 `2`。作品 ID 用小写字母、数字和连字符，例如 `river-ink`。版本用 `1.0.0` 这样的三个数字。 |
| `name`、`author` | 显示在社区卡片上的作品名称和作者署名，各最多 60 个字符。 |
| `palette` | `paper` 是背景色，`ink` 是文字色，`accent` 是强调色，均用 `#RRGGBB`。 |
| `shape`、`font` | 标签外形可选 `square`、`soft`、`pill`。字体可选 `system`、`serif`、`mono`。 |
| `timeline` | `points` 按时间顺序列出 2–64 个坐标。横纵坐标都在 0 到 1 之间，左上角为原点。可选 `stroke`（颜色）、`width`（1–12）、`marker`（`circle` / `diamond` / `square`）、`labelSide`（`above` / `below` / `alternate`）。可见时间均匀映射到路线的实际长度。 |
| `layout`（可选） | `scenePosition` 填 `before` 或 `after`，把场景放在时间轴前或后。`sceneWidth` 填 `compact` 或 `wide`。 |
| `scenes`（可选） | 最多 12 个按分钟递增的 `{ "minute": 0, "image": "assets/night.png" }`。第一项从 00:00 开始。图片支持 PNG、JPEG、WebP，每张最多 256 KiB、最长边 2048 像素。省略时沿用书房。 |
| `sounds`（可选） | `dial` 对应拨动刻度，`select` 对应选中反馈。文件放在 `assets/`，使用 PCM WAV，单段最多 1.5 秒、128 KiB。音效沿用用户的声音偏好。 |

作品包最大 1200 KiB，可用普通 ZIP 的存储或 Deflate 压缩。只放清单及其引用的本地素材。解包后的完整主题最大 1536 KiB。旧版配色主题继续使用 `schemaVersion: 1` 的 JSON，最大 512 KiB。

## 收录到社区

1. **准备一个公开的 GitHub 仓库**，默认分支的**根目录**放：
   - `theme.pageago-theme`：上面打包出来的主题包，文件名固定；
   - `LICENSE`：许可证，说明他人可以如何使用你的素材（也接受 `LICENSE.md`、`LICENSE.txt`、`COPYING`）；
   - 一份 README，写明第三方素材的来源。
2. **Fork 本仓库**，在 `community/themes.json` 的数组末尾加一条记录：

   ```json
   {"id": "my-theme", "name": "我的主题", "author": "你的署名", "repo": "你的用户名/你的仓库"}
   ```

   `id`、`name`、`author` 必须与主题包里 `manifest.json` 的同名字段**完全一致**。`id` 用小写字母、数字和连字符，最多 48 个字符，不能与清单中已有的重复；一个仓库只放一个主题。
3. **在本地检查**，通过后再提交：

   ```sh
   node community/check-registry.mjs
   ```

   它会读取你仓库里的主题包，用与扩展安装时相同的校验器检查，并确认许可证文件存在。
4. **开 Pull Request**，使用[主题投稿模板](https://github.com/XXXia-art/pageago/compare?template=theme-submission.md&quick_pull=1)。CI 会自动重复上面的检查。

## 审核做什么

自动检查只确认格式、体积和许可证文件是否存在，**画面是否合适、署名是否冒用、素材是否有权使用，由维护者人工判断**。审核时可以把作者仓库里的 `theme.pageago-theme` 下载下来，在「主题库 → 导入」里预览。建议使用独立的浏览器配置，不要在存有真实浏览记录的配置里打开陌生人的作品。

审核通过即合并 Pull Request。

## 更新与下架

- **更新**：作者在自己的仓库里更新 `theme.pageago-theme` 即可，**不需要再提交 Pull Request**。用户之后预览或安装这个主题时拿到的是仓库默认分支上的最新版本；已经安装到本机的副本不会自动更新，需要重新安装。这与 Obsidian 的社区主题一致。
- **更新的代价**：清单只指向仓库，不固定内容，所以审核通过后作者可以修改主题。扩展每次载入都会重新校验格式和体积，但画面内容是否合适，只能靠事后发现。发现问题时，提交 Pull Request 删掉那条记录即可下架。
- **改名或换仓库**：提交 Pull Request 修改对应记录。`id` 一经收录就不要更改，用户本机已安装的副本以它为键。

## 隐私

只有当用户打开「主题库 → 社区」或预览、安装社区主题时，扩展才会向 `raw.githubusercontent.com` 发出请求，用来读取 `themes.json` 和作者仓库里的主题包。请求不携带 Cookie，不发送任何浏览记录。记录与显示时间轴本身不联网。

## 给 fork 的开发者：自己的主题清单

构建时用 `--theme-registry` 指向你自己的清单，扩展就会读取你的清单、而不是本项目的：

```sh
python build.py --in-place --theme-registry https://raw.githubusercontent.com/你的用户名/你的仓库/main/community/themes.json
```

该地址必须位于 `raw.githubusercontent.com`，并以 `.json` 结尾；构建只放行这一个主机，扩展的内容安全策略里的 `connect-src` 也只含它。本机调试可以用 `http://127.0.0.1:端口/路径.json`，由你自己的静态服务器按 `/<用户名>/<仓库>/HEAD/theme.pageago-theme` 的路径提供文件。默认构建连接本项目的清单；若想构建完全离线、不连接社区主题库的版本，可传入 `--no-theme-registry`。
