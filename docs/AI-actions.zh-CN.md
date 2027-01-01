# 用外部助手操作 Davflare

在账户菜单打开「开放接口」，给每个助手或自动化脚本单独创建密钥。完整密钥只显示一次。先用测试目录跑一次预览，再按实际需要开放更多权限。

## 目录与操作权限

- 「全部目录」涵盖当前和未来的用户目录。「指定目录」可勾选 1–100 个相对路径，包含子目录。选中 `工作/资料` 不会包含 `工作/资料库`。范围按路径生效，原目录移走后在同一路径新建的资料仍在范围内。
- 新建时默认全部目录、只读、智能确认。读取允许检索元数据，上传允许新建文件和目录，修改允许移动、重命名及整理，删除允许移入回收站等操作。分享控制分享链接、收件链接和集合公开，发布控制站点与图床。覆盖上传还要求修改权限。分块上传要求上传和修改。
- 移动校验来源和目标。将已有内容移入站点目录还需读取和发布权限。任一来源越界的集合不会列出。书签库按其存储目录授权，默认是 `bookmarks`。图床和站点管理面向整个实例，要求明确授权全部目录和相应操作。内部存储目录始终排除。
- 已有通用密钥继续按原范围工作，没有换钥期限。原过期、吊销及功能开关仍然生效。集合、历史、链接检查和自动化等新增权限需要显式授权。升级时先更新服务端。用旧客户端登录 CLI 创建的是通用密钥，需要限制范围时改用网页创建的密钥。
- 程序化创建使用管理员会话向 `POST /api/keys` 提交 `{"policyName":"资料助手","policy":{"directories":["工作/资料","收件箱"],"permissions":["read","upload","modify"],"confirm":true}}`。全部目录用 `"all"`。权限名为 `read`、`upload`、`modify`、`delete`、`share`、`publish`。使用 `policyName` 可防止旧版服务端忽略策略后误发通用密钥。

## 三个入口

把地址与密钥放到环境变量 `DAVFLARE_SERVER`、`DAVFLARE_KEY`。命令行本地构建见 [CLI 文档](../cli/README.md)。MCP 在 `POST /mcp` 的 `tools/list` 中查找 `workspace`。它的参数与 `POST /api/actions` 的 JSON 完全相同。两者都使用 Bearer 或 X-Api-Key。关闭 MCP 不影响独立开放接口。

```sh
davflare action capabilities
davflare action find '{"query":"合同","path":"工作/资料","type":"application/"}'
davflare action file_move '{"path":"工作/资料/草案.pdf","to":"工作/资料/定稿.pdf"}' --dry-run
curl -sS "$DAVFLARE_SERVER/api/actions" -H "Authorization: Bearer $DAVFLARE_KEY" \
  -H 'Content-Type: application/json' -d '{"action":"capabilities"}'
```

按密钥返回的 `actions` 是当前可用操作表，包含参数说明、分类和所需权限。传统接口只允许已接入目录检查的操作。开启智能确认后，直接下载和写入会被拒绝，请走工作区操作。查询返回原始结果。写入和正文读取返回任务及逐项结果。

## P0　预演、确认与重试

以下示例可作为 MCP 工具参数或 API 请求体。批量最多 25 项，一次提交只包含同类操作。普通写入、删除、对外分享、发布、正文读取分别提交。查询一次仅支持一项。

```json
{
  "action": "batch",
  "items": [
    {"action":"file_move","args":{"path":"工作/资料/1.pdf","to":"工作/资料/合同.pdf"}},
    {"action":"file_move","args":{"path":"工作/资料/2.pdf","to":"工作/资料/附件.pdf"}}
  ],
  "dryRun": true
}
```

1. 检查预演清单。出现冲突时先调整目标。去掉 `dryRun`，附上原样返回的 `revision`，另设唯一的 `requestId`。预览时未授权的操作直接拒绝。重复提交同一请求应沿用相同的参数、顺序和编号。
2. `pending` 表示尚未执行。用户在「账户 → 开放接口 → 待确认任务」中勾选同意项，未选中项跳过，也可拒绝整批。确认窗口 15 分钟。服务端执行前复查密钥和资料版本。已批准的写入直接执行。
3. 通过 `{"action":"job","id":"任务编号"}` 回读，或用 `davflare action job '{"id":"任务编号"}'`。用 `job_list` 按页查看本密钥的记录。批量不具备跨文件事务性，`done` 表示处理结束，逐项检查 `ok` 和 `skipped`。CLI 在有失败项时返回退出码 2。
4. 写入失败后先核对实际状态，发送 `{"action":"retry","args":{"id":"原任务编号","items":[原始操作清单]}}`，使用新编号。只重新准备失败项，重新核验并按密钥策略确认。网络中断时先用原编号恢复结果，处于 `running` 时不要盲目提交新任务。
5. 正文或图片使用 `file_read` 并提供 `path` 和 `purpose`。接收方是持有该密钥的客户端，服务端无法验证它后续调用的模型。按任务批准后用 `{"action":"job","id":"任务编号","consume":true}` 一次性领取。每次最多 8 项，每个文件每项 256 KiB，按字节偏移 `nextOffset` 继续。领取后记录不保存正文，响应丢失时需重新申请。

