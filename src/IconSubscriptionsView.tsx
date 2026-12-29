import { useEffect, useMemo, useState } from "react";
import { Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, Divider, FormControlLabel, List, ListItem, ListItemText, MenuItem, Select, Stack, TextField, Typography } from "@mui/material";
import { AddPhotoAlternate, ContentCopy, DeleteOutline, Download, Edit, ImportExport, LibraryAdd, LibraryAddCheck, Link as LinkIcon, Publish, Save, UploadFile } from "@mui/icons-material";
import { HostedImage, listImages, renameImage } from "./app/images";
import { authFetch } from "./app/auth";
import { getLocale } from "./app/strings";
import { NotifyFn } from "./app/notify";
import { errorMessage } from "./app/utils";

type IconEntry = { name: string; url: string };
type Subscription = { name: string; description: string; icons: IconEntry[] };
type SubscriptionLink = { id: string; url: string; name: string };
const LINKS_KEY = "davflare.iconSubscriptionLinks";
const STORAGE_KEY = "davflare.iconSubscriptions";
const empty: Subscription = { name: "我的图标库", description: "常用应用图标合集", icons: [] };
const text = (zh: string, en: string) => getLocale() === "zh" ? zh : en;

function withoutExtension(name: string) { return name.replace(/\.[^/.]+$/, "").trim(); }
function readLibraries(): Subscription[] {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}
function downloadJson(filename: string, value: Subscription) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob); link.download = filename || "icon-library.json"; link.click();
  URL.revokeObjectURL(link.href);
}

