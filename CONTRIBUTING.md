# Contributing · 参与开发

Use Node 24 and `npm ci`. Work in an isolated test drive with synthetic files. Run `npm run typecheck`, `npm test` and `npm run build`. For the extension also run `npm run build:extension` and reload the unpacked extension. Keep new user-facing copy available in Chinese and English.

Good first contributions include adding a WebDAV client to the [compatibility table](docs/webdav-clients.md), a small [read-only adapter](adapters/README.md) with fixtures, or a keyboard accessibility test for the demo. Include reproduction steps and redact all credentials, tokens and private names. Avoid real personal buckets in tests.

请使用独立测试盘和样例数据。欢迎补充双语文案、客户端兼容性记录、只读适配器测试和键盘操作回归。提交前说明复现步骤、验证结果和未测范围，不要上传私有书签、密钥或真实分享链接。

## Roadmap

- Validate more S3 providers against concurrent writes and recovery.
- Add OAuth refresh support for external mounts.
- Expand real-device testing for Obsidian sync and browser bookmark migrations.
