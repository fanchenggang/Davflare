# 主题集合 · Collections

在已升级的 Davflare 自部署实例中，可以把网盘的图片、笔记、普通文件和已同步的书签放进同一个私密集合。原件留在原位置，一条资料可以加入多个集合。资料归属与分享由实例管理。默认不发布，使用集合、切换分享方式和关闭署名均免费。

## 从私人资料到公开精选

1. 在「主题集合」新建集合，也可以在文件详情或多选工具栏点「加入集合」。目录不会递归加入。批量操作分批提交，每批最多 100 项。请重试提示中未完成的资料。
2. 在书签库选择已同步的书签，点击「加入集合」。点侧栏「主题集合」后可筛选该集合的书签。扩展须连接同一个实例、账号和书签库。弹窗可选择已有集合，边缘面板列出最近的 12 个集合，输入关键词按回车可打开书签库的搜索结果。原书签已保存时，重试关联不会再提交一次书签。
3. 置顶后可以从工作台打开集合。默认用沉浸画廊浏览，也可切换列表。点击图片后用左右方向键或滑动切换，按 Esc 返回。集合内可以搜索、筛选类型、调整顺序和移出资料。移出不会删除原件。删除集合前先撤回分享。
4. 选择「分享精选」，核对公开标题，手动勾选资料，预览后确认发布。首次发布不会预选全部。书签会公开标题和网址，带参数或片段的网址需要额外确认。原文件可能包含照片位置、批注等元数据，发布前请检查文件本身。
5. 在无登录状态的新窗口打开「访客页」。含图片时展示画廊，纯文件和书签使用紧凑清单。任何持链接的人均可访问所选内容。新增项目不会自动公开。一个集合同时维护一个分享链接，更新该分享保留链接，撤回后再发布会生成新链接。撤回会停止后续访问，无法收回已经下载的副本。

| 变更 | 独立发布（默认） | 实时同步 |
| --- | --- | --- |
| 存储 | 复制选中文件，占用实例配额 | 读取选中的原件 |
| 编辑 | 确认更新分享后生效 | 受控、带版本校验的原件编辑可见 |
| 原件被移出、替换或删除 | 旧副本仍可访问，需更新或撤回 | 隐藏受影响的条目，其他资料保持可用 |
| 恢复 | 重新选择并预览 | 核对原件。同路径的替代文件先重新关联，再明确选择并发布。若路径或书签 ID 已变，移出旧引用并添加新引用 |

## 部署与维护

- 同时升级前端与服务端，再安装同版本扩展。保留现有 BUCKET、账号与站点设置。无需 SITES_HOST，无需改写已有书签或批量迁移网盘。独立 WebDAV 和本地体验继续使用原有收藏能力。
- 反向代理需转发 `/api/collections`、`/api/collection-shares` 与 `/showcase/`，保留请求方法、条件头、Range、认证头及 X-Davflare-UI。禁止缓存访客路径，避免在访问日志中保存完整分享链接。
- 集合记录与副本位于受保护的 `_$flaredrive$/collections/` 前缀，按实例所有者隔离。备份时需包含该前缀及原件。更改登录用户名会改变所属空间。回退到旧版本前先撤回新链接，离线备份时同时记录最后一次撤回状态。恢复演练使用撤回后的备份，保持外部访问关闭，逐项验证已撤回链接及文件直链都无法读取后再开放。不能用撤回前的旧清单覆盖新记录。
- S3 适配器首次写入集合时用临时私有对象检查条件创建和条件更新，不支持的服务会拒绝写入。旧对象无可验证版本时使用独立发布。书签需完成 HTML 和 JSON 配对同步，异常时先处理书签库的待同步或恢复提示。
- 更新会先准备私有副本，成功切换记录后清理旧副本，因此更新期间可能同时占用两份空间。若出现写入结果未知，请刷新核对，避免重复创建。若进程中断或清理失败，可在「主题集合」底部选择「清理闲置副本」。仅实例所有者可以执行，分批处理已登记超过 24 小时、对应集合记录可核实且当前未使用的副本。缺少登记信息或记录缺失时保留。若有未完成的配额写入，先停写并执行存储恢复，再重试清理。不要在运行中手工删除内部前缀。
- 访客页默认链接到 Davflare 演示，可在发布时关闭。企业署名仅在项目官方渠道展示。扩展和个人页面不展示企业推广。

## English quick start

Upgrade the self-hosted server and Web app together, then update the extension. Connect to the same account and bookmark library. Select files or synced bookmarks and choose **Add to collection**. Pin a collection to the workspace or find it in search. A reference can belong to several collections. Removing one leaves the original in place.

Choose **Share selection**, select individual entries, check the public title and URLs, and review the preview. Anyone with the link can open or download the selected material, including metadata embedded in original files. Attribution is optional. A snapshot uses storage and survives deletion of the original. Live sync hides missing or unverifiable items individually. A replacement must be confirmed and selected again. Updating the selection retains the link. Revoking it blocks future reads but cannot recall previous downloads.

No separate sites domain is needed. Forward both API paths and the uncached showcase path listed above. Back up original files and the internal collections prefix together. Revoke active links before rolling back. Standalone WebDAV and local trial libraries retain their existing bookmark features.

The gallery supports arrow keys, swipe and Escape. A document-only share uses a compact list. After a failed publish, the owner can run **Clean up unused copies** in Collections. It keeps active publications, work less than 24 hours old and copies without a verifiable owner record. Restore from a consistent backup taken after revocation. Check revoked links and file URLs before reopening access.
