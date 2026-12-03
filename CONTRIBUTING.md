# 贡献 PageAgo · Contributing to PageAgo

[English](#english)

想改时间轴？从 [prototypes/trace-next](prototypes/trace-next/) 下的 `index.template.html`、`dashboard.css` 和 `dashboard.js` 开始。想改计时行为？[extension](prototypes/trace-next/extension/) 里的 `worker.js` 监听浏览器事件，`recorder-core.mjs` 负责判断和累计活动区间，`manifest.json` 声明扩展权限。

改好源文件后，运行 [Local checks](#local-checks) 中的两条命令。默认验证构建写入独立的 `output/contribution-review`，保留工作区现有生成文件。打开 `output/contribution-review/output/pageago.html`，就能用合成记录试改动；ZIP 位于 `output/contribution-review/output/pageago-extension.zip`。要测试记录器，请在独立的 Edge 或 Chrome 测试配置中加载 `output/contribution-review/prototypes/trace-next/extension`。

提交界面改动时，可附同一时段的前后截图。报告问题时，请写明浏览器、系统、复现步骤和预期结果。公开的截图及导出文件请使用合成数据。投稿主题可直接填写[主题投稿表](https://github.com/XXXia-art/pageago/issues/new?template=theme-submission.yml)，以主题名作为标题，附示例记录截图或演示链接，源码链接可选。

主题投稿同样会公开截图、附件及演示或源码链接。请用内置合成记录制作预览并检查链接目标；不能公开作品时可先描述设计。表单提供可选的素材来源与授权说明，不确定的授权请标为待核实，由维护者决定收录和再分发。

Theme submissions also expose screenshots, attachments, and demo or source links publicly. Use built-in synthetic records for previews and review linked content; describe the design if you cannot share it publicly. The form accepts optional asset sources and permissions. Mark uncertain permissions as unverified for maintainer review before inclusion or redistribution.

## 故障反馈 · Report a bug

故障反馈请使用[故障报告表](https://github.com/XXXia-art/pageago/issues/new?template=bug-report.yml)。优先在本地离线演示中使用内置合成记录复现，填写版本、环境、数据来源、步骤和预期/实际结果；仅本机记录出现的问题也可报告，但不要上传真实导出、History 数据库或包含私人网址和标题的截图、日志。表单内容会公开。

Use the [bug report form](https://github.com/XXXia-art/pageago/issues/new?template=bug-report.yml) for defects. Prefer the local offline demo with built-in synthetic data and include version, environment, data source, steps, and expected/actual results. Issues limited to local records are welcome too, without real exports, History databases, or screenshots/logs containing private URLs and titles. Reports are public.

## Local checks

CI 在 Ubuntu 24.04 与 Windows Server 2025 上执行相同的测试及构建步骤，一个平台失败时另一个继续运行。Python 步骤启用 UTF-8；本机 Windows 复核时可使用 `python -X utf8`。两平台通过只验证 CI 覆盖的合成场景，实际 Edge / Chrome 安装仍需独立验收。

CI runs the same tests and build steps on Ubuntu 24.04 and Windows Server 2025; a failure on one platform does not cancel the other. Python steps enable UTF-8; for local Windows checks, use `python -X utf8`. Passing both jobs verifies their synthetic scenarios; Edge / Chrome installation still needs separate validation.

提交 PR 时请使用仓库的默认模板，说明具体问题、合成复现步骤与实际验证结果，未执行的检查也请注明。检查差异、附件和链接，确保没有真实浏览记录或私人网址、标题；新增第三方素材时说明来源与授权状态，不确定的交维护者决定。

When opening a PR, use the repository's default template to describe the problem, synthetic reproduction steps, and actual validation results, including checks not run. Review the diff, attachments, and links for real browsing records or private URLs/titles. For new third-party assets, give sources and permission status; leave uncertain permissions for maintainer review.

PageAgo 导出的 JSON 含完整网址和标题。请把个人导出保存在仓库外；Git 已忽略各目录下的 `pageago-YYYY-MM-DD*.json`（包括示例及重名下载副本），防止批量暂存时误提交。此规则不保护改成其他名字、已跟踪或强制添加的文件。需要提交复现数据时，请从内置示例生成合成数据，审阅内容后使用明确的测试文件名；不要强制添加个人导出。

PageAgo JSON exports contain full URLs and titles. Keep personal exports outside the repository. Git ignores `pageago-YYYY-MM-DD*.json` in any directory, including demo exports and duplicate downloads, to prevent accidental bulk staging. This does not protect files renamed to other patterns, already tracked files, or forced additions. For a committed reproduction fixture, generate synthetic data from the built-in demo, review its contents, and use an explicit test fixture name. Never force-add personal exports.

本地调试日志也可能含私人网址和标题；Git 默认忽略所有目录的 `*.log` 和 `*.log.*`（包括轮转日志）。改名、已跟踪和强制添加的文件不受此保护，忽略规则也不会清理文件或已有提交。请勿附上真实日志；需要复现信息时，用合成数据重新运行，将审阅过的最小结果写入问题描述或 Markdown 文件。

Local diagnostic logs can also contain private URLs and titles. Git ignores `*.log` and `*.log.*` in any directory, including rotated logs. Renamed, already tracked, or force-added files are not protected; ignore rules do not erase files or existing commits. Do not attach real logs. Reproduce with synthetic data and put the reviewed minimal results in the issue description or a Markdown file.

SQLite 的 WAL 和回滚日志也可能保存网址与标题，即使数据库主文件已忽略也不能公开。Git 同时忽略 `*.db`、`*.sqlite`、`*.sqlite3` 及各自的 `-wal`、`-shm`、`-journal` 伴随文件；浏览器的 `History` 及同名伴随文件已有独立规则。请将真实数据库及伴随文件留在仓库外，不要作为故障附件上传；改名、已跟踪和强制添加仍不受保护。

SQLite WAL and rollback journals can retain URLs and titles even when the main database is ignored. Git ignores `*.db`, `*.sqlite`, `*.sqlite3` and their `-wal`, `-shm`, and `-journal` sidecars; browser `History` files and their sidecars have separate rules. Keep real databases and sidecars outside the repository and out of issue attachments. Renamed, already tracked, and force-added files remain unprotected.

在仓库根目录执行，使用 Python 3.10+ 和 Node.js 25.4.0（与 CI 相同）。构建和下面的测试只依赖标准库，与 CI 的 Node 检查范围一致；`test:core` 无需先安装 npm 依赖。

Run from the repository root with Python 3.10+ and Node.js 25.4.0 (matching CI). The build and tests below use only the standard libraries and match the Node checks in CI; `test:core` needs no npm dependency installation.

```sh
python prototypes/trace-next/build.py --output-dir output/contribution-review --demo-date 2026-12-02
npm run --prefix prototypes/trace-next/tests test:core
```

如果系统上的 Python 3 命令是 `python3`，请用它替换 `python`。 / On systems where Python 3 is named `python3`, use that command instead.

`test:core` 与 DOM 回归一样使用 `--test-isolation=none`，在一个 Node 进程内运行明确列出的七组检查，避免受限环境中的测试子进程 `spawn EPERM`。测试共享进程，新增测试需清理模拟与全局状态；断言失败仍以非零状态退出。

Like the DOM regressions, `test:core` uses `--test-isolation=none` to run the seven explicitly listed suites in one Node process, avoiding test-child-process `spawn EPERM` in restricted environments. Tests share a process, so new tests must clean up mocks and global state; assertion failures still return a nonzero exit status.

记录器检查使用内存中的合成记录，覆盖消息来源与权限、写入失败和容量上限、前台事件归属，以及局部删除与撤销。修改默认书房后，请在离线预览中来回拨动刻度，确认回到同一分钟时光线一致。停住刻度，豆包应继续坐在电脑前打字。开启系统的减弱动态效果后，双手应保持静止。DOM 与真实浏览器交互测试需另行准备依赖。

Recorder checks use synthetic records in memory to cover message senders and permissions, failed writes and storage limits, foreground event attribution, and scoped deletion and undo. After editing the default study, scrub the dial in both directions in the offline preview. Returning to the same minute should restore the same light. The character should keep typing at the desk when the dial stops and sit still when reduced motion is enabled. DOM and real-browser interaction tests require separate dependencies.

修改统计或主题中的概览、热力图后，还请运行下面两组标准库检查（CI 同样执行）。它们用合成记录覆盖跨午夜、重叠并集、跨年、闰年及纽约夏令时的 23/25 小时日界；在当前 Node 进程中临时切换时区，结束后恢复，不需要启动浏览器或子进程。

After changing statistics or a theme's overview or heatmap, also run these standard-library checks (included in CI). Synthetic records cover midnight boundaries, overlapping intervals, year boundaries, leap years, and New York's 23/25-hour DST days. They temporarily switch the current Node process's timezone and restore it afterward, without launching a browser or child process.

```sh
node prototypes/trace-next/tests/circular-stats-core.test.mjs
node prototypes/trace-next/tests/activity-heatmap-core.test.mjs
```

### Dashboard privacy DOM checks

CI 另行运行删除、撤销、数据来源隔离、不可信导入及导出隐私的 DOM 回归。使用 Node.js 25.4.0（与 CI 相同），在仓库根目录执行：

CI also runs the dashboard DOM regressions for deletion, undo, source isolation, untrusted imports, and export privacy. With Node.js 25.4.0 (matching CI), run from the repository root:

```sh
npm ci --prefix prototypes/trace-next/tests --ignore-scripts --no-audit --no-fund
npm run --prefix prototypes/trace-next/tests test:privacy
```

测试专用的 `package-lock.json` 固定 jsdom 及传递依赖，`npm ci` 不运行安装脚本。这些依赖仅供开发检查，不加入离线页面或扩展包。测试使用内存合成记录和模拟扩展消息，不连接浏览器；DOM 通过不等于实际浏览器排版、下载或安装验收。若默认 npm 缓存不可写，可在安装命令后加 `--cache output/npm-cache`。

The test-only lockfile pins jsdom and its transitive dependencies; installation scripts are disabled. These development dependencies are excluded from the offline page and extension package. Tests use synthetic records in memory and mocked extension messages without connecting to a browser. Passing DOM checks does not verify real-browser layout, downloads, or installation. If the default npm cache is not writable, append `--cache output/npm-cache` to the installation command.

修改构建器后，在仓库根目录运行 `python -m unittest discover -s tests -p 'test_extension_package.py'`。CI 使用 `python -m unittest discover -s tests -p 'test_*.py'` 执行全部 Python 测试。打包测试用合成文件检查白名单、CRC、失败后保留旧包、文件修改时间变化时 ZIP 字节一致，以及固定示例日期的完整构建。

After changing the builder, run `python -m unittest discover -s tests -p 'test_extension_package.py'` from the repository root. CI runs all Python tests with `python -m unittest discover -s tests -p 'test_*.py'`. The packaging tests use synthetic fixtures to check the allowlist, CRC, preservation of the previous package on failure, identical ZIP bytes despite different file modification times, and full builds with a fixed demo date.

构建回归在仓库内被 Git 忽略的 `output/package-tests/` 下创建每次独立的合成目录，退出时清理，避免依赖系统临时目录的访问权限；测试会启动构建器子进程，需允许本地 Python 子进程运行。不会写入当前使用的扩展目录。

Build regressions create unique synthetic workspaces under the Git-ignored `output/package-tests/` and clean them on exit, avoiding reliance on system temporary-directory permissions. They launch the builder as a subprocess, so local Python subprocess execution must be allowed. They do not write to your active extension directory.

需要复核构建校验和或用同一天的浏览记录展示主题时，可以指定参考日期。

Specify a reference date to compare build checksums or show themes with the same day's demo records.

```sh
python prototypes/trace-next/build.py --output-dir output/contribution-review --demo-date 2026-12-02
```

此命令生成参考日期之前七个完整日的合成记录，采用 UTC，示例仍为暂停状态；生成的文本统一使用 LF 换行。相同源码和资源字节、相同 Python/zlib 工具链与相同参数下，离线页和扩展 ZIP 不再随构建当天或本机时区变化。未指定参数时仍按本机日期和时区生成最近七个完整日。固定日期可能让示例显示在较早日期；这是复核/创作用的可选构建方式，不改变本机记录。不同源码换行、Python/zlib 版本或系统之间的完整构建一致性仍需另行验证。

This generates synthetic records for the seven complete days before the reference date in UTC, with recording paused and generated text using LF newlines. With identical source/resource bytes, Python/zlib toolchain, and arguments, the offline page and extension ZIP are independent of the build day and local timezone. Without the option, demos still use the recent seven complete days in local time. A fixed date can put the demo in the past; it is an optional review/creator workflow and does not change local recordings. Full-build equality across source line endings, Python/zlib versions, or operating systems still needs separate verification.

复核构建或试主题时，建议指定独立输出目录，保留当前工作区的生成文件：

For build review or theme experiments, use a separate output directory to preserve the workspace's generated files:

```sh
python prototypes/trace-next/build.py --output-dir output/review --demo-date 2026-12-02
```

目录可包含空格（命令行中请加引号），相对路径以运行命令时的目录为准。上述命令在 `output/review` 下保留原有目录布局：打开 `output/review/output/pageago.html` 查看合成演示；ZIP 位于 `output/review/output/pageago-extension.zip`；解压扩展目录为 `output/review/prototypes/trace-next/extension`。需要浏览器验收时，在独立测试配置中加载这个目录。构建只写文件，不会自动加载或重载扩展；请勿把输出目录指向正在使用的扩展。独立输出目录也会在重复构建时被更新，请另存需要保留的手工改动。

Quote paths containing spaces. Relative output paths resolve from the command's working directory. The example preserves the existing layout under `output/review`: open `output/review/output/pageago.html` for the synthetic demo; find the ZIP at `output/review/output/pageago-extension.zip` and the unpacked extension at `output/review/prototypes/trace-next/extension`. For browser checks, load that directory in a separate test profile. Building writes files without automatically loading or reloading an extension; choose an output directory other than an extension you are using. Rebuilding also updates the separate output directory, so save any manual edits you need to retain elsewhere.

CLI 必须显式选择 `--output-dir` 或 `--in-place`；省略或同时指定两者会在写文件前报错。显式指定的输出目录仍会被更新，请检查目标路径。

The CLI requires either `--output-dir` or `--in-place`; missing or conflicting options fail before writing files. An explicitly selected output directory is still updated, so check the destination path.

只有需要主动同步仓库中的 `dist/` 与 `extension/` 生成文件时，才运行下面的命令。先检查并备份这些文件中的现有改动；该命令会覆盖生成文件，不能用于保留工作区的验证。

Use the following command only when intentionally synchronizing the repository's generated `dist/` and `extension/` files. Review and back up existing edits first; it overwrites generated files and is unsuitable for checks that must preserve the workspace.

```sh
python prototypes/trace-next/build.py --in-place
```

## English

For timeline changes, start with `index.template.html`, `dashboard.css`, and `dashboard.js` in [prototypes/trace-next](prototypes/trace-next/). For recording changes, [extension](prototypes/trace-next/extension/) contains three source files of interest. `worker.js` listens to browser events, `recorder-core.mjs` tracks foreground intervals, and `manifest.json` declares permissions.

After editing the sources, run the [local checks](#local-checks). The review build writes to `output/contribution-review`, preserving the workspace's generated files. Open `output/contribution-review/output/pageago.html` to try synthetic browsing data; the ZIP is at `output/contribution-review/output/pageago-extension.zip`. To test the recorder, load `output/contribution-review/prototypes/trace-next/extension` in a separate Edge or Chrome test profile.

For UI changes, before-and-after screenshots of the same time range help reviewers compare. For bugs, include your browser, OS, steps to reproduce, and expected result. Use synthetic data in public screenshots and exports. To [submit a theme](https://github.com/XXXia-art/pageago/issues/new?template=theme-submission.yml), use its name as the issue title and attach a screenshot or demo using sample data. A source link is optional.
