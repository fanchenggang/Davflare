import { strings } from "./app/strings";
import { useState } from "react";
import { Alert, Button, Checkbox, FormControlLabel, Stack, TextField, Typography } from "@mui/material";
import { fetchPath } from "./app/transfer";
import type { FileItem } from "./app/types";
import type { NotifyFn } from "./app/notify";
import PublishDocsDialog, { type DocsPublishSource } from "./PublishDocsDialog";

export default function VaultPublish({ onNotify }: { onNotify: NotifyFn }) {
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
        {strings.vaultPublishCheckSyncAndPublishNotes}
      </Typography>
      <Typography variant="body2">
        {strings.vaultPublishSyncOnEachDeviceThenCompare}
      </Typography>
      <TextField
        size="small"
        disabled={loading}
        label={strings.vaultPublishVaultFolder}
        placeholder="Vault/Public"
        value={path}
        onChange={(e) => {
          setPath(e.target.value);
          setFiles(undefined);
          setError(false);
        }}
      />
      <Button disabled={loading || !dir} onClick={check}>
        {strings.vaultPublishCheckCloudNotes}
      </Button>
      {error && (
        <Alert severity="error">
          {strings.vaultPublishCheckWebDAVFolderNameAndDevice}
        </Alert>
      )}
      {files && (
        <>
          {!files.length && (
            <Alert severity="info">
              {strings.vaultPublishNoMarkdownFilesCheckTheSync}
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
            {strings.vaultPublishReviewPublication} ({selected.length})
          </Button>
        </>
      )}
      {source && (
        <PublishDocsDialog open onNotify={onNotify} onClose={() => setSource(null)} source={source} />
      )}
    </Stack>
  );
}
