# PageAgo 社区主题服务

作者在右下角主题库的「投稿」里选择自己的 `.pageago-theme` 作品包，在当前时间轴上预览，确认后提交。维护者批准后，其他人重新打开「社区」即可预览并安装。目录里的每个版本都有一个服务端生成的 UUID，包中的 `id` 是作者填写的作品标识。已发布的版本内容固定。作者提交修改版时需要重新审核。

**这是投稿的主路径。** 它不需要投稿者会 Git，也不需要公开自己的作品文件——只有维护者能在批准前看到待审内容。

要启用它，必须先完成两件事，缺一不可：

1. **部署目录服务**（下面的「部署共享目录」），拿到一个 HTTPS origin。
2. **用这个 origin 重新构建并上架扩展**：

   ```sh
   python build.py --in-place --theme-service-origin https://你的域名
   ```

   构建会把 origin 写进 `dashboard.html` 的 `<meta name="pageago-theme-service">`，并把 `connect-src` 放进扩展的 CSP。没有这一步，`PageAgoCommunity.configured()` 返回 `false`，投稿界面整块隐藏——仓库里提交的 `extension/` 就是这种离线构建，所以直接加载它看不到「提交审核」按钮。


## 制作自己的主题

1. 在「主题库 → 投稿」点「下载完整主题示例」，或者下载[起步主题](examples/starter/starter.pageago-theme)。它是标准 ZIP。解压后，根目录有一份 `manifest.json`，图片和声音在 `assets/`。
2. 从一个明显的改动开始。将示例中的 `timeline.points` 换成 `[[0.1,0.8],[0.35,0.8],[0.65,0.2],[0.9,0.2]]`，时间轴就会沿这四个点前进。换掉 `assets/day.png`，把时间拖到 12:00，可查看自己画的白天场景；示例的白天从 06:00 到 18:00，其余时间显示 `night.png`。
3. 选择清单和素材目录一起压缩，确保打开 ZIP 就能看见 `manifest.json`，然后在「投稿」中选文件。扩展接受 `.zip` 和 `.pageago-theme` 两种后缀。示例也提供[可编辑的工程](examples/starter/)、[打包脚本](examples/starter/pack.py)，以及重新生成占位素材的 [make_assets.py](examples/starter/make_assets.py)。
4. 预览满意后点「安装并使用」保存到本机，或勾选素材分享授权，点「提交审核」。在「本机」选中已安装的完整主题，可点「导出主题包」继续编辑；改编与再分发时请核对原作的许可。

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

作品包最大 1200 KiB，可用普通 ZIP 的存储或 Deflate 压缩。只放清单及其引用的本地素材。客户端解包后，将已校验的清单和素材作为一份 JSON 送审，最大 1536 KiB。服务端再次校验。旧版配色主题继续使用 `schemaVersion: 1` 的 JSON，最大 512 KiB。

## 在本机走一遍投稿与审核

从仓库根目录运行以下命令，需要 Python 3.10+、Node 22.13+。本机预览使用独立 SQLite，投稿只在这台电脑可见。

```sh
python build.py --output-dir output/community-preview --theme-service-origin http://127.0.0.1:8787
node community/dev.mjs --preview output/community-preview/output/pageago.html
```

在浏览器打开 `http://127.0.0.1:8787/`。投稿后可以在另一个终端列出待审作品，取出其中一个 JSON 到新文件，在主题库中查看实际效果。从作者署名、素材授权、画面内容和时间轴文字的可读性判断是否适合收录。

```sh
node community/review-local.mjs list
node community/review-local.mjs inspect <投稿UUID> review-theme.json
node community/review-local.mjs approve <投稿UUID>
# 或者退回
node community/review-local.mjs reject <投稿UUID>
```

