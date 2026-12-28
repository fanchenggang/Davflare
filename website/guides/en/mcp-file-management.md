# Manage files via MCP in Claude or Cursor

Connect an assistant to Davflare, list sample files and review a proposed folder structure before approving changes.

## Create a dedicated key

Enable API keys and MCP in drive Settings. Create a separate key per trusted client. The endpoint looks like `https://drive.example.com/mcp`. Start with a folder of public samples. Even filenames can contain private information.

## Export the client configuration

Open the Claude / Cursor MCP section and download the configuration for your client. Provide `DAVFLARE_API_KEY` in the client process environment and leave the variable reference in the file.

- **Cursor** uses `mcp.json`. Check the URL and Authorization header.
- **Claude Desktop** uses `claude_desktop_config.json` and the `mcp-remote` bridge. Make sure the client can find Node.js and npx.

Merge only the Davflare entry into an existing config. Restart the client and check that `tools/list` returns tools. [See example configurations](https://github.com/fanchenggang/Davflare/tree/main/agents/examples/mcp-export)

## Start with a read-only request

> List paths and sizes for PDFs in Demo. Suggest a folder structure by year. Wait for my approval before making any changes.

Compare the result with the drive. A prompt cannot enforce permissions. Review tool calls in your client, especially moves, deletions and public shares.

## Troubleshoot the connection

If tools are missing, inspect the MCP switch, URL and client logs. For `401`, check that the client process can read the key. Revoke the old key in Davflare when retiring a device or client.
