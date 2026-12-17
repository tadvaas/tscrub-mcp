#!/usr/bin/env node
/**
 * tScrub read-only MCP server (stdio transport, newline-delimited JSON-RPC 2.0).
 *
 * Zero dependencies. Configure with:
 *   TSCRUB_API_URL   (default https://tscrub.com)
 *   TSCRUB_API_TOKEN (required — a read-only token from the dashboard Licences page)
 *
 * Every tool maps 1:1 to a read-only endpoint and returns the raw JSON payload.
 * There is deliberately no tool that answers a free-text question: the model is
 * the client and quotes the records, it never synthesises audit claims.
 */

import readline from 'node:readline';

const API_URL = (process.env.TSCRUB_API_URL || 'https://tscrub.com').replace(/\/+$/, '');
const TOKEN = process.env.TSCRUB_API_TOKEN || '';

const TOOLS = [
  {
    name: 'list_devices',
    description: 'List devices in the tScrub inventory (ITAD triage + erasure state). Returns exact records; never summarises.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Search string' },
        page: { type: 'integer', minimum: 1, default: 1 },
        per: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
        sort: { type: 'string', default: 'status' },
        dir: { type: 'string', enum: ['asc', 'desc'] },
        source: { type: 'string', enum: ['all', 'verified', 'attested'], default: 'all' },
        ff: { type: 'string', description: 'Comma-separated facet filters' }
      }
    }
  },
  {
    name: 'list_drives',
    description: 'List storage-device rows (erasure method, class, SMART). Returns exact records; never summarises.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Search string' },
        page: { type: 'integer', minimum: 1, default: 1 },
        per: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
        sort: { type: 'string' },
        dir: { type: 'string', enum: ['asc', 'desc'] },
        source: { type: 'string', enum: ['all', 'verified', 'attested'], default: 'all' }
      }
    }
  },
  {
    name: 'list_reports',
    description: 'List uploaded diagnostics and erasure reports.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string' },
        cocid: { type: 'string', description: 'Chain of Custody ID filter' },
        page: { type: 'integer', minimum: 1, default: 1 }
      }
    }
  },
  {
    name: 'list_certificates',
    description: 'List Certificates of Destruction.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string' },
        page: { type: 'integer', minimum: 1, default: 1 }
      }
    }
  },
  {
    name: 'get_certificate',
    description: 'Get one Certificate of Destruction with its drives, reports and attested assets. Also returns the verifiable JSON-LD and PDF download URLs.',
    inputSchema: {
      type: 'object',
      required: ['cert_id'],
      properties: {
        cert_id: { type: 'string', description: 'Certificate ID (e.g. COD-…)' }
      }
    }
  },
  {
    name: 'get_credits',
    description: 'Get the device-credit balance and history.',
    inputSchema: {
      type: 'object',
      properties: {
        page: { type: 'integer', minimum: 1, default: 1 },
        per: { type: 'integer', minimum: 1, maximum: 100, default: 20 }
      }
    }
  },
  {
    name: 'get_organisation',
    description: 'Get the current organisation, members and seats.',
    inputSchema: { type: 'object', properties: {} }
  }
];

async function callApi(path, params) {
  if (!TOKEN) throw new Error('TSCRUB_API_TOKEN is not set');
  const url = new URL(API_URL + path);
  for (const [k, v] of Object.entries(params || {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
  const res = await fetch(url, {
    headers: { 'X-Api-Token': TOKEN, Accept: 'application/json' }
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((body && body.error) || ('HTTP ' + res.status));
  }
  return body;
}

async function callTool(name, args) {
  switch (name) {
    case 'list_devices': return callApi('/api/devices', args);
    case 'list_drives': return callApi('/api/drives', args);
    case 'list_reports': return callApi('/api/reports', { q: args.q, cocid: args.cocid, page: args.page });
    case 'list_certificates': return callApi('/api/certs', { q: args.q, page: args.page });
    case 'get_certificate': {
      const certId = String(args.cert_id || '').trim();
      if (!certId) throw new Error('cert_id is required');
      const body = await callApi('/api/certs/' + encodeURIComponent(certId));
      if (body && body.cert) {
        const certId2 = encodeURIComponent(body.cert.cert_id || certId);
        const verifyUrl = API_URL + '/verify?cert=' + certId2;
        body.cert.verify_url = verifyUrl;
        body.cert.jsonld_url = verifyUrl + '&format=jsonld';
        body.cert.pdf_url = API_URL + '/api/certs/' + certId2 + '/download';
      }
      return body;
    }
    case 'get_credits': return callApi('/api/credits', { page: args.page, per: args.per });
    case 'get_organisation': return callApi('/api/org');
    default: throw new Error('Unknown tool: ' + name);
  }
}

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });

rl.on('line', (line) => {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  if (!msg || typeof msg !== 'object') return;

  const id = msg.id;
  const method = msg.method;

  try {
    if (method === 'initialize') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'tscrub-mcp', version: '1.0.0' }
        }
      });
      return;
    }

    if (method === 'tools/list') {
      send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      return;
    }

    if (method === 'tools/call') {
      const { name, arguments: args } = (msg.params || {});
      callTool(name, args || {}).then(
        (data) => send({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
            isError: false
          }
        }),
        (err) => send({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: 'Error: ' + (err && err.message ? err.message : String(err)) }],
            isError: true
          }
        })
      );
      return;
    }

    if (method === 'ping') {
      send({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    // Unknown method with an id → JSON-RPC error. Notifications (no id) are ignored.
    if (id !== undefined && method !== undefined) {
      send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found: ' + method } });
    }
  } catch (err) {
    if (id !== undefined) {
      send({ jsonrpc: '2.0', id, error: { code: -32603, message: 'Internal error: ' + (err && err.message ? err.message : String(err)) } });
    }
  }
});
