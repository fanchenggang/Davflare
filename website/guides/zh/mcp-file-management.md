# 用 Claude 或 Cursor 通过 MCP 管理网盘

将 AI 助手连接到 Davflare，先用测试目录列出文件，再核对整理建议，避免误改数据。

## 创建专用密钥

在网盘设置中启用 API Key 和 MCP，给每个可信客户端单独创建密钥。服务地址形如 `https://drive.example.com/mcp`。用一个仅含公开样本的目录做首次测试，文件名本身也可能包含敏感信息。

## 导出客户端配置

打开「接入 Claude / Cursor MCP」，下载对应配置。将密钥保存到客户端进程可读取的 `DAVFLARE_API_KEY` 环境变量中，配置文件保留变量引用。

- **Cursor** 使用 `mcp.json`，检查地址和 Authorization 请求头。
- **Claude Desktop** 使用 `claude_desktop_config.json`，通过 `mcp-remote` 桥接。确认客户端能找到 Node.js 和 npx。

已有配置时只合并 Davflare 条目。重启客户端，检查 `tools/list` 能否列出工具。[查看配置样例](https://github.com/fanchenggang/Davflare/tree/main/agents/examples/mcp-export)

## 先做一次只读检查

> 列出 Demo 文件夹中所有 PDF 的路径和大小，按年份建议目录结构。只给出建议，等我确认后再操作。

对照网盘核实结果。提示词无法代替权限控制，请在客户端逐项检查工具调用，尤其是移动、删除和公开分享。

## 排查连接失败

如果工具没有出现，核对 MCP 开关、地址和客户端日志。遇到 `401` 时，确认客户端进程能读取密钥。更换设备或停止使用时，在网盘撤销旧密钥。
