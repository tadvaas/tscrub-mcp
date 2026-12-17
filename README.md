# tScrub MCP server

A zero-dependency, read-only [MCP](https://modelcontextprotocol.io) server that
lets Copilot, Claude, ChatGPT (or any MCP client) query your tScrub erasure and
audit history. MIT licensed.

It exposes **read-only tools only** — there is no "wipe", no upload, no state
change. Every tool returns the JSON from the corresponding `/api/…` endpoint
(`get_certificate` additionally returns the verifiable JSON-LD and PDF download
URLs), so a model can quote records but never synthesise an audit answer.

## Install

No build step, no dependencies — Node 18+ is enough:

```sh
npm i -g tscrub-mcp
```

Or run it without installing:

```sh
npx tscrub-mcp
```

Or from source:

```sh
git clone https://github.com/tadvaas/tscrub-mcp
```

## Prerequisites

1. A tScrub dashboard account.
2. An API token with **Read-only** scope — create one on the
   [Licences page](https://tscrub.com/dashboard/licences). Read-only tokens are
   rejected (403) on write routes, so they are safe to hand to an MCP client.

## Configuration

The server reads two environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `TSCRUB_API_URL` | `https://tscrub.com` | API base URL |
| `TSCRUB_API_TOKEN` | *(required)* | Your read-only token |

## Tools

| Tool | Endpoint |
|---|---|
| `list_devices` | `GET /api/devices` |
| `list_drives` | `GET /api/drives` |
| `list_reports` | `GET /api/reports` |
| `list_certificates` | `GET /api/certs` |
| `get_certificate` | `GET /api/certs/{id}` (+ verifiable JSON-LD URL) |
| `get_credits` | `GET /api/credits` |
| `get_organisation` | `GET /api/org` |

Full endpoint documentation: <https://tscrub.com/api-docs> and
<https://tscrub.com/openapi.json>.

## Running it

```sh
TSCRUB_API_TOKEN=… tscrub-mcp
```

### Adding it to Copilot / Claude / ChatGPT

Add an `mcpServers` entry (replace the token):

```json
{
  "mcpServers": {
    "tscrub": {
      "command": "npx",
      "args": ["-y", "tscrub-mcp"],
      "env": {
        "TSCRUB_API_TOKEN": "<your-read-only-token>"
      }
    }
  }
}
```

- **Claude Desktop**: `claude_desktop_config.json` (Claude → Settings → Developer).
- **VS Code / GitHub Copilot**: `.vscode/mcp.json` in the workspace, or Copilot's
  "Add MCP server" flow.
- **ChatGPT**: Settings → Personalization → Manage MCP servers.

### Python-based MCP clients

The tScrub edge (Cloudflare) rejects the default Python `urllib` user agent with
a 403. If your client uses urllib, set a custom `User-Agent` header.

## Privacy

The token you configure is the credential, and the server runs in *your*
environment — no data is relayed through tScrub's servers beyond the normal API
call. Responses contain your own asset data (serials, UUIDs, customer names) by
design, exactly as the dashboard shows them; the model you point the MCP server
at is your choice.

## Security

- Always use a **Read-only** token, never the appliance's read-write token.
- A leaked read-only token can be revoked on the Licences page.
- The API never summarises or generates prose: every tool returns records
  verbatim.

## License

[MIT](LICENSE)
