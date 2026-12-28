# From sync to publishing · 从同步到发布

1. Follow the [Remotely Save walkthrough](guides.md#free-obsidian-sync-in-10-minutes) on each device. Open More actions → WebDAV in the drive. Enter a folder such as `Vault/Public`, check the remote file times and compare with the last change on the device. This verifies the server copy only.
2. Select Markdown notes explicitly. Inspect the public file list, including referenced images, before publishing. Unselected notes do not become pages. Text inside a selected note, including unresolved link labels, is still public. Publish from a separate folder without private assets.
3. Choose the default or ink theme. The index draws links between up to 48 selected notes, and each page includes backlinks. Re-publish to update the site. Unchanged generated note bodies skip the storage write. Index and image copies are refreshed.
4. Public sites and images require an independent `SITES_HOST`. Verify with a private browser window after publishing.

按[同步教程](guides.zh-CN.md)在各端运行同步。打开网盘「更多操作 → WebDAV」，填写云端目录，检查云端时间。这里只展示服务器副本，无法确认其他设备是否有未上传改动。只选中要公开的笔记，检查图片清单，选择主题后发布。未选中的笔记不会生成页面，但选中笔记中提到的私有标题仍可能显示。建议单独设公开目录。关系图最多显示 48 篇，超过后保留目录和反向链接。重复发布跳过正文没有变化的已生成笔记页，首页与图片仍会更新。

## AI organizer · AI 整理

Select 1–50 ordinary drive files outside `sites/` or filter the web bookmark library. Choose **AI sort**. Review the exact names or titles, enter an OpenAI-compatible base URL ending in `/v1`, model name and optional API key. The provider must support browser CORS and JSON chat responses. No request is sent until you press Send. Suggestions cannot directly execute operations. Check the categories you accept and apply them. File moves create a subfolder beside each file and avoid overwrites. Partial successes are kept. Bookmark edits use the existing conflict and undo flow.

在网盘选择 1–50 个普通文件，或在网页书签库筛选后点「AI 整理」。书签最多取前 50 个有标题的结果，跳过以网址充当标题的条目。核对名称后再发送，文件内容、完整路径、书签备注和网盘凭据不会随请求发送。名称本身可能敏感，模型调用可能收费。密钥只保留在本次弹窗。勾选后才会执行分类。文件会移动到原位置下的子目录，遇到重名跳过，已成功的移动会保留。书签可撤销。