审核命令只访问本机 `community/.local/catalog.sqlite`。两端可以用 `PAGEAGO_CATALOG_DB` 指定同一个 SQLite 文件，也可以用 `PORT` 更换预览端口并同步构建参数。运行 `node community/worker.test.mjs` 可在内存数据库验证投稿、审核、下载和分页。

## 部署共享目录

服务通过 Cloudflare Worker 接受请求，使用 D1 存储主题。需要有权管理该服务的 Cloudflare 账号和一个稳定的 HTTPS 域名。以下命令在 `community/` 内执行。复制 `wrangler.toml.example` 为 `wrangler.toml`，填入新建 D1 的数据库 UUID。如果账户中已有 Rate Limiting 绑定，请选用独立的数字 namespace ID。

```sh
npx wrangler@4 login
npx wrangler@4 d1 create pageago-themes
# 在 wrangler.toml 中填入上一步输出的 UUID 后，初始化数据库
npx wrangler@4 d1 execute pageago-themes --remote --file schema.sql
npx wrangler@4 deploy
npx wrangler@4 secret put REVIEW_TOKEN
```

在 Wrangler 的密码提示中输入密码管理器生成的高强度随机令牌（至少 32 个字符）。仅维护者持有该令牌。然后用公开服务的 HTTPS origin 作为 `--theme-service-origin` 构建 PageAgo，把含社区主题库的扩展交付给用户一次。后续审核会更新数据库目录，已安装这个版本的用户刷新目录即可看见新作品。部署细节见 [Cloudflare D1](https://developers.cloudflare.com/d1/worker-api/d1-database/) 和 [Workers Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)。

### 审核公开服务中的投稿

维护终端需要两个环境变量：`PAGEAGO_THEME_ORIGIN`（Worker 的 HTTPS origin）和 `PAGEAGO_REVIEW_TOKEN`（与 Worker 中配置的密钥相同，至少 32 字符）。然后用 `community/review-remote.mjs` 列出、取出、批准或退回。命令只访问你指定的 origin，不写任何本地文件，也不会打印令牌。

```powershell
$env:PAGEAGO_THEME_ORIGIN = 'https://themes.example.com'
$env:PAGEAGO_REVIEW_TOKEN  = '你的 32 位以上随机令牌'

node community/review-remote.mjs list                        # 待审列表
node community/review-remote.mjs inspect <UUID> review.json  # 取出完整主题，在扩展「投稿」中预览
node community/review-remote.mjs approve <UUID>              # 批准上架
node community/review-remote.mjs reject  <UUID>              # 退回并删除
```

批准前请用 `inspect` 导出的 JSON 在扩展「主题库 → 投稿」里本地预览，核对画面、时间轴文字可读性、作者署名与素材授权。批准后所有用户刷新「社区」即可看到。

> 待审队伍上限是 100 份，堆积满之后新投稿会收到「审核队列已满」。这既是防滥用，也意味着投稿需要定期处理。

| 请求 | 返回 |
| --- | --- |
| `GET /v1/themes?schemaVersion=2` | 所有兼容的已审核主题，按审核时间倒序，每页最多 100 条，继续请求时附加 `&cursor=<nextCursor>`。旧客户端省略版本时仅显示第一版格式的主题。 |
| `GET /v1/themes/<UUID>` | 此版本的完整主题 JSON |
| `POST /v1/submissions` | 以 `application/json` 提交一个主题包。成功时返回 `201`、投稿 UUID 和 `pending` |
| `GET /v1/review`、`GET /v1/review/<UUID>` | 维护者查看待审元数据或完整主题 |
| `POST /v1/review/<UUID>/approve`、`…/reject` | 维护者批准上架或删除待审投稿 |

待审主题只对维护者可见。公开端点支持跨域访问，审核端点需专用令牌。上传在每个 Cloudflare 节点按来源 IP 限流。应用数据库保存作品与审核状态，不接收浏览记录。全局最多同时接收 100 份待审作品。作者署名由投稿者填写，收录前需核对归属和再分发许可。
