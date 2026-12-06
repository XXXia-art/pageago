# 导入与导出格式

PageAgo 导出的 JSON 可以再次导入查看。本文件描述其结构、校验规则与体积上限。


```json
{
  "schema": "trace.v1",
  "source": "trace-recorder",
  "sessions": [
    {
      "id": "unique-session-id",
      "url": "https://example.com/page",
      "title": "网页标题",
      "host": "example.com",
      "start": "2026-11-08T01:00:00.000Z",
      "end": "2026-11-08T01:12:00.000Z"
    }
  ]
}
```

`start` 和 `end` 使用带时区的 ISO 时间，例如 `2026-11-08T09:00:00+08:00`。导入时根据 URL 重算 `host`，拒绝非 HTTP(S) 地址、重复 ID、无效或逆序时间，以及超过 20 MB 或 100,000 段的文件。任一记录无效时，页面保留当前记录。

示例来源 `synthetic-demo` 在导出、重新导入后持续标记。旧版历史访问 JSON 不含可靠区间，不能当成此格式直接导入。
