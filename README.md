<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pageago-wordmark-dark.svg">
    <img src="assets/brand/pageago-wordmark.svg" width="320" alt="PageAgo">
  </picture>
</p>

<p align="center">
  <strong>找到你去过的网页，和其中的时刻。</strong><br>
  <sub>把一天的浏览足迹还原为可无级缩放的时间轴与光影书房 · 纯本机存储，无账号，无服务器</sub>
</p>

<p align="center">
  <a href="https://microsoftedge.microsoft.com/addons/detail/pageago/lchfnbajpmjpbheggjkfojcnclkngmcg?hl=zh-CN"><img src="https://img.shields.io/badge/Edge_%E5%8A%A0%E8%BD%BD%E9%A1%B9-%E5%AE%89%E8%A3%85-786750?style=flat-square&labelColor=3f403b" alt="从 Microsoft Edge 加载项安装"></a>
  <a href="https://github.com/XXXia-art/pageago/releases"><img src="https://img.shields.io/github/v/release/XXXia-art/pageago?style=flat-square&label=Release&labelColor=3f403b&color=786750" alt="GitHub Release"></a>
  <a href="https://github.com/XXXia-art/pageago/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/XXXia-art/pageago/ci.yml?branch=main&style=flat-square&label=CI&labelColor=3f403b&color=5f7358" alt="CI Status"></a>
  <a href="PRIVACY.md"><img src="https://img.shields.io/badge/%E6%95%B0%E6%8D%AE-100%25_%E6%9C%AC%E6%9C%BA-786750?style=flat-square&labelColor=3f403b" alt="100% 本机存储"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-786750?style=flat-square&labelColor=3f403b" alt="MIT License"></a>
  <a href="https://github.com/XXXia-art/pageago/stargazers"><img src="https://img.shields.io/github/stars/XXXia-art/pageago?style=flat-square&label=Stars&labelColor=3f403b&color=786750" alt="GitHub Stars"></a>
</p>

<p align="center">
  <a href="#核心特性">核心特性</a> · <a href="#快速安装">快速安装</a> · <a href="#场景与沙盒舞台">主题与 3D 舞台</a> · <a href="#隐私与安全边界">隐私边界</a> · <a href="#架构与源码构建">源码构建</a> · <a href="README.en.md">English</a>
</p>

![拖动刻度，从全天缩放到夜间的一小时，书房随之亮灯。悬停查看网页标题，再回到全天。演示使用合成记录。](docs/media/pageago-interactions.gif)

---

## 核心特性

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>无级缩放时间轴与瞬时检索</strong><br>
      滚轮或触控板捏合可直达 <strong>30 分钟</strong>精度，最多 8 层标签自动避让与聚合；内置离线域名解析为每个站点动态分配高辨识度的低饱和配色，按 <code>/</code> 即可在页内秒搜当日网页。
    </td>
    <td width="50%" valign="top">
      <strong>随时刻呼吸的拟物视听细节</strong><br>
      30 格时刻拨盘联动下方书房的日照投射、纱帘开合与台灯光晕；左下角配备本地 Three.js 渲染的 <strong>3D 实体翻转日期键帽</strong>，拨动刻度时由 Web Audio 实时合成清脆机械拨轮声。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>多维并集统计与精细删改</strong><br>
      下方提供按区间并集精确去重的<strong>日 / 周 / 月环形活动圆盘</strong>与<strong>全年浏览强度热力图</strong>，点击区间可一键回溯至主时间轴；支持按单次访问或单日批量删除（带 10 秒撤销）及 JSON 导入导出。
    </td>
    <td width="50%" valign="top">
      <strong>无上限的沙盒交互主题生态</strong><br>
      开箱提供纯粹克制的<strong>暖纸默认主题</strong>；社区主题则按需运行在进程级隔离的 <code>&lt;iframe sandbox="allow-scripts"&gt;</code> 舞台中，可自由定义配色、异形时间轴乃至 <strong>Three.js 3D 交互场景</strong>。
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/pageago-overview.jpg" width="92%" alt="日/周/月环形活动统计与全年浏览强度热力图（合成演示数据）">
</p>

---

## 快速安装

