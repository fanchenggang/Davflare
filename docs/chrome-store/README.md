# Davflare Chrome 网上应用店提交材料

商店只维护一个条目。安装会替换新标签页，首次打开引导选择完整书签库或轻量首页，在设置里可以切换。更新不会再次弹出引导。安装包不修改默认搜索引擎。

在仓库根目录运行 `npm ci` 和 `npm run package:store`，向[开发者后台](https://chrome.google.com/webstore/devconsole)上传 `dist-extension/chrome-store/davflare-chrome-store.zip`。保留现有 GitHub Release 的独立打包流程。不要上传整个资料目录或旧版 ZIP。

| 后台字段 | 内容 |
| --- | --- |
| 默认语言 | English，另添加简体中文 |
| 类别 | Tools（工具，按后台可用分类选择） |
| 主页 | https://davflare.com/ |
| 支持 | https://github.com/fanchenggang/Davflare/issues |
| 隐私政策 | https://github.com/fanchenggang/Davflare/blob/extension-privacy/docs/extension-privacy.md |
| 图标 | icon128.png |
| 截图 | 每个语言目录按 01 至 04 上传，1280 × 800，示例数据 |
| 远程代码 | No. Scripts and the embedded drive bundle ship in the ZIP. WebDAV, server and optional model responses are processed as data. |

## 中文商店详情

Davflare 会替换 Chrome 的新标签页，让你打开新标签就能找回收藏。首次安装可选完整书签库或轻量首页，之后可在「设置 → 新标签页」切换。

默认推荐连接自己的 Davflare 实例，其次可选择独立 WebDAV。没有服务器也可选择「本地体验」，仅保存在当前浏览器，卸载前请导出 JSON 备份。扩展不提供托管空间。远程服务器需支持 HTTPS，独立 WebDAV 需支持 Basic 认证、MKCOL、ETag 和条件写入。

• 完整书签库支持文件夹、标签、备注、拼音和站点搜索，能查看重复项、稍后阅读和回收站。
• 轻量首页显示置顶、待读和最近打开的书签。搜索范围覆盖整个书签库。
• 用工具栏、右键菜单或快捷键收藏页面，保存选中文字和图片链接，也可主动保存页面封面或快照。
• 把一组标签页保存为工作区，需要时再打开。地址栏输入 df 和空格可搜索本机缓存。
• 可按需授权导入或写回 Chrome 书签。Davflare 模式还支持访问同一实例的网盘和发布导航站。

启用服务器模式后，书签及保存的内容同步到所选服务器。体验数据仅在主动导入并确认后复制到服务器。扩展会在本机比对标签页网址和书签，显示已收藏标记。外部 AI 可选，需自行配置服务并确认发送书签标题、标签和搜索词，服务商可能收费。安装后若要恢复浏览器原来的新标签页，可在 Chrome 中停用或移除扩展。

## English store description

Davflare replaces Chrome’s new tab page with your searchable bookmark library. Choose Full library or Quick access when you install it. Change the layout later under Settings → New tab.

Connect your own Davflare instance (recommended) or use standalone WebDAV. Select Local trial to try the library in this browser without a server. Export a JSON backup before uninstalling. Hosting is not included. Remote servers require HTTPS. Standalone WebDAV must support Basic authentication, MKCOL, ETags and conditional writes.

• Organize bookmarks with folders, tags, notes and a reading queue. Find duplicates or recover deleted links from the trash.
• Open pinned and recently used links in Quick access, or search the entire library by title, tag or domain.
• Save a page from the toolbar or context menu. Clip selected text or image links, and capture a cover or page snapshot when needed.
• Save tabs as a workspace and restore them together. Type df followed by a space in the address bar to search the local cache.
• Import or write Chrome bookmarks after granting permission. Davflare mode also lets you access files and publish a link directory on the same instance.

In server modes, saved content syncs to your chosen server. Importing local trial bookmarks requires confirmation. Tab URLs are compared with your local cache to show a saved badge. Optional external AI sends titles, tags and search queries to a provider you configure and confirm. Provider fees may apply. Disable or remove the extension in Chrome to restore your previous new tab page.

## Privacy practices

### Single purpose

Make a user-controlled bookmark library available on the new tab page so users can capture, organize, sync and reopen saved web resources.

### Permission justifications

| Permission | English text for the dashboard |
| --- | --- |
| storage | Cache bookmarks, queue pending saves, retain encrypted server credentials locally, and sync preferences such as the endpoint, directory and filter presets through Chrome. |
| activeTab | Read the current page after a user gesture to save or clip it and capture a visible cover on request. |
| contextMenus | Offer user-initiated actions to save a page, link, selection or image URL to the library. |
| favicon | Display site icons from Chrome’s local favicon service next to saved links. |
| notifications | Report the result of a save action or an error when the popup is closed. |
| tabs | Compare tab URLs to the local library for the saved badge, collect titles and URLs when saving a workspace, and open or restore selected links. |
| tabGroups | Read group names and colors when saving a window and restore group metadata when reopening saved tabs or applying grouping rules. |
| scripting | Run packaged scripts for user-requested clipping, page snapshots and the save panel on sites enabled by the user. |
| bookmarks (optional) | Read or write the browser’s bookmark tree only when the user chooses import or export and approves the request. |
| Host permissions (optional) | Users supply their own Davflare, WebDAV or AI endpoint and choose sites for the save panel and snapshots. Request individual origins as needed. HTTP supports loopback services and user-selected HTTP pages. No hosts are granted at installation. |

### Data disclosures to review

- **Authentication information** covers account credentials and optional provider keys. **Personally identifiable information** may include usernames or email addresses used as logins.
- **Web history** covers saved URLs, titles, timestamps and tab workspaces. **User activity** covers bookmark opens and saved tab groups. **Website content** includes clips, snapshots, covers, notes and selected page text.
- Check the dashboard definitions against the actual release and any additional services the publisher enables. Avoid a blanket declaration of no user data. Review the Limited Use certifications before signing. Do not enter production credentials into a public field.

## Reviewer instructions

For a server-free test, choose Local trial in Settings, click Start local trial, then follow steps 2–4 to verify persistence after reopening. To test sync, use your own Davflare instance. There is no Davflare cloud account or paid subscription. Please use an isolated test server and a disposable browser profile. The public website demo is not a WebDAV server.

1. Install the extension. Choose Quick access and continue to Settings. Select Davflare, enter the test server origin, set the directory to cws-test and choose Bookmark library. Enter the test credentials. Click Test connection, grant only this server and save.
2. Visit https://example.org/ and use the toolbar popup to save the page with the tag Sample. Open a new tab and search for Sample. Open Full library, edit the note and reload to verify sync.
3. In Settings → New tab, select Full library. Open another new tab and confirm that the library opens directly. No external AI key, import permission or public sharing is required.
4. Delete the test bookmark and empty the test trash. Revoke the server permission or remove the extension.

If no remote test account is available, a local Davflare instance can be run on a disposable computer with Git and Node.js 24. The commands use an isolated temporary directory, local storage and a random local password. No Cloudflare login or deployment is required.

```sh
workdir=$(mktemp -d) && cd "$workdir"
git clone https://github.com/fanchenggang/Davflare.git app && cd app
git checkout 3caba49cde384f8a2919d86d174e04248e200f1d
npm ci && npm run build
umask 077
node -e 'console.log("WEBDAV_USERNAME=reviewer\nWEBDAV_PASSWORD="+require("node:crypto").randomBytes(24).toString("hex"))' > .dev.vars
cat .dev.vars
npm run dev -- --ip 127.0.0.1 --port 8788
```

Enter http://127.0.0.1:8788 as the Davflare instance and use the two values printed locally. Stop the local process with Ctrl+C after review. Delete the temporary checkout and its local test data when finished.

## 提交前核对

- [开发者注册](https://developer.chrome.com/docs/webstore/register)需要开发者邮箱和一次性注册费。发布前开启[两步验证](https://developer.chrome.com/docs/webstore/program-policies/two-step-verification)，并完成后台显示的账号或交易者身份要求。
- 确认开发者联系信息、可见性、分发地区和数据声明。测试说明支持自建服务。若提供在线审核账号，仅在后台专用测试字段填写隔离的短期账号，不使用个人或生产账号。
- 2.3.0 提交前，先将包含本地体验说明的隐私政策发布到专用分支。上传前确认[隐私政策](https://github.com/fanchenggang/Davflare/blob/extension-privacy/docs/extension-privacy.md)仍可匿名访问。保留 extension-privacy 分支。
- [官方提交步骤](https://developer.chrome.com/docs/webstore/publish) · [图片要求](https://developer.chrome.com/docs/webstore/images) · [权限和隐私字段](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy) · [审核说明](https://developer.chrome.com/docs/webstore/cws-dashboard-test-instructions)
