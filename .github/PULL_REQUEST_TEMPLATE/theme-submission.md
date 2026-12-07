## 提交主题 · Submit a theme

<!-- 将主题放在 community/stages/<id>/，并在 community/themes.json 末尾加一条 {"id", "name", "author"} 记录。 -->
<!-- Place your stage in community/stages/<id>/ and add one {"id", "name", "author"} entry at the end of community/themes.json. -->

主题名称 · Theme name:
主题 ID · Stage ID (`community/stages/<id>/`):

## 提交前检查 · Checklist

- [ ] `community/stages/<id>/` 根目录包含 `manifest.json`、`stage.html` 和许可证文件（`LICENSE`），目录总大小 ≤ 5 MiB
- [ ] `stage.html` 包含 `default-src 'none'` 与 `connect-src 'none'` 的 CSP 安全策略标签，且未引用任何外部网络链接
- [ ] `community/themes.json` 新增记录的 `id`、`name`、`author` 与 `manifest.json` 完全一致
- [ ] 已在本地运行 `node community/check-registry.mjs`，全部通过
- [ ] 已在本地联调预览过时间轴拖动、不同时段及减少动态效果下的显示表现
- [ ] 代码、图片、3D 模型与音效是我自己的作品，或已获得再分发许可（第三方素材来源已在目录说明或注释中注明）
- [ ] 画面和文字里没有真实的浏览记录、私人网址或个人信息

## 说明 · Notes

<!-- 想让审核的人知道什么？例如交互玩法、灵感、素材来源。 -->
