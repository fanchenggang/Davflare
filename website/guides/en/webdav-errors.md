# Troubleshoot WebDAV errors 401, 403, 404, 413 and 507

Use a read-only directory request to separate sign-in problems from a missing path, an oversized upload or a full drive.

## Check the endpoint first

Run this in a terminal with curl. Replace the host and username. Enter the password at the prompt. A working directory normally returns `207 Multi-Status` and XML. A `200` HTML login page suggests a different route.

```sh
curl -i -u USERNAME -X PROPFIND -H "Depth: 0" https://drive.example.com/webdav/
```

## 401 or 403

For `401` check the deployment credentials and whether the reverse proxy forwards Authorization. For `403` with `WebDAV protocol is not enabled`, check both username and password in the deployed environment. An HTML denial may instead come from a proxy.

## 404 or an empty directory

Confirm the WebDAV switch, trailing slash and path case. Try the root before a nested directory. A `404` inside a `207` propstat can mean a missing property even when the file exists.

## 413 or 507 on upload

Retry with a tiny new file. For `413` use the browser’s multipart upload for files of 100 MB or more. Check the proxy limit for smaller files. For `507` review [capacity and pending uploads](../r2-storage-costs/).
