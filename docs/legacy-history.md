# PageAgo 旧版访问点时间轴

旧版演示是一份可独立打开的离线网页。图中每个点表示浏览器记下的一次访问。要记录网页实际处于前台的时段，请使用现行 PageAgo 扩展。[现行扩展安装指南](../README.md#安装指南)

下载并解压项目后，双击 `docs/legacy/visit-timeline.html` 即可查看 8 个网站、11 个网页的 27 次合成访问。用“导入”可以载入已有的访问记录 JSON，也可以用“保存”把当前数据另存为独立网页。[访问点时间轴演示](legacy/visit-timeline.html) · [示例数据](../examples/demo_history.json)

## 已归档的历史导出与网页生成工具

两个 Python 脚本一同归档在 `2d4f126`。一个负责从本机 Edge 导出当天的访问记录，另一个用导出的 JSON 生成离线网页。[历史导出器源码](https://github.com/XXXia-art/pageago/blob/2d4f126a98b7a6acef4e6f67daf1e55e0f89853b/edge_history_today.py) · [时间轴生成器源码](https://github.com/XXXia-art/pageago/blob/2d4f126a98b7a6acef4e6f67daf1e55e0f89853b/generate_timeline.py)

要运行这两个工具，请下载并解压固定版本的完整项目，其中包含生成器需要的模板、样式和本地图标。[下载工具归档 ZIP](https://github.com/XXXia-art/pageago/archive/2d4f126a98b7a6acef4e6f67daf1e55e0f89853b.zip)

在**解压后的归档根目录**运行下面的命令，可用合成示例重新生成 `output/visit-demo.html`。

```powershell
python generate_timeline.py --input examples/demo_history.json --output output/visit-demo.html
```

要使用自己的当天记录，在 Windows 上从**同一归档根目录**依次运行以下命令，再打开 `output/edge_history_timeline.html`。关于 Edge 数据库锁定、导出范围和命令参数，见[归档版使用说明](https://github.com/XXXia-art/pageago/blob/2d4f126a98b7a6acef4e6f67daf1e55e0f89853b/docs/legacy-history.md#单独导出历史记录)。

```powershell
python edge_history_today.py
python generate_timeline.py --input output/edge_history_today.json
```

## 已归档的活动区间原型

这个早期原型按网站分组，把每个网页的连续活动区间画成横条。源文件和配套浏览器测试一同保存在归档前的版本中。[原型源码](https://github.com/XXXia-art/pageago/tree/d18e09ad95aa91bcb431c1bcd540bcf2ba39dbf2/prototypes/activity-timeline) · [配套测试](https://github.com/XXXia-art/pageago/blob/d18e09ad95aa91bcb431c1bcd540bcf2ba39dbf2/tests/activity_timeline_test.mjs)

要重看这个原型，请下载并解压[完整归档快照](https://github.com/XXXia-art/pageago/archive/d18e09ad95aa91bcb431c1bcd540bcf2ba39dbf2.zip)。在**快照根目录**运行 `python prototypes/activity-timeline/build.py`，再用浏览器打开生成的 `activity.html`。默认使用合成记录。要体验现行 PageAgo，请按[项目首页的安装与离线演示说明](../README.md#安装指南)操作。

## 功能

- **甘特图优先。** 画布铺满页面剩余空间，顶部搜索支持标题、网址和域名；用 `/` 或 Ctrl/Cmd+K 聚焦，Esc 清空。
- **本机完成。** 不读取 Cookie、密码或网页正文，不调用外部模型 API。离线网页没有字体、统计或 favicon 网络请求。
- **诚实对待时间。** 菱形是访问，横条是首末跨度。没有前台、焦点和空闲信号时，活动时长与学习时长都保留为未知。

视觉参考[用户主页](https://xxxia-art.github.io/)的暖纸色、衬线品牌字和细边框，布局参考 [Linear Timeline](https://linear.app/docs/timeline) 的连续画布与紧凑操作。去除侧栏、大标题、小时柱图和装饰文案；设计对比与实测见[设计记录](../docs/design-reference.md)。
站点行使用随 PageAgo 打包的 16 个网站图标。打开网页时从本地读取，其他站点使用中性占位。[图标来源](../prototypes/trace-next/assets/site-icon-sources.md)
个人输出、浏览器测试数据和缓存由 `.gitignore` 排除；可用于展示的文件只包含明确标注的合成示例。

## 离线网页时间轴（甘特图）

演示的数据、图标和样式都嵌入同一份 HTML，支持离线搜索、导入和保存。

- 时间轴固定从本地 **06:00 到 24:00**，访问次数、首末跨度、搜索和详情都按这个窗口统计；06:00 前的原始记录仍保留，保存网页也不会删除。
- 快照尚未覆盖的时间用浅斜纹标出，与“范围内没有访问点”区分；依据导出声明的覆盖时间，不依据最后一次访问。完整日记录不额外着色。
- 横轴为时间，默认每个原网页/配置文件一行，直接显示网页标题；工具栏“网页 / 网站”切换可查看站点概览，完整保留所有访问点及配置文件证据。
- 点击站名先看按网页折叠的清单，以首次访问时间和次数区分相似标题，展开查看重复访问；也可切换到“访问”按时间查看。点击菱形直接打开该次访问的证据，便于从一天总览逐层找到具体网页。
- 浅色甘特画布中，站点图标放在横条左侧，网页视图上方显示页面标题，网站概览只显示简短站点名（如 arXiv、GitHub），随首个访问时间定位；没有固定网页表格列。完整标题、脱敏链接、次数、配置文件和精确时间可在点击后的详情中查看。
- 菱形表示每次真实访问；浅色虚线边框横条连接首次至末次访问，**仅表示访问跨度，不是持续活动区间**。单次访问不画横条。
- 搜索标题、网址和域名；可组合关键词，如 `GitHub 文档`，顺序不限，同一网页需同时匹配所有词。支持固定 06:00–24:00 时间轴的缩放和访问详情。“显示”菜单提供网站/网页分组、排序、配置文件和跨度开关。
- 放大后搜索会将画布外的命中访问移入可视区，保留倍率和输入焦点；清空或按 Esc 返回搜索前的阅读位置。
- 搜索命中词在预览和详情中以浅暖色强调，便于从长标题、同站点网页清单和链接中定位内容。
- 点击站名旁的小箭头，在甘特图内展开该站点的网页；子行显示网页标题，点击可查看记录。折叠后恢复网站概览，访问点始终保留且不重复。
- 悬浮或键盘聚焦横条查看首末访问时间，点击打开记录；时间尺随指针显示本地时间参考线，便于对齐阅读。
- 悬浮访问点可预览完整标题与秒级时间；密集访问保留所有记录，支持左右方向键逐次查看、Home/End 跳到该行首末访问、Enter 打开详情。
- `+ / −` 缩放时保持正在看的时间；Ctrl/Cmd + 滚轮以指针定位，双击刻度放大，点击倍率还原。横向滚动时站名保持可见，原始访问坐标不动。
- 手机打开时也能看到完整的 06:00–24:00 总览；点击 `+` 放大查看密集访问，点击倍率回到全天。时间字保持 18px，通过减少刻度避免拥挤。
- 可在页面中离线导入其他原始或已分类 JSON，并保存为新的独立网页。
- 展示的日期来自导出文件，不会将历史快照误标成今天。

## 验证离线演示

运行 `node tests/browser_timeline_test.mjs` 会用本机 Chrome 打开合成数据演示。
可通过 `TIMELINE_TEST_BROWSER` 指定 Chromium 系浏览器路径，或用 `TIMELINE_TEST_DOCUMENT` 指定另一份生成的 HTML。测试使用独立临时浏览器配置，
不会连接或结束正在运行的用户浏览器。

大量网页检查可在运行浏览器测试前设置 `$env:TIMELINE_TEST_STRESS='1'`。
它使用 1,200 个合成网页、4,800 次访问检查网站折叠、网页展开、搜索及完整事件 ID，
并把本机操作耗时写到 `output/*_stress.json`；不读取新的浏览记录。

本轮公开设计参考、三轮交互复查和修正记录见[迭代记录](../docs/design-iteration.md)。
