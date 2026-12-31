# Contributing · 参与开发

Use Node 24 and `npm ci`. Work in an isolated test drive with synthetic files. Run `npm run typecheck`, `npm test` and `npm run build`. For the extension also run `npm run build:extension` and reload the unpacked extension. Keep new user-facing copy available in Chinese and English.

Good first contributions include adding a WebDAV client to the [compatibility table](docs/webdav-clients.md), a small [read-only adapter](adapters/README.md) with fixtures, or a keyboard accessibility test for the demo. Include reproduction steps and redact all credentials, tokens and private names. Avoid real personal buckets in tests.

请使用独立测试盘和样例数据。欢迎补充双语文案、客户端兼容性记录、只读适配器测试和键盘操作回归。提交前说明复现步骤、验证结果和未测范围，不要上传私有书签、密钥或真实分享链接。

## Localization · 国际化

Keep existing bilingual catalogs complete in English and Simplified Chinese. For a new domain under `shared/i18n/messages/`, provide all seven locales and preserve named placeholders. Run `npm run i18n:check` and `npm run test:i18n`. After changing the shared resolver or metadata, regenerate the local extension bundle with `npm run i18n:extension`.

旧词典保留中英文，新域按七种语言维护。语言清单、术语表、赞助工程快照同步与验证命令见[国际化开发与验收](docs/i18n.md)。

Website and guide contributions belong in [Davflare-Website](https://github.com/fanchenggang/Davflare-Website#contributing--参与维护). Keep public tutorial links localized in the drive and extension READMEs.

官网和教程请在 [Davflare-Website](https://github.com/fanchenggang/Davflare-Website) 提交。更新公开徽章验证器、语言契约或发布渲染器后，在官网仓库同步并验证对应版本。

## Roadmap

- Validate more S3 providers against concurrent writes and recovery.
- Add OAuth refresh support for external mounts.
- Expand real-device testing for Obsidian sync and browser bookmark migrations.