| 目标 | 操作 |
| --- | --- |
| 联合搜索与文件 | `find` 支持 source、query、path、type、minBytes、maxBytes、since。用 `folder_create`、`file_upload`、`file_move`、`file_delete`、`trash_entries`、`trash_recover` 操作。小文件上传使用 UTF-8 或 base64，每批 JSON 限 64 KiB，禁止覆盖。 |
| 主题集合 | `collection_create`、`collection_add` 用 add 传文件或书签引用。通过 `collection_list`、`collection_get` 获取成员编号。用 `collection_publish` 提交 id、title、selection 和 mode，默认 snapshot。用 `collection_revoke` 撤回。 |
| 分享 | `share_links` 可传 days 筛选即将到期链接。用返回的管理 id 执行 `share_renew` 续 7 天、`share_limit` 改限额、`share_stop` 撤销。创建使用 `share_new`。已开启统计的链接返回计数。 |
| 收件 | `collect_new` 指定已有目录 path，默认有效 48 小时。`collect_links` 查看用量，`collect_disable` 会终止进行中的收件上传。 |

## P1　整理、恢复与发布

- 文件统计和重复候选按页计算。遍历 `storage_report` 的 cursor 汇总大小、合并排行并按大小与 ETag 分组。候选需要进一步核对，不能据此自动删除。联合搜索的文件、书签和集合分别使用 cursor、offset、collectionCursor。
- `bookmark_report` 统计分类和标签。`bookmark_read` 读取详情。`bookmark_add` 添加书签。`bookmark_edit` 使用查询返回的 version 和 ids 修改标签或分组。先看 `bookmark_duplicates` 再用版本号提交 `bookmark_dedupe`。一次最多合并 100 组。
- 在实例设置 `BOOKMARK_CHECK_HOSTS` 为逗号分隔的可信域名后，`bookmark_check` 才能向这些域名发送 HTTPS HEAD，不跟随重定向。每次最多 10 个书签。超时、拒绝访问和失效需分别处理。请勿将内网或不受信任的主机加入允许列表。
- 绑定独立私有 `HISTORY` 桶后，用 `history_list` 选择历史 id，`history_diff` 传入用途核对差异，`history_restore` 恢复。文本比较按行号列出前 200 处差异。二进制及超过 256 KiB 的文件只提供摘要。
- `site_check`、`site_stats`、`site_deploy`、`site_remove` 用于发布前检查、统计、发布和下线。一次预审最多 500 个对象。`image_stats`、`image_publish`、`image_rename`、`image_remove` 管理图床。对外发布前核对可见范围。

## P2　混合调度与通知

```sh
davflare action schedule_create '{"event":"expiring","intervalMinutes":10080,"firstRun":"2030-01-07T09:00:00+08:00"}'
davflare action schedule_create '{"event":"received","intervalMinutes":15,"notify":true}'
davflare action schedule_list '{"timeZone":"Asia/Shanghai"}'
davflare action schedule_tick
davflare action schedule_tick '{"id":"<任务 UUID>"}'
davflare action schedule_list '{"id":"<任务 UUID>"}'
```

- 创建时需要读取、分享和修改权限。首次执行时间可用带时区的 ISO 字符串，此后按固定分钟间隔运行，范围 5–10080。每把密钥最多 50 项，每项保留近 20 次事件。使用 `schedule_control` 传 id 和 paused 暂停或恢复，用 `schedule_cancel` 取消。
- 单项检查建议传入 `schedule_create` 返回的任务 ID。MCP 的 `workspace` 和 HTTP API 都可传 `{"action":"schedule_tick","args":{"id":"<任务 UUID>"}}`。只检查当前密钥下这一项，未到期或已暂停时只返回状态。省略 `id` 时仍会依次检查全部任务。升级前的服务会忽略此参数，请先在 `capabilities` 中确认支持。
- 若外部请求超时，先用同一 ID 调用 `schedule_list` 核对 `last`、`runs` 和 `retryAttempts`，避免反复恢复任务造成额外通知。在 macOS 上，可用 `caffeinate -i davflare action schedule_tick` 在这次 CLI 调用期间防止空闲休眠。长期任务建议使用 Workers Cron 或常在线的外部定时器。
- Workers 可在 wrangler.toml 启用示例 `[triggers]`。Pages 和 Docker 用外部定时器，例如每五分钟在已安全注入该密钥的环境中执行 `davflare action schedule_tick`。创建检查不会自动安装定时器。两种触发方式共用租约。
- `expiring` 统计未来 7 天到期的分享，`received` 轮询收件链接文件计数的正增量。不会触发任意文件写入或正文读取。直接写桶、两次轮询之间已删除的收件链接不在通知保证范围内。
- 通知默认关闭。管理员以密钥变量配置 `ACTION_WEBHOOK_URL`，仅允许 HTTPS。启用后只向该地址发送事件 id、时间、类型、数量、状态。接收方按 `Idempotency-Key` 去重。失败退避，达到 5 次后暂停。目标变更时暂停并重新创建检查。测试请使用隔离实例。
- 任务资料保存在私有桶 `_$flaredrive$/actions/` 下。待确认任务可能包含上传数据，成功或拒绝后会清除执行参数。操作记录可能包含敏感路径和生成的链接。确认到期只会使授权失效，记录不会自动删除。需要定期清理时，为 `_$flaredrive$/actions/jobs/` 单独设置保留策略，并注意被清理的请求编号不再提供去重保护。
