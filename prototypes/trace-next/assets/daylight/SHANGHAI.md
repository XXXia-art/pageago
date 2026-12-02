# PageAgo 公寓书房

时间轴下方是一间固定机位的公寓。豆包坐在电脑前打字，床边放着篮球和滑板。拖动时间刻度，可以在同一幅画里看见窗外天色、楼灯、布帘和室内光线随所选时刻变化。[书房渲染](../../daylight-room.js)

构建脚本将以下 WebP 嵌入离线页和扩展包。[构建入口](../../build.py)

| 文件 | 用途 |
| --- | --- |
| [apartment-day.webp](apartment-day.webp) | 固定机位的日间底图，包含床、窗景、琴、书架、书桌、人物、海报、徽章、篮球和滑板。 |
| [apartment-floor.webp](apartment-floor.webp) | 按原画尺寸对齐的地板补图，保留木纹、地毯和家具脚下的接触阴影，供不同时刻的光源共用。 |
| [apartment-window.webp](apartment-window.webp) | 用原图作参考补出的窗框、江景和两侧墙面，供布帘自由开合。 |
| [curtain-linen.webp](curtain-linen.webp) | 浅色亚麻的织纹、软褶和下摆细节。根据所选时刻计算布料颜色和透光度。 |
| [apartment-badges.webp](apartment-badges.webp) | 右墙的木框、软木和 20 枚兴趣徽章。徽面使用个人主页的原始图案，整块展示板随室内光照变化。 |
| [shanghai-cat.webp](shanghai-cat.webp) | 橘猫的六格透明图集，按选中时刻取姿势并放在房间的对应位置。 |

日间的直射光透过窗户落到地板上，太阳的方向决定光斑的位置、进深和家具的投影。18:20 后直射光消失，台灯照亮桌面，屏幕的冷光映在手和脸上，楼灯透过合拢的帘布。时间轴拖动和独立预览播放时，光照使用连续时间。[窗光与投影](../../daylight-sun.js) · [布帘](../../daylight-curtains.js)

停在某一刻时，书房保留该时刻的光线，只更新双手敲键的小片画面。手指沿用原画，在按键之间有短暂停顿。启用系统的减弱动态效果偏好时，双手保持静止。[打字动作](../../daylight-typing.js)

在仓库根目录运行 `python prototypes/trace-next/experiments/build-study-film.py`，打开生成的 `output/study-motion/one-day.html`，即可单独查看这间书房一天里的光线，或拖到某个时刻细看。[预览构建脚本](../../experiments/build-study-film.py)

## 书和徽章

个人网站的兴趣栏列有《百年孤独》《天使的愤怒》《萤火虫小巷》和《人间失格》。架子上另选马尔克斯的《霍乱时期的爱情》作相关读物。《百年孤独》的正面封面取自个人网站，书脊标题随底图排入书架。[个人网站的兴趣栏](https://xxxia-art.github.io/#interests) · [个人网站书封](https://xxxia-art.github.io/assets/interests/books/100-years-solitude.jpg)

右墙采用个人主页「Things I Like」的 20 枚图案。上排是东南大学国旗护卫队、GitHub、VS Code、Obsidian、ChatGPT、Claude 和 Codex。中排是 Edge、飞书、Kimi、MiMo、Clash Verge 和 ROG。下排是 Apple Music、哔哩哔哩、BIGBANG、EXO、adidas、COROS 和 VALORANT。顾及小尺寸显示，分为错开半枚的三排。Edge 图标原文件署名 SVGStack。[个人主页徽章墙](https://xxxia-art.github.io/#badge-wall) · [主页图案清单](https://xxxia-art.github.io/data/site-content.js) · [Edge 图标原文件](https://xxxia-art.github.io/assets/badges/edge.svg) · [SVGStack](https://svgstack.com/)

木框与空白底托通过内置 ImageGen 参照既有书房绘制。制作提示为「正视、横向约 2:1 的胡桃木细框与蜂蜜色软木；三排错列，7、6、7 枚暖象牙色哑光珐琅底托；窗光从左上照入；透明背景」。徽面以个人主页图标单独合成，展示板随书房打包，可离线显示。

## 电影海报与发布

床头和左窗之间的墙面按用户提供的小红书实拍图排成六列，列宽随海报数量变化，中央两列最长。纸张按原始比例贴墙，相邻海报间露出窄缝。墙上一共 19 部 2024–2026 年影片，每部各一张。

以下按墙面从左到右、每列从上到下列出。链接指向实际取图的片方、发行方或院线；小红书公开搜索未能核实具体笔记。

| 列 | 影片及海报来源 |
| --- | --- |
| 1 | [《超人》](https://www.warnerbros.com/movies/superman) · [《南京照相馆》](https://www.eventcinemas.co.nz/Movie/Dead-To-Rights) |
| 2 | [《猫猫的奇幻漂流》](https://www.janusfilms.com/films/2235) · [《罪人》](https://www.warnerbros.com/movies/sinners) · [《寒战1994》](https://www.eventcinemas.co.nz/Movie/Cold-War-1994) |
| 3 | [《碟中谍8：最终清算》](https://www.paramount.com/movies/mission-impossible-the-final-reckoning) · [《F1：狂飙飞车》](https://www.warnerbros.com/movies/f1) · [《长安的荔枝》](https://cmc-pictures.com/the-lychee-road/) · [《链锯人 剧场版：蕾塞篇》](https://www.sonypictures.com/movies/chainsawmanthemovierezearc) |
| 4 | [《罗小黑战记2》](https://gkids.com/films/the-legend-of-hei-2/) · [《飞驰人生3》](https://www.eventcinemas.co.nz/Movie/Pegasus-3) · [《神奇四侠：初露锋芒》](https://movies.disney.com/the-fantastic-four-first-steps) · [《哪吒之魔童闹海》](https://a24films.com/films/ne-zha-2) |
| 5 | [《浪浪山小妖怪》](https://cmc-pictures.com/nobody/) · [《镖人：风起大漠》](https://wellgousa.com/films/blades-of-the-guardians) · [《疯狂动物城2》](https://movies.disney.com/zootopia-2) |
| 6 | [《一战再战》](https://www.warnerbros.com/movies/one-battle-after-another) · [《鬼灭之刃：无限城篇》](https://demonslayer-anime.com/infinitycastle/) · [《荒野机器人》](https://www.universalpicturesathome.com/movies/the-wild-robot) |

海报的公开再分发授权尚待确认。公开分发含第三方海报、书封或徽标的场景前，请核对相应使用权。署名和来源链接用于追溯素材。
