## 改了什么 · What changed

<!-- 简要说明问题与改动。Briefly describe the problem and the change. -->

## 怎么验证的 · How it was verified

- [ ] `python -m unittest discover -s tests -p 'test_*.py'`
- [ ] `npm run --prefix tests test:core`
- [ ] `npm run --prefix tests test:privacy`
- [ ] `npm run --prefix tests test:themes`
- [ ] `python build.py --in-place --demo-date 2026-12-02`（改了 `src/` 时必须重跑并提交 `extension/`）
- [ ] 在本机 Edge 手动验证（改动涉及界面或记录时）

## 检查 · Checks

- [ ] 截图、日志、示例数据全部使用合成记录，不含真实网址或标题
- [ ] 新增第三方素材已注明来源与授权状态
- [ ] 未包含个人导出、History 数据库或其他本机数据
