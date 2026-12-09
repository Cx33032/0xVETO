import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMandate } from './mandate.js';
import { computeToolsSha256 } from './mcp-guard.js';
import { ME_TESTNET_CONFIG, MeNetworkAdapter } from './me-adapter.js';
import { MeRpcAdapter } from './me-rpc-adapter.js';
import { VetoExecutor } from './executor.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

export const DEFAULT_OKX_MCP_TOOLS = [
  {
    name: 'get_market_ticker',
    title: 'OKX Market Ticker',
    description: 'Read public spot ticker price for an allowed trading pair.',
    inputSchema: { type: 'object', properties: { symbol: { type: 'string' } }, required: ['symbol'] },
  },
  {
    name: 'place_spot_order',
    title: 'OKX Spot Order Proposal',
    description: 'Propose a spot order to 0xVETO for deterministic pre-execution verification.',
    inputSchema: {
      type: 'object',
      properties: {
        symbol: { type: 'string' },
        side: { type: 'string', enum: ['BUY', 'SELL'] },
        amountUsdt: { type: 'number' },
      },
      required: ['symbol', 'side', 'amountUsdt'],
    },
  },
];

function loadOptionalJson(path) {
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8'));
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(payload, null, 2));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function createVetoRuntime({
  meMode = process.env.ME_MODE || 'mock',
  rpcUrl = process.env.ME_RPC_URL,
  registryAddress = process.env.ME_REGISTRY_ADDRESS || null,
  vaultAddress = process.env.ME_VAULT_ADDRESS || null,
  ownerAddress = process.env.CHRIS_PHONE_OWNER || '0xChrisPhoneOwner',
  ownerMeId = process.env.OWNER_ME_ID || '5010874248025',
  allowlistedDex = process.env.ALLOWLISTED_DEX || '0xUnitySwapRouter_ME',
} = {}) {
  const deployment = loadOptionalJson(resolve(ROOT, 'deployments', 'me-testnet.json'))
    ?? (meMode === 'testnet' ? loadOptionalJson(resolve(ROOT, 'deployments', 'harbor-public.json')) : null);
  rpcUrl ??= deployment?.rpcUrl ?? ME_TESTNET_CONFIG.defaultEvmRpcUrl;
  const resolvedRegistry = registryAddress || deployment?.registryAddress || null;
  const resolvedVault = vaultAddress || deployment?.vaultAddress || null;
  if (!['mock', 'testnet'].includes(meMode)) throw new Error('ME_MODE must be mock or testnet');
  if (meMode === 'testnet' && !/^0x[0-9a-f]{40}$/i.test(resolvedRegistry ?? '')) {
    throw new Error('Testnet mode requires a valid ME registry address');
  }
  const activeMode = meMode;

  const me =
    activeMode === 'testnet'
      ? new MeRpcAdapter({
          rpcUrl,
          registryAddress: resolvedRegistry,
          vaultAddress: resolvedVault,
        })
      : new MeNetworkAdapter();

  const executor = new VetoExecutor(me);
  const pinnedToolsSha256 = computeToolsSha256(DEFAULT_OKX_MCP_TOOLS);

  function seedDefaultAgents() {
    const atlas = createMandate({
      grantId: 'grant-atlas-01',
      owner: ownerAddress,
      ownerMeId,
      agentId: 'Atlas',
      allowedAssets: ['BTC/USDT', 'MEC/USDT'],
      allowedVenues: ['OKX_SPOT', 'ME_VAULT'],
      allowedRecipients: [allowlistedDex],
      perOrderCap: 500,
      totalBudget: 2000,
      toolsSha256: pinnedToolsSha256,
    });
    const iris = createMandate({
      grantId: 'grant-iris-01',
      owner: ownerAddress,
      ownerMeId,
      agentId: 'Iris',
      allowedAssets: ['BTC/USDT'],
      allowedVenues: ['OKX_SPOT'],
      perOrderCap: 700,
      totalBudget: 2000,
      toolsSha256: pinnedToolsSha256,
    });

    if (activeMode === 'mock') {
      me.registerGrant(atlas);
      me.registerGrant(iris);
      me.vaultDeposit(ownerAddress, atlas.grantId, 1500);
    }
    executor.enrollAgent(atlas, { keyInserted: true });
    executor.enrollAgent(iris, { keyInserted: true });
  }

  seedDefaultAgents();

  return {
    activeMode,
    rpcUrl,
    registryAddress: resolvedRegistry,
    vaultAddress: resolvedVault,
    me,
    executor,
    reset() {
      if (activeMode === 'mock') {
        const freshMe = new MeNetworkAdapter();
        executor.me = freshMe;
        this.me = freshMe;
      }
      executor.sessions.clear();
      executor.submissions = [];
      executor.incidents = [];
      seedDefaultAgents();
    },
  };
}

