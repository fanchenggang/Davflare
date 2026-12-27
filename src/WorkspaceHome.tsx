import { CollectionShelf } from "./CollectionControls";
import { useEffect, useState } from "react";
import { Box, Button, ButtonBase, Stack, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import {
  ArrowForward,
  BookmarkBorder,
  CloudUploadOutlined,
  Folder,
  Language,
  Search,
  SettingsOutlined,
} from "@mui/icons-material";
import MimeIcon from "./MimeIcon";
import { getLang, strings } from "./app/strings";
import { Route } from "./app/route";
import { FolderShortcut } from "./app/shortcuts";
import { RecentEntry } from "./app/recent";
import { useFeatures } from "./app/features";
import { listSites, siteUrl, type SitesResponse } from "./app/sites";
import { useBookmarkSync } from "./useBookmarkSync";

function Bookmarks({ user }: { user: string }) {
  const { entries: bookmarks, l, error, pending, reload } = useBookmarkSync(user);
  const entries = bookmarks
    ?.filter((x) => !x.deleted && /^https?:\/\//i.test(x.url))
    .sort((a, b) => b.added - a.added)
    .slice(0, 4);
  return (
    <>
      <Typography variant="body2" color="text.secondary">
        {error ||
          (!entries
            ? l("正在读取…", "Loading…")
            : !entries.length
              ? l(
                  "在书签库添加网页，或用浏览器扩展导入收藏。",
                  "Add links in the library or import them with the extension.",
                )
              : "")}
      </Typography>
      {error && !pending && (
        <Button onClick={() => reload((n) => n + 1)}>
          {l("重试", "Retry")}
        </Button>
      )}
      {entries?.map((x) => (
        <Row
          key={x.id}
          href={x.url}
          label={x.title || x.url}
          detail={window.DavflareLibraryTools.domainOf(x.url)}
          icon={<BookmarkBorder />}
        />
      ))}
    </>
  );
}
function Sites() {
  const [data, setData] = useState<SitesResponse | null>(),
    [retry, setRetry] = useState(0);
  const zh = getLang() === "zh";
  useEffect(() => {
    let valid = true;
    setData(undefined);
    void listSites().then(
      (s) => {
        if (valid) setData(s);
      },
      () => {
        if (valid) setData(null);
      },
    );
    return () => {
      valid = false;
    };
  }, [retry]);
  if (data === null)
    return (
      <Button onClick={() => setRetry((n) => n + 1)}>
        {zh ? "重新加载站点" : "Retry loading sites"}
      </Button>
    );
  if (!data?.sites.length || !data.sitesHost)
    return (
      <Typography variant="body2" color="text.secondary">
        {!data
          ? "…"
          : zh
            ? "从文件夹发布相册或知识库。"
            : "Publish an album or documentation from a folder."}
      </Typography>
    );
  return (
    <>
      {data.sites.slice(0, 4).map((item) => (
        <Row
          key={item.slug}
          label={item.slug}
          detail={data.sitesHost!}
          href={siteUrl(data.sitesHost, item.slug) || undefined}
          icon={<Language />}
        />
      ))}
    </>
  );
}
function Row({
  icon,
  label,
  detail,
  href,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  detail?: string;
  href?: string;
  onClick?: () => void;
}) {
  return (
    <ButtonBase
      {...(href
        ? { href, target: "_blank", rel: "noopener noreferrer" }
        : { onClick })}
      title={label}
      sx={{
        display: "flex",
        justifyContent: "flex-start",
        gap: 1.4,
        px: 1,
        py: 1.15,
        borderRadius: 2,
        width: "100%",
        minHeight: 46,
        textAlign: "left",
        "&:hover,&:focus-visible": { bgcolor: "action.hover" },
        "& svg": { color: "primary.main" },
      }}
    >
      {icon}
      <Box minWidth={0}>
        <Typography noWrap variant="body2" fontWeight={600}>
          {label}
        </Typography>
        {detail && (
          <Typography
            noWrap
            variant="caption"
            component="div"
            color="text.secondary"
          >
            {detail}
          </Typography>
        )}
      </Box>
    </ButtonBase>
  );
}
export default function WorkspaceHome({
  user,
  recents,
  shortcuts,
  openRecent,
  openFolder,
  search,
  library,
  navigate,
  upload,
  clear,
}: {
  user: string;
  recents: RecentEntry[];
  shortcuts: FolderShortcut[];
  openRecent: (item: RecentEntry) => void;
  openFolder: (item: FolderShortcut) => void;
  search: () => void;
  library?: () => void;
  navigate: (route: Route) => void;
  upload: () => void;
  clear: () => void;
}) {
  const zh = getLang() === "zh",
    { flags, config } = useFeatures();
  const surface = {
    minWidth: 0,
    bgcolor: "background.paper",
    border: "1px solid",
    borderColor: "divider",
    borderRadius: "18px",
    p: 2,
  };
  const files = () => navigate({ kind: "folder", path: "" });
  return (
    <Box
      id="main-content"
      tabIndex={-1}
      sx={{
        overflowY: "auto",
        flex: 1,
        pb: 10,
        background: (t) =>
          "linear-gradient(165deg," +
          alpha(t.palette.primary.main, 0.08) +
          ",transparent 42%)",
      }}
    >
      <Box
        sx={{
          maxWidth: 1120,
          mx: "auto",
          px: { xs: 2, md: 4 },
          pt: { xs: 3, md: 5 },
        }}
      >
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          gap={1}
          flexWrap="wrap"
        >
          <Typography variant="h5" fontWeight={750}>
            {zh ? "个人工作台" : "My workspace"}
          </Typography>
          <Button
            startIcon={<SettingsOutlined />}
            onClick={() => navigate({ kind: "settings" })}
          >
            {zh ? "启动页设置" : "Startup settings"}
          </Button>
        </Stack>
        <Stack direction={{ xs: "column", sm: "row" }} gap={1.5} my={2.5}>
          <ButtonBase
            onClick={search}
            sx={{
              ...surface,
              flex: 1,
              justifyContent: "flex-start",
              gap: 1.5,
              color: "text.secondary",
              "&:hover,&:focus-visible": { borderColor: "primary.main" },
            }}
          >
            <Search />
            {library
              ? zh
                ? "搜索文件、书签和命令"
                : "Search files, bookmarks and actions"
              : zh
                ? "搜索文件和命令"
                : "Search files and actions"}
            <Typography
              variant="caption"
              sx={{ ml: "auto", display: { xs: "none", sm: "block" } }}
            >
              ⌘ / Ctrl K
            </Typography>
          </ButtonBase>
          <Button
            variant="contained"
            startIcon={<CloudUploadOutlined />}
            onClick={upload}
          >
            {zh ? "上传到根目录" : "Upload to root"}
          </Button>
        </Stack>
        <CollectionShelf go={navigate}/>
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          mb={1}
        >
          <Typography variant="subtitle1" fontWeight={700}>
            {zh ? "最近使用" : "Recently opened"}
          </Typography>
          {!!recents.length && (
            <Button size="small" onClick={clear}>
              {zh ? "清除记录" : "Clear history"}
            </Button>
          )}
        </Stack>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: recents.length
              ? { xs: "repeat(2,minmax(0,1fr))", md: "repeat(4,minmax(0,1fr))" }
              : "1fr",
            gap: 1.5,
          }}
        >
          {recents.slice(0, 4).map((item) => (
            <ButtonBase
              key={item.key}
              title={item.key}
              onClick={() => openRecent(item)}
              sx={{
                ...surface,
                p: { xs: 1.25, sm: 2 },
                flexDirection: "column",
                alignItems: "stretch",
                gap: 1,
                textAlign: "left",
                "&:hover,&:focus-visible": { borderColor: "primary.main" },
              }}
            >
              <Box
                sx={{
                  display: "grid",
                  placeItems: "center",
                  bgcolor: "action.hover",
                  color: "primary.main",
                  borderRadius: "10px",
                  height: { xs: 42, sm: 70 },
                }}
              >
                <MimeIcon name={item.name} contentType={item.isDir?"application/x-directory":""} />
              </Box>
              <Typography noWrap fontWeight={600} variant="body2">
                {item.name}
              </Typography>
            </ButtonBase>
          ))}
          {!recents.length && (
            <Box sx={surface}>
              <Row
                icon={<Folder />}
                label={zh ? "打开网盘" : "Open drive"}
                detail={
                  zh
                    ? "打开过的文件和文件夹将在这里显示。"
                    : "Files and folders you open will appear here."
                }
                onClick={files}
              />
            </Box>
          )}
        </Box>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,260px),1fr))",
            gap: 2,
            mt: 2,
          }}
        >
          <Box sx={surface}>
            <Button endIcon={<ArrowForward />} onClick={files}>
              {zh ? "常用文件夹" : "Quick access"}
            </Button>
            {shortcuts.length ? (
              shortcuts.map((f) => (
                <Row
                  key={f.path}
                  icon={<Folder />}
                  label={f.name}
                  detail={f.path}
                  onClick={() => openFolder(f)}
                />
              ))
            ) : (
              <Typography color="text.secondary" variant="body2">
                {zh
                  ? "在网盘中固定文件夹，方便下次打开。"
                  : "Pin a folder in Files to keep it here."}
              </Typography>
            )}
          </Box>
          {library && (
            <Box sx={surface}>
              <Button endIcon={<ArrowForward />} onClick={library}>
                {zh ? "最近收藏" : "Latest bookmarks"}
              </Button>
              {config.username === user && <Bookmarks user={user} />}
            </Box>
          )}
          {flags.sites && (
            <Box sx={surface}>
              <Button
                endIcon={<ArrowForward />}
                onClick={() => navigate({ kind: "sites" })}
              >
                {strings.sitesSection}
              </Button>
              {config.username === user && <Sites />}
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  );
}
