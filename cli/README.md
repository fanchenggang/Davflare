# davflare-cli

Davflare（Cloudflare R2 网盘）Open API 的命令行客户端。

## 安装

```bash
# 本地开发：在仓库根目录
npm --prefix cli install && npm --prefix cli run build && node cli/dist/index.js --help

# 发布后（npm publish 由维护者执行）
npm install -g davflare-cli
```

需要 Node.js ≥ 18。

## 登录

```bash
davflare login --server drive.example.com
# 输入用户名/密码后，自动创建名为 cli-<主机名>-<日期> 的专用 API 密钥，
# 保存到 ~/.config/davflare/config.json（0600）。

davflare logout   # 清除本地配置；服务端吊销需网页端确认
```

CI / 无交互场景用环境变量：

```bash
export DAVFLARE_SERVER=https://drive.example.com
export DAVFLARE_KEY=fd_xxx
```

## 外部助手操作

网页「开放接口」可创建全部目录密钥，或勾选多个目录。通过环境变量 DAVFLARE_SERVER 和 DAVFLARE_KEY 使用指定密钥。原有 login 仍创建通用密钥。

```sh
davflare action capabilities
davflare action find '{"source":"files","path":"docs","query":"report"}'
davflare action batch '[{"action":"file_move","args":{"path":"docs/old","to":"docs/new"}}]' --dry-run
davflare action batch '[{"action":"file_move","args":{"path":"docs/old","to":"docs/new"}}]' --revision "$REVISION" --request-id "$REQUEST_ID"
davflare action job '{"id":"任务编号"}'
davflare action storage_report '{"path":"docs"}'
davflare action schedule_list '{"timeZone":"Asia/Shanghai"}'
```

用 `-` 代替 JSON 参数从标准输入读取。智能确认任务在网页审批。仅在领取已批准的正文时为 job 添加 `--consume`。逐项结果含失败时退出码为 2。详见[操作手册](../docs/AI-actions.zh-CN.md)。

## 命令

| 命令 | 说明 |
|---|---|
| `ls [-l] [--json] [path]` | 列目录（自动翻页） |
| `mkdir <path>` | 创建目录（父级自动创建） |
| `rm [-r] [--hard] <path...>` | 删除（默认进回收站，`--hard` 彻底删除） |
| `mv [--overwrite] <from> <to>` | 重命名/移动（目录整树） |
| `cp <src> <dst>` | 本地⇄远端复制：源是本地文件则上传（>100MB 自动分块），否则下载（支持 Range 断点续传） |
| `sync push\|pull [--dry-run] [--delete] [--backup-conflicts] <localDir> <remoteDir>` | 目录同步 |
| `sites list [--stats] [--json]` | 列出已发布静态站 |
| `sites publish <本地目录> --slug <slug>` | 发布本地目录到 `sites/{slug}/`（同 MCP `publish_site`） |
| `sites delete <slug> [--purge]` | 删除站点（默认保留配置） |
| `login` / `logout` | 登录/登出 |

进度输出走 stderr，管道安全；`ls --json` 输出机器可读 JSON。


一键发布静态站（宣传示例）：

```bash
davflare sites publish ./dist --slug blog
# → https://sites.example.com/blog/
```

`sites publish` 先把文件上传到根目录临时的 `.davflare-publish-<uuid>/`，发布后（失败时同样）删除，不留痕迹；旧版本遗留的空 `.davflare-publish/` 会在下次发布成功后自动清理。它会先用 `GET /api/sites` 预检密钥与服务地址：密钥无效/过期/吊销（401/403）时在上传前即失败，报 `Davflare API key rejected (HTTP 401: …)`，退出码 1。

在 GitHub Actions 里发布可直接用官方 action `uses: fanchenggang/Davflare@main`（封装本命令），见 [docs/sites.zh-CN.md](../docs/sites.zh-CN.md#github-actiondeploy-to-davflare-site) / [docs/sites.md](../docs/sites.md#github-action-deploy-to-davflare-site)。

## 同步语义

- 比对规则：同路径 size 一致视为已同步（不比较 mtime）。
- `push`：本地新增/变更 → 上传；**local wins**，可用 `--backup-conflicts` 先把远端旧内容备份为 `name.conflict-<UTC>`。
- `pull`：远端新增/变更 → 下载；**remote wins**。
- `--delete`：额外删除目标端多出的文件（默认保留）。建议先 `--dry-run`。

## 定时备份（crontab / GitHub Actions）

设置页 **定时备份** 可一键复制 crontab；仓库样例见 [`agents/examples/backup-cron/`](../agents/examples/backup-cron/)。

- 交互机：`davflare login` → 凭据在 `~/.config/davflare/config.json`，crontab **不要**写 Key。
- CI：Secrets `DAVFLARE_SERVER` + `DAVFLARE_KEY`（与上方环境变量同名），参考样例 workflow。

## 测试

```bash
cd cli && npm install
npm test            # vitest：sync diff 引擎单测
# e2e（先在仓库根目录运行 npm run build && npm run dev -- --port 8788）
BASE=http://127.0.0.1:8788 WEBDAV_USER=admin WEBDAV_PASS=xxx bash cli/e2e.sh
```

## 发布清单

1. 更新 `package.json` 版本号与 CHANGELOG（如有）。
2. `npm run build && npm test` 全绿。
3. `npm publish`（`prepublishOnly` 会自动再跑一遍构建与测试）。

## 书签库

`davflare bookmarks` 的简写为 `davflare bm`。复用登录密钥或 `DAVFLARE_SERVER`、`DAVFLARE_KEY`。除导出外，命令默认输出 JSON。

```bash
davflare bm --help
davflare bm add 'https://example.org/guide#api' --title 'Guide' --folder '开发工具' --tags 'AI,API' --note '接口说明'
davflare bm search '接口' --tag API --limit 20
davflare bm list --library '工作/收藏'
davflare bm update "$id" --note '已读' --if-version "$version"
davflare bm tag "$id" "$other_id" --tags '收藏' --remove-tags '待看'
davflare bm move "$id" --folder '文档'
davflare bm duplicates
davflare bm dedupe
davflare bm trash
davflare bm restore "$id"
davflare bm export --format json -o backup.json
davflare bm import backup.json
```

从查询结果中取出书签 `id` 和库的 `version`。每个命令都能用 `--library` 指定网盘中的书签库目录，默认 `bookmarks`。用 `--if-version` 检查版本，冲突后重新查询。

`delete` 和去重将条目移至回收站。`purge` 和 `empty-trash` 需要显式指定 `--confirm`。默认导出 HTML 到标准输出，JSON 包含回收站。`-o` 只创建新文件。导入时合并标签和备注并跳过回收站记录。