export default function IconSubscriptionsView({ onNotify }: { onNotify: NotifyFn }) {
  const [libraries, setLibraries] = useState<Subscription[]>(readLibraries);
  const [selected, setSelected] = useState(0);
  const [images, setImages] = useState<HostedImage[]>([]);
  const [editor, setEditor] = useState<Subscription>(readLibraries()[0] || empty);
  const [renameTarget, setRenameTarget] = useState<HostedImage | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [importValue, setImportValue] = useState("");
  const [selectedImages, setSelectedImages] = useState<string[]>([]);
  const [links, setLinks] = useState<SubscriptionLink[]>(() => { try { const value = JSON.parse(localStorage.getItem(LINKS_KEY) || "[]"); return Array.isArray(value) ? value : []; } catch { return []; } });
  const [linkBusy, setLinkBusy] = useState(false);
  const [linksOpen, setLinksOpen] = useState(false);
  const [linkToDelete, setLinkToDelete] = useState<SubscriptionLink | null>(null);
  const [deleteLibraryOpen, setDeleteLibraryOpen] = useState(false);

  useEffect(() => { listImages().then((data) => setImages(data.images)).catch((error) => onNotify(errorMessage(error), "error")); }, [onNotify]);
  const selectedLibrary = libraries[selected];
  const saveLibraries = (next: Subscription[]) => { setLibraries(next); localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); };
  const saveLinks = (next: SubscriptionLink[]) => { setLinks(next); localStorage.setItem(LINKS_KEY, JSON.stringify(next)); };
  const save = () => {
    if (!editor.name.trim()) return onNotify(text("请输入订阅库名字", "Enter a library name"), "error");
    const next = libraries.slice(); next[selected] = { ...editor, name: editor.name.trim() }; saveLibraries(next);
    onNotify(text("订阅库已保存", "Library saved"), "success");
  };
  const addLibrary = () => { const next = [...libraries, { ...empty, name: text("新图标库", "New icon library"), icons: [] }]; saveLibraries(next); setSelected(next.length - 1); setEditor(next[next.length - 1]); };
  const deleteLibrary = async () => {
    const target = libraries[selected];
    if (!target) return;
    const link = links.find((item) => item.name === target.name);
    if (link) {
      const response = await authFetch(`/api/icon-subscriptions?id=${encodeURIComponent(link.id)}`, { method: "DELETE" });
      if (!response.ok) return onNotify(text("订阅链接删除失败，未删除订阅库", "Could not delete the subscription link"), "error");
      saveLinks(links.filter((item) => item.id !== link.id));
    }
    const next = libraries.filter((_, index) => index !== selected);
    saveLibraries(next);
    const index = Math.max(0, Math.min(selected, next.length - 1));
    setSelected(index);
    setEditor(next[index] || empty);
    onNotify(text("订阅库已删除", "Library deleted"), "success");
  };
  const included = (image: HostedImage) => Boolean(image.url && editor.icons.some((icon) => icon.url === image.url));
  const addImage = (image: HostedImage) => {
    if (!image.url || included(image)) return;
    setEditor((current) => ({ ...current, icons: [...current.icons, { name: withoutExtension(image.name), url: image.url! }] }));
  };
  const addSelected = () => {
    const additions = images.filter((image) => selectedImages.includes(image.id) && image.url && !included(image)).map((image) => ({ name: withoutExtension(image.name), url: image.url! }));
    setEditor((current) => ({ ...current, icons: [...current.icons, ...additions] }));
    setSelectedImages([]);
  };
  const toggleImage = (id: string) => setSelectedImages((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  const createLink = async () => {
    if (!selectedLibrary) return onNotify(text("请先保存订阅库", "Save the library first"), "error");
    if (!editor.name.trim()) return onNotify(text("请输入订阅库名字", "Enter a library name"), "error");
    const savedLibraries = libraries.slice();
    savedLibraries[selected] = { ...editor, name: editor.name.trim() };
    saveLibraries(savedLibraries);
    setLinkBusy(true);
    try {
      const existing = links.find((link) => link.name === editor.name);
      const response = await authFetch("/api/icon-subscriptions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: existing?.id, subscription: editor }) });
      if (!response.ok) throw new Error((await response.text()) || "Failed to publish subscription");
      const result = await response.json() as { id: string; url: string };
      const next = links.filter((link) => link.id !== result.id);
      saveLinks([...next, { ...result, name: editor.name }]);
      onNotify(text("订阅链接已更新", "Subscription link updated"), "success");
    } catch (error) { onNotify(errorMessage(error), "error"); }
    finally { setLinkBusy(false); }
  };
  const deleteLink = async (link: SubscriptionLink) => {
    try {
      const response = await authFetch(`/api/icon-subscriptions?id=${encodeURIComponent(link.id)}`, { method: "DELETE" });
      if (!response.ok) throw new Error((await response.text()) || "Failed to delete subscription link");
      saveLinks(links.filter((item) => item.id !== link.id));
      onNotify(text("订阅链接已删除", "Subscription link deleted"), "success");
    } catch (error) { onNotify(errorMessage(error), "error"); }
  };
  const rename = async () => {
    if (!renameTarget || !renameValue.trim()) return;
    try { const updated = await renameImage(renameTarget.id, renameValue); setImages((current) => current.map((item) => item.id === updated.id ? updated : item)); setRenameTarget(null); onNotify(text("图片已重命名", "Image renamed"), "success"); }
    catch (error) { onNotify(errorMessage(error), "error"); }
  };
  const importLibrary = () => {
    try { const parsed = JSON.parse(importValue) as Subscription; if (!parsed.name || !Array.isArray(parsed.icons)) throw new Error("invalid"); const next = [...libraries, { name: String(parsed.name), description: String(parsed.description || ""), icons: parsed.icons.map((icon) => ({ name: withoutExtension(String(icon.name)), url: String(icon.url) })) }]; saveLibraries(next); setSelected(next.length - 1); setEditor(next[next.length - 1]); setImportOpen(false); setImportValue(""); onNotify(text("订阅库已导入", "Library imported"), "success"); }
    catch { onNotify(text("JSON 格式不正确", "Invalid JSON library"), "error"); }
  };
  const copyText = async (value: string, message: string) => { try { await navigator.clipboard.writeText(value); onNotify(message, "success"); } catch { onNotify(text("复制失败", "Copy failed"), "error"); } };
  const json = useMemo(() => JSON.stringify(editor, null, 2), [editor]);
  return <Box sx={{ p: 2, overflowY: "auto", flexGrow: 1 }}>
    <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" flexWrap="wrap"><Typography variant="h6">{text("JSON 订阅库", "JSON icon libraries")}</Typography><Button variant="outlined" startIcon={<LibraryAdd />} onClick={addLibrary}>{text("新建库", "New library")}</Button></Stack>
    <Typography variant="body2" color="text.secondary" sx={{ mt: .5, mb: 2 }}>{text("从下方图床选择图标并管理公开订阅链接。", "Choose icons from the image host and manage public subscription links.")}</Typography>
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ xs: "stretch", sm: "center" }} sx={{ mb: 2 }}><Select size="small" value={selected} onChange={(event) => { const index = Number(event.target.value); setSelected(index); setEditor(libraries[index] || empty); }} displayEmpty sx={{ width: { xs: "100%", sm: 320 } }}>{libraries.length === 0 && <MenuItem value={0}>{text("新建或导入一个订阅库", "Create or import a library")}</MenuItem>}{libraries.map((library, index) => <MenuItem key={`${library.name}-${index}`} value={index}>{library.name}</MenuItem>)}</Select><Button variant="contained" startIcon={<Save />} onClick={save}>{text("保存当前库", "Save library")}</Button>{selectedLibrary && <Button variant="outlined" color="error" startIcon={<DeleteOutline />} onClick={() => setDeleteLibraryOpen(true)}>{text("删除库", "Delete library")}</Button>}</Stack>
    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}><Button variant="contained" startIcon={<Publish />} disabled={!selectedLibrary || linkBusy} onClick={() => void createLink()}>{linkBusy ? text("发布中…", "Publishing…") : links.some((link) => link.name === editor.name) ? text("更新订阅链接", "Update subscription") : text("发布订阅链接", "Publish subscription")}</Button><Button variant="outlined" startIcon={<LinkIcon />} onClick={() => setLinksOpen(true)}>{text("管理订阅链接", "Manage links")}</Button><Button variant="outlined" startIcon={<ImportExport />} onClick={() => setImportOpen(true)}>{text("导入 JSON", "Import JSON")}</Button><Button variant="outlined" startIcon={<Download />} onClick={() => downloadJson(editor.name + ".json", editor)}>{text("导出 JSON", "Export JSON")}</Button></Stack>
    <Stack spacing={1.5} sx={{ maxWidth: 680, mb: 3 }}><TextField label={text("订阅库名字", "Library name")} value={editor.name} onChange={(event) => setEditor({ ...editor, name: event.target.value })} /><TextField label={text("描述", "Description")} value={editor.description} onChange={(event) => setEditor({ ...editor, description: event.target.value })} multiline minRows={2} /></Stack>
    <Divider sx={{ mb: 1 }} /><Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "stretch", sm: "center" }} justifyContent="space-between" spacing={0.5} flexWrap="wrap"><Typography variant="subtitle1" sx={{ fontWeight: 700 }}>{text("图床图片", "Hosted images")}</Typography><Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap><FormControlLabel control={<Checkbox checked={images.length > 0 && images.every((image) => selectedImages.includes(image.id))} indeterminate={selectedImages.length > 0 && !images.every((image) => selectedImages.includes(image.id))} onChange={(event) => setSelectedImages(event.target.checked ? images.map((image) => image.id) : [])} />} label={text("全选", "Select all")} /><Button size="small" variant="contained" startIcon={<LibraryAddCheck />} disabled={selectedImages.length === 0} onClick={addSelected}>{text("批量入库", "Add selected")}</Button></Stack></Stack>{images.length === 0 && <Alert severity="info">{text("暂无图床图片，请先上传图片。", "No hosted images. Upload an image first.")}</Alert>}
    <List sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 295px), 1fr))", gap: 1.5 }}>
      {images.map((image) => {
        const inLibrary = included(image);
        return <ListItem key={image.id} divider sx={{ minWidth: 0, flexDirection: "column", alignItems: "stretch", "&.MuiListItem-root": { pr: 2 }, "& .MuiListItemSecondaryAction-root": { position: "static", transform: "none", alignSelf: "flex-end" }, "& .MuiListItemText-root": { minWidth: 0, overflowWrap: "anywhere" }, py: 1.5, borderRadius: "14px", border: "1px solid", borderColor: "divider", bgcolor: "background.paper" }} secondaryAction={<Stack direction="row" spacing={1}><Button size="small" color={inLibrary ? "error" : "primary"} startIcon={inLibrary ? <DeleteOutline /> : <AddPhotoAlternate />} disabled={!image.url} onClick={() => inLibrary ? setEditor((current) => ({ ...current, icons: current.icons.filter((item) => item.url !== image.url) })) : addImage(image)}>{inLibrary ? text("取消入库", "Remove") : text("加入库", "Add")}</Button><Button size="small" startIcon={<Edit />} onClick={() => { setRenameTarget(image); setRenameValue(withoutExtension(image.name)); }}>{text("重命名", "Rename")}</Button></Stack>}>
          {image.url && <Box component="a" href={image.url} target="_blank" rel="noopener noreferrer" aria-label={image.name} sx={{ display: "block", height: 150, bgcolor: "action.hover", borderRadius: "10px", overflow: "hidden", "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 } }}><img src={image.url} loading="lazy" decoding="async" alt="" referrerPolicy="no-referrer" style={{ width: "100%", height: "100%", objectFit: "contain" }} /></Box>}
          <Stack direction="row" alignItems="center" spacing={0.5} sx={{ minWidth: 0, mt: 0.75 }}><Checkbox checked={selectedImages.includes(image.id)} disabled={inLibrary || !image.url} onChange={() => toggleImage(image.id)} aria-label={`${text("选择图片", "Select image")}: ${image.name}`} /><ListItemText primary={image.name} secondary={image.url || text("缺少公开地址", "No public URL")} primaryTypographyProps={{ noWrap: true, title: image.name }} secondaryTypographyProps={{ sx: { wordBreak: "break-all" } }} /></Stack>
        </ListItem>;
      })}
    </List>
    
    <Typography variant="subtitle1" sx={{ fontWeight: 700, mt: 2 }}>{text("当前 JSON 预览", "JSON preview")}</Typography><Box component="pre" sx={{ p: 1.5, overflow: "auto", bgcolor: "action.hover", borderRadius: 1 }}>{json}</Box>
    <Dialog open={deleteLibraryOpen} onClose={() => setDeleteLibraryOpen(false)}><DialogTitle>{text("确认删除订阅库？", "Delete this library?")}</DialogTitle><DialogContent><Typography>{text(`确定删除“${libraries[selected]?.name || ""}”吗？此操作无法撤销。`, `Delete “${libraries[selected]?.name || ""}”? This cannot be undone.`)}</Typography></DialogContent><DialogActions><Button onClick={() => setDeleteLibraryOpen(false)}>{text("取消", "Cancel")}</Button><Button color="error" variant="contained" onClick={() => { setDeleteLibraryOpen(false); void deleteLibrary(); }}>{text("删除库", "Delete library")}</Button></DialogActions></Dialog>
     <Dialog open={linksOpen} onClose={() => setLinksOpen(false)} fullWidth maxWidth="sm"><DialogTitle>{text("订阅链接管理", "Subscription links")}</DialogTitle><DialogContent dividers>{links.length > 0 ? <List>{links.map((link) => <ListItem key={link.id} divider secondaryAction={<Stack direction="row"><Button size="small" startIcon={<ContentCopy />} onClick={() => void copyText(link.url, text("已复制订阅链接", "Subscription link copied"))}>{text("复制", "Copy")}</Button><Button size="small" color="error" startIcon={<DeleteOutline />} onClick={() => setLinkToDelete(link)}>{text("删除", "Delete")}</Button></Stack>}><ListItemText primary={link.name} secondary={link.url} /></ListItem>)}</List> : <Typography color="text.secondary">{text("暂无订阅链接", "No subscription links yet")}</Typography>}</DialogContent><DialogActions><Button onClick={() => setLinksOpen(false)}>{text("关闭", "Close")}</Button></DialogActions></Dialog>
    <Dialog open={Boolean(linkToDelete)} onClose={() => setLinkToDelete(null)} aria-labelledby="delete-subscription-link-title" aria-describedby="delete-subscription-link-description">
      <DialogTitle id="delete-subscription-link-title">{text("确认删除订阅链接？", "Delete this subscription link?")}</DialogTitle>
      <DialogContent>
        <Typography id="delete-subscription-link-description">
          {text(`删除后，“${linkToDelete?.name ?? ""}”的公开订阅链接将失效，订阅库仍会保留。`, `The public subscription link for “${linkToDelete?.name ?? ""}” will stop working. The library will be kept.`)}
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setLinkToDelete(null)} autoFocus>{text("取消", "Cancel")}</Button>
        <Button color="error" variant="contained" onClick={() => {
          if (!linkToDelete) return;
          void deleteLink(linkToDelete);
          setLinkToDelete(null);
        }}>{text("删除链接", "Delete link")}</Button>
      </DialogActions>
    </Dialog>
     <Dialog open={Boolean(renameTarget)} onClose={() => setRenameTarget(null)}><DialogTitle>{text("重命名图床图片", "Rename hosted image")}</DialogTitle><DialogContent><TextField autoFocus fullWidth label={text("图片名字（不含后缀）", "Image name (without extension)")} value={renameValue} onChange={(event) => setRenameValue(withoutExtension(event.target.value))} sx={{ mt: 1 }} /></DialogContent><DialogActions><Button onClick={() => setRenameTarget(null)}>{text("取消", "Cancel")}</Button><Button variant="contained" onClick={() => void rename()}>{text("保存", "Save")}</Button></DialogActions></Dialog>
    <Dialog open={importOpen} onClose={() => setImportOpen(false)} fullWidth maxWidth="sm"><DialogTitle>{text("导入 JSON 订阅库", "Import JSON library")}</DialogTitle><DialogContent><TextField autoFocus fullWidth multiline minRows={10} value={importValue} onChange={(event) => setImportValue(event.target.value)} placeholder={'{\n  "name": "我的图标库",\n  "description": "常用应用图标合集",\n  "icons": []\n}'} sx={{ mt: 1 }} /></DialogContent><DialogActions><Button onClick={() => setImportOpen(false)}>{text("取消", "Cancel")}</Button><Button variant="contained" onClick={importLibrary} startIcon={<UploadFile />}>{text("导入", "Import")}</Button></DialogActions></Dialog>
  </Box>;
}
