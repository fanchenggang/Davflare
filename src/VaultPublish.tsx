import { useState } from "react";
import { Alert, Button, Checkbox, FormControlLabel, Stack, TextField, Typography } from "@mui/material";
import { fetchPath } from "./app/transfer";
import { getLang } from "./app/strings";
import type { FileItem } from "./app/types";
import type { NotifyFn } from "./app/notify";
import PublishDocsDialog, { type DocsPublishSource } from "./PublishDocsDialog";

export default function VaultPublish({ onNotify }: { onNotify: NotifyFn }) {
  const zh = getLang() === "zh";
  const [path, setPath] = useState("");
  const [files, setFiles] = useState<FileItem[]>();
  const [selected, setSelected] = useState<string[]>([]);
  const [source, setSource] = useState<DocsPublishSource | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const dir = path.trim().replace(/^\/+|\/+$/g, "");
  async function check() {
    setLoading(true);
    setFiles(undefined);
    setSelected([]);
    setError(false);
    try {
      if (!dir || dir.split("/").some((p) => !p || p.startsWith(".") || p === "_$flaredrive$"))
        throw Error();
      const items = await fetchPath(dir + "/");
      setFiles(
        items.filter(
          (f) =>
            !f.isDir &&
            !f.name.startsWith(".") &&
            /\.md$/i.test(f.name) &&
            f.key === dir + "/" + f.name,
        ),
      );
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }
  return (
    <Stack gap={1} mt={2}>
      <Typography variant="subtitle2">
        {zh ? "检查同步并发布笔记" : "Check sync and publish notes"}
      </Typography>
      <Typography variant="body2">
        {zh
          ? "先在设备执行同步，再核对云端修改时间。只列当前目录，发布时包含所选笔记引用的目录内图片。"
          : "Sync on each device, then compare the server timestamps. Only this folder is listed. Referenced images in scope are published too."}
      </Typography>
      <TextField
        size="small"
        disabled={loading}
        label={zh ? "云端笔记目录" : "Vault folder"}
        placeholder="Vault/Public"
        value={path}
        onChange={(e) => {
          setPath(e.target.value);
          setFiles(undefined);
          setError(false);
        }}
      />
      <Button disabled={loading || !dir} onClick={check}>
        {zh ? "检查云端笔记" : "Check cloud notes"}
      </Button>
      {error && (
        <Alert severity="error">
          {zh
            ? "检查 WebDAV、目录名称和设备连接。"
            : "Check WebDAV, folder name and device connection."}
        </Alert>
      )}
      {files && (
        <>
          {!files.length && (
            <Alert severity="info">
              {zh
                ? "此目录没有可发布的 Markdown，请检查设备同步目录。"
                : "No Markdown files. Check the sync directory."}
            </Alert>
          )}
          <Stack maxHeight={230} overflow="auto">
            {files.map((f) => (
              <FormControlLabel
                sx={{ overflowWrap: "anywhere" }}
                key={f.key}
                label={f.name + " · " + f.uploaded}
                control={
                  <Checkbox
                    checked={selected.includes(f.key)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked ? [...selected, f.key] : selected.filter((k) => k !== f.key),
                      )
                    }
                  />
                }
              />
            ))}
          </Stack>
          <Button
            disabled={!selected.length}
            onClick={() =>
              setSource({
                kind: "files",
                files: files.filter((f) => selected.includes(f.key)),
                ignored: 0,
                title: dir.split("/").pop()!,
              })
            }
          >
            {zh ? "预览发布范围" : "Review publication"} ({selected.length})
          </Button>
        </>
      )}
      {source && (
        <PublishDocsDialog open onNotify={onNotify} onClose={() => setSource(null)} source={source} />
      )}
    </Stack>
  );
}
