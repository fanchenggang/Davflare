# Share files from an external drive

[中文](mounts-guide.zh-CN.md) · [Deployment and adapters](mounts.md) · [README](../README.md)

Connect a folder on another drive to browse, preview and share its files in the Davflare web app. The files stay on the original drive. Use that drive to upload, rename or delete files. **R2-only users can skip setup. Existing R2 shares and ZIP downloads keep working.**

Received a link? Skip to [Open a shared link](#open-a-shared-link).

## Connect your first drive

Sign in to the web app as the owner and open **Settings → External storage → Add storage**. If the section is missing, ask the operator to [configure `MOUNTS_KEY` and redeploy](mounts.md#connect-a-drive), then refresh. The browser extension does not show this section.

Suppose your drive has an installer called `app.apk` and a folder called `Manuals` inside `/releases`. To show both at the top of your mount, use these settings.

| Field | Example | What to enter |
| --- | --- | --- |
| Storage type | WebDAV | Choose this for a drive with a WebDAV endpoint |
| Display name | Product releases | Pick a recognizable name. You can connect the same drive more than once |
| Service URL | `https://dav.example.org/webdav` | Replace this with your publicly reachable WebDAV endpoint. A sign-in page or share link will not work |
| Username and Password | Read-only drive account and app password | Use the drive's credentials. Keep them out of the URL |
| Root directory | `/releases` | Relative to the service URL. If the URL already points to `/releases`, enter `/` |

Leave **Enabled** on and click **Test connection**. After you see “Connected. Root directory is readable.”, click **Save**. Testing alone does not save the mount. Open **External storage → Product releases** and check for `app.apk` and `Manuals`.

If your operator has installed an adapter, choose **Cloudflare Worker**. Select the service binding and enter the profile ID and root directory supplied by the operator. For the [sample adapter](../examples/mount-worker/worker.js), use `MOUNT_WORKER_EXAMPLE`, profile `demo` and root `/`. After saving, open `docs/你好.txt` to check the connection.

## Choose a file or folder

| What guests should see | Use Share on | What happens later |
| --- | --- | --- |
| The latest installer | `app.apk` | Replace the file at the same path. The next request to the link serves the new version |
| All manuals | `Manuals` | Guests can browse descendants, including future additions. The adjacent `app.apk` stays outside the share |
| One specific release | A separate file such as `app-1.0.apk` | Keep that file in place and give later releases different filenames |

**A folder share includes future additions.** Create a dedicated release folder on the drive and keep drafts and private files outside it.

1. Open the mount under **External storage**. Click **Share** on the right of the target row. Clicking a filename previews or downloads it. Clicking a folder opens it.
2. Choose **Expiry**. The default is **No expiry**. You can also choose 1, 7 or 30 days. Optionally enter a 4–32 character access code.
3. Click **Create link → Copy link**. Only the URL is copied. Save the code separately before clicking **Done** and give it to the recipient. The share list shows only “Protected”. If you lose the code, revoke the old link and create a new one.
4. Open the link in a private browser window to check which files a guest can see.

## Open a shared link

Guests can open the link without signing in to either service. If prompted, enter the code from the sender and click **Extract**. Browse folders and select a file to see its details and a preview where supported. Click **Download** to save that file. External folders do not offer ZIP downloads.

## Pause or stop sharing

| Action | Effect on links |
| --- | --- |
| Open **Shares → External shares**, click **Revoke** and confirm | Only that link stops working. The next request fails even for a guest who already entered the code |
| Open the mount in **Settings → External storage**, turn off **Enabled** and save | All shares on that mount pause. Re-enabling restores unexpired, unrevoked links if their targets are unchanged |
| Change only the display name and leave both login fields blank | Credentials and links are retained |
| Change the service URL, root, credentials, binding or profile ID, or remove the mount | Previous links stop working. Share again if needed. The drive keeps the files |

Moving or deleting an item on the drive may interrupt access temporarily. Recreating the same kind of item at the same path can restore access. **Revoke the link to stop sharing permanently.** Revoking cannot remove copies that guests have already downloaded.

## Troubleshooting

| Symptom | What to try |
| --- | --- |
| Connection test fails | Check the HTTPS URL, root directory and read permissions. The endpoint must answer WebDAV requests directly without redirecting to a login page |
| Worker option or binding unavailable | Ask the operator to check the [Service Binding](mounts.md#service-binding-adapters) for this environment |
| A file has no preview | Download it. Previews depend on the file type and browser. The owner app previews text up to 2 MiB and other supported files up to 64 MiB. Guest text previews require a known size of at most 512 KiB |
| A listing looks out of date | Click **Refresh** in the folder or reopen the guest link. Create a new link if the item's path changed |
| A directory is too large | WebDAV reads the full upstream listing for each page, with a 4 MiB response limit. Split the directory on the drive or mount a smaller subfolder |