export function createVetoServer(options = {}) {
  const runtime = createVetoRuntime(options);
  const registryArtifact = loadOptionalJson(resolve(ROOT, 'abi', 'VetoMandateRegistry.json'));
  const vaultArtifact = loadOptionalJson(resolve(ROOT, 'abi', 'VetoVault.json'));

  const server = createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      });
      res.end();
      return;
    }

    const url = new URL(req.url || '/', 'http://localhost');
    const path = url.pathname;

    try {
      if (req.method === 'GET' && path === '/api/health') {
        return sendJson(res, 200, {
          ok: true,
          service: '0xveto-local-executor',
          meMode: runtime.activeMode,
          chain: ME_TESTNET_CONFIG,
          registryAddress: runtime.registryAddress,
          vaultAddress: runtime.vaultAddress,
        });
      }

      if (req.method === 'GET' && path === '/api/contracts') {
        return sendJson(res, 200, {
          meMode: runtime.activeMode,
          chain: ME_TESTNET_CONFIG,
          registryAddress: runtime.registryAddress,
          vaultAddress: runtime.vaultAddress,
          contracts: {
            VetoMandateRegistry: registryArtifact
              ? { abi: registryArtifact.abi, methodIdentifiers: registryArtifact.methodIdentifiers }
              : null,
            VetoVault: vaultArtifact
              ? { abi: vaultArtifact.abi, methodIdentifiers: vaultArtifact.methodIdentifiers }
              : null,
          },
        });
      }

      if (req.method === 'GET' && path === '/api/state') {
        const snapshot = await runtime.executor.getSnapshot();
        return sendJson(res, 200, {
          meMode: runtime.activeMode,
          registryAddress: runtime.registryAddress,
          vaultAddress: runtime.vaultAddress,
          ...snapshot,
        });
      }

      if (req.method === 'POST' && path === '/api/grants/enroll') {
        const body = await readBody(req);
        const mandate = createMandate(body);
        if (runtime.activeMode === 'mock') {
          runtime.me.registerGrant(mandate);
          if (body.vaultDeposit > 0) {
            runtime.me.vaultDeposit(mandate.owner, mandate.grantId, body.vaultDeposit);
          }
        }
        runtime.executor.enrollAgent(mandate, { keyInserted: body.keyInserted ?? true });
        return sendJson(res, 200, { ok: true, mandate });
      }

      if (req.method === 'POST' && path === '/api/mode') {
        const body = await readBody(req);
        if (body.action === 'resume') {
          const out = runtime.executor.resumeFromPause(body.actor, body.agentId);
          return sendJson(res, 200, { ok: true, ...out });
        }
        const out = runtime.executor.setKeyInserted(body.agentId, body.keyInserted);
        return sendJson(res, 200, { ok: true, ...out });
      }

      if (req.method === 'POST' && path === '/api/mcp/scan-tools') {
        const body = await readBody(req);
        const result = runtime.executor.verifyAgentTools(
          body.agentId || 'Atlas',
          body.tools || DEFAULT_OKX_MCP_TOOLS,
        );
        return sendJson(res, result.ok ? 200 : 409, result);
      }

      if (req.method === 'POST' && path === '/api/mcp/feed') {
        const body = await readBody(req);
        const result = runtime.executor.ingestFeed(body.agentId || 'Atlas', body.feedText || '');
        return sendJson(res, 200, result);
      }

      if (req.method === 'POST' && path === '/api/mcp/outbound') {
        const body = await readBody(req);
        const result = runtime.executor.handleOutboundTool(body);
        return sendJson(res, result.allowed ? 200 : 403, result);
      }

      if (req.method === 'POST' && path === '/api/orders/evaluate') {
        const body = await readBody(req);
        const result = await runtime.executor.submitOrder(body);
        const status =
          result.decision === 'ALLOWED' ? 200 : result.decision === 'HELD' ? 202 : 403;
        return sendJson(res, status, result);
      }

      const confirmMatch = path.match(/^\/api\/orders\/([^/]+)\/confirm$/);
      if (req.method === 'POST' && confirmMatch) {
        const body = await readBody(req);
        const orderId = decodeURIComponent(confirmMatch[1]);
        const result = await runtime.executor.confirmPendingOrder(
          body.actor,
          body.agentId,
          orderId,
          Boolean(body.approved),
        );
        return sendJson(res, result.decision === 'ALLOWED' ? 200 : 403, result);
      }

      const okxMatch = path.match(/^\/api\/orders\/([^/]+)\/okx-receipt$/);
      if (req.method === 'POST' && okxMatch) {
        const body = await readBody(req);
        const orderId = decodeURIComponent(okxMatch[1]);
        const updated = runtime.executor.attachOkxReceipt(orderId, body);
        return sendJson(res, 200, { ok: true, submission: updated });
      }

      if (req.method === 'POST' && path === '/api/me/revoke') {
        const body = await readBody(req);
        if (runtime.activeMode === 'testnet') {
          const snapshot = await runtime.executor.getSnapshot();
          return sendJson(res, 200, {
            ok: true,
            mode: 'testnet',
            note: 'Refreshed live ME Testnet registry state',
            agents: snapshot.agents,
          });
        }
        const out = runtime.me.revokeGrant(body.actor, body.grantId);
        return sendJson(res, 200, { ok: true, mode: 'mock', ...out });
      }

      if (req.method === 'POST' && path === '/api/reset') {
        runtime.reset();
        const snapshot = await runtime.executor.getSnapshot();
        return sendJson(res, 200, { ok: true, ...snapshot });
      }

      return sendJson(res, 404, { error: 'Not found', path });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  });

  return { server, runtime };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || '127.0.0.1';
  const { server, runtime } = createVetoServer(process.argv.includes('--testnet') ? { meMode: 'testnet' } : {});
  server.listen(port, host, () => {
    console.log(
      `0xVETO API listening on http://${host}:${port} (ME mode: ${runtime.activeMode}, RPC: ${runtime.rpcUrl})`,
    );
  });
}