| 安装渠道 | 适用浏览器 | 说明 |
| :--- | :--- | :--- |
| **[Microsoft Edge 加载项商店](https://microsoftedge.microsoft.com/addons/detail/pageago/lchfnbajpmjpbheggjkfojcnclkngmcg?hl=zh-CN)** | Microsoft Edge | 一键安装，自动接收后续版本更新 |
| **[GitHub Releases 离线包](https://github.com/XXXia-art/pageago/releases)** | Chrome / Edge 120+ | 下载 `.zip` 并解压，在扩展管理页开启「开发者模式」后加载 |
| **直接加载仓库目录** | Chrome / Edge 120+ | 克隆本仓库，在 `edge://extensions` 或 `chrome://extensions` 选择 [`extension/`](extension/) |

> **上手提示**：为尊重隐私，安装后默认处于**暂停**状态。点击浏览器工具栏的 PageAgo 图标打开面板，在右下角 **「设置 → 开始记录」** 中开启后才开始记录此后访问。

---

## 场景与沙盒舞台

<p align="center">
  <img src="docs/media/pageago-study-noon.jpg" width="49%" alt="12:00 正午：阳光照在钢琴前的地板上">&nbsp;<img src="docs/media/pageago-study-night.jpg" width="49%" alt="23:00 深夜：拉上纱帘，窗外夜景与书桌台灯亮起">
</p>

PageAgo 默认仅内置一套纯粹的**暖纸主题**与随时刻实时变换光影的书房（[绘制原理与素材说明](assets/daylight/SHANGHAI.md)）。所有的个性化外观与创意场景均交由**「特权宿主 + 无特权沙盒画布」**社区架构按需承载：

- **技术栈不设上限**：在 `manifest.json` 中可重塑全局配色、字体与任意折线/环形时间轴；在 `stage.html` 中可自由使用静态插画、动态 SVG、Canvas 2D、GLSL 着色器或 **Three.js 3D 场景**。
- **物理级隐私隔离**：舞台在无 `allow-same-origin` 的空域沙盒中运行，且 CI 强制校验 `connect-src 'none'` 断网策略；主页面仅通过 `postMessage` 单向推送脱敏的「时刻」与「0–4 级活跃度」数字，绝不传递任何网址或标题。
- **按需加载 · 合并即上线**：作品不打入扩展安装包（默认扩展 0 膨胀）；向 `community/stages/<id>/` 提交 PR 合并后由官方 GitHub Pages 自动部署，用户按需启用。

👉 **开始创作**：[起步舞台模板](community/examples/stage-starter/) · [社区主题与 Stage SDK 指南](community/README.md) · [一键提交主题 PR](https://github.com/XXXia-art/pageago/compare?template=theme-submission.md&quick_pull=1) *(本机离线自用亦可在「主题库 → 导入」中加载 `.pageago-theme` 包)*

---

## 隐私与安全边界

PageAgo 从 Manifest V3 权限层保证了数据只属于你本机：

- **零内容注入、零主机权限**：不声明 `host_permissions` 或 `content_scripts`，不读取任何网页正文、表单输入、密码、Cookie 或安装前的浏览器历史，且完全排除无痕窗口（`incognito: not_allowed`）。
- **仅计量有效前台窗口**：仅当普通浏览器窗口处于系统焦点、未最小化且操作系统 `idle` 状态活跃（60 秒阈值）时，记录当前活跃 HTTP(S) 标签页的 URL（自动剥离账号密码字段）、标题与起止时间；达到 8 MiB 容量上限时自动安全暂停，绝不静默丢弃旧记录。
- **记录与回看全程离线**：记录引擎与时间轴渲染不发起任何网络请求，站点图标仅读取浏览器本地缓存或内置素材。完整设计见 [计时与恢复机制 (`src/RECORDER.md`)](src/RECORDER.md) 与 [隐私政策 (`PRIVACY.md`)](PRIVACY.md)。

---

## 架构与源码构建

运行时**零 npm 依赖**（构建需 Python 3.10+，开发测试需 Node.js 22+）：

```text
src/         核心源码（时间轴、动态书房、统计图表、沙盒舞台运行时与后台 Service Worker）
extension/   由 build.py 生成的可直接加载 Manifest V3 扩展目录（CI 强制校验与 src/ 字节一致）
community/   社区主题清单 themes.json、3D 舞台起步模板、本地联调服务与静态安全扫描器
assets/      离线站点图标集、书房分层 WebP 素材、字体与品牌视觉
vendor/      离线锁定的 Three.js 与 tldts（不依赖任何外部 CDN）
tests/       Python 打包可复现测试、Node 核心/隐私/主题单元测试与 Edge 真机自动化测试
```

修改 `src/` 后重新生成 `extension/` 与单文件离线演示页 `output/pageago.html`：

```sh
python build.py --in-place --demo-date 2026-12-02   # 构建扩展目录与离线预览（纯离线包可加 --no-theme-registry）
python -m unittest discover -s tests -p "test_*.py" # 验证可复现扩展打包与 CSP 策略
npm run --prefix tests test:core                    # 运行记录器状态机、域名配色与统计算法测试
npm run --prefix tests test:themes                  # 运行主题规范、沙盒隔离与清单安全扫描测试
```

更多开发约定、真机浏览器测试与 Fork 自定义主题源说明见 [CONTRIBUTING.md](CONTRIBUTING.md)；完整界面交互规格见 [docs/interaction.md](docs/interaction.md)，JSON 导入导出规范见 [docs/import-format.md](docs/import-format.md)。

---

## 开源许可

代码与原创视觉素材采用 [MIT 许可](LICENSE)。`vendor/` 中的 Three.js、tldts，品牌字体，以及 `assets/` 中的部分电影海报、站点图标与第三方徽标归各自权利人所有，再分发 Fork 前请核对 [LICENSE](LICENSE) 说明。

欢迎提交 [Issue](https://github.com/XXXia-art/pageago/issues) 或 [Pull Request](https://github.com/XXXia-art/pageago/pulls)，也可通过 `pz.xia@qq.com` 联系作者。
