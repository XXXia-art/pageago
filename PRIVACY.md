# PageAgo 隐私政策

适用于 PageAgo 0.1.1 默认扩展包。更新于 2026 年 12 月 2 日。

**浏览记录保存在你当前的浏览器配置中。** 安装后默认暂停。只有在 PageAgo 的「设置」中点击「开始记录」，扩展才开始为以后的访问生成时间轴。

## 记录哪些信息

当普通浏览器窗口位于前台时，PageAgo 读取当前标签页的 HTTP(S) 网址、网页标题和域名，保存访问区间的起止时间，用于找回网页和统计前台使用时长。网址包含查询参数和片段，其中可能带有私人信息。网址中单独的用户名和密码字段会被移除。

窗口焦点、最小化状态及系统报告的空闲或锁屏状态用于判断何时计时。扩展不会读取按键内容、网页正文、表单、Cookie 或安装前的浏览历史。无痕窗口、后台标签页及浏览器内部页面不在记录范围内。

## 保存和分享

记录、主题和偏好保存在本机。此版本没有账户、云同步或遥测。PageAgo 不会将浏览记录发送给开发者、广告商或其他第三方，也不会出售这些记录。网站图标取自浏览器本机缓存或扩展附带的素材。点击记录中的网址会让浏览器打开你选中的网站。

记录与显示时间轴不联网。如果你使用的版本带有社区主题库，只有在你打开「主题库 → 社区」或预览、安装社区主题时，扩展才会向 GitHub 的 `raw.githubusercontent.com` 请求主题清单和主题包；如果你主动启用了交互沙盒舞台类主题，隔离的 `<iframe sandbox="allow-scripts">` 会从官方 GitHub Pages（`xxxia-art.github.io`）加载该舞台的静态页面，并仅接收脱敏的时刻与活跃度等级数字。所有请求均不含 Cookie，也不含任何浏览记录，但 GitHub 会看到你的 IP 地址和请求的文件。

## 你的控制选项

- **查看与暂停**。从工具栏打开 PageAgo 即可查看时间轴。在右下角「设置」中可以随时暂停记录。已有记录继续保留，达到约 8 MiB 的容量阈值时也会暂停。
- **删除**。网页详情可以删除一次访问，或删除该网址当天的全部访问。「设置 → 清空本机记录」会清除浏览记录并暂停采集。卸载扩展也会移除它在该浏览器配置中的本地数据。
- **导入与导出**。「设置 → 导出」可以按一天或连续日期将记录保存为 JSON，其中包含完整网址和标题。导出的文件由你管理，清空扩展不会删除这些文件。导入的 JSON 仅在当前页面内存中查看。

如有隐私问题，可在项目公开讨论区联系维护者。公开提问时请省略个人网址、标题和导出文件。[联系 PageAgo](https://github.com/XXXia-art/pageago/issues)

## English

This policy covers the default PageAgo 0.1.1 extension package. Last updated December 2, 2026.

**Your timeline stays in your browser profile.** Recording is off at installation. When you choose **设置 → 开始记录** (Settings → Start recording), PageAgo begins recording future visits. For the active HTTP(S) tab in a focused, normal window, it stores the URL, title, domain and the start and end times of activity. It uses these records to help you find a page again and estimate foreground time. Full URLs include queries and fragments, which may contain private information. Username and password components are removed from URLs.

Window focus, minimized state and the system’s idle or lock state determine when time is counted. PageAgo excludes private windows, background tabs and internal browser pages. It does not read keystrokes, page contents, forms, cookies or earlier browser history.

Records, themes and preferences are stored locally. This package has no accounts, cloud sync or telemetry. PageAgo does not send browsing records to its developers, advertisers or other third parties, or sell them. Site icons come from bundled assets or the browser’s local cache. Selecting a recorded link opens that website in your browser.

Recording and viewing the timeline make no network requests. If your build includes the community theme library, the extension contacts GitHub's `raw.githubusercontent.com` only when you open *Theme library → Community*, or preview or install a community theme, to read the theme list and package; if you activate an interactive web-stage theme, a sandboxed `<iframe sandbox="allow-scripts">` loads that reviewed static stage from the project's GitHub Pages (`xxxia-art.github.io`) and receives only anonymized time-of-day and coarse activity-tier numbers. Requests carry no cookies and no browsing records, but GitHub can see your IP address and the files requested.

Use the toolbar to view your timeline and Settings to pause recording. Existing records are retained when paused. Recording also pauses near the 8 MiB limit. In page details you can delete one interval or that URL’s visits on a selected day. Clearing all records in Settings pauses the recorder. Uninstalling the extension removes its local data from that profile.

You can export one day or a range of dates as a JSON file with full URLs and titles. You control those files separately, including deleting them. Imported JSON is viewed in the current page’s memory. For privacy questions, contact the maintainers through the project’s public issue tracker. Please omit personal URLs, titles and exports from public messages. [Contact PageAgo](https://github.com/XXXia-art/pageago/issues)
