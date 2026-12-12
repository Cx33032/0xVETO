import { createServer } from 'node:http';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMandate } from './mandate.js';
import { ME_TESTNET_CONFIG, MeNetworkAdapter } from './me-adapter.js';
import {
  encodeRegisterGrantCall,
  encodeRevokeGrantCall,
  encodeVaultDepositCall,
  encodeVaultExecuteSpendCall,
  encodeVaultSetRecipientCall,
  MeRpcAdapter,
} from './me-rpc-adapter.js';
import { VetoExecutor } from './executor.js';
import {
  createDefaultAtlasMandate,
  createDefaultIrisMandate,
  DEFAULT_ALLOWLISTED_DEX,
  DEFAULT_OKX_MCP_TOOLS,
  DEFAULT_OWNER,
  DEFAULT_OWNER_ME_ID,
} from './presets.js';

export { DEFAULT_OKX_MCP_TOOLS };

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

function loadOptionalJson(path) {
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8'));
}

const MAX_BODY_BYTES = 1024 * 1024;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const EXTRA_ALLOWED_ORIGINS = new Set(
  (process.env.VETO_ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * Browser-origin gate for the local signer API. Requests without an Origin
 * header (curl, Node scripts, the MCP guard, the OKX adapter) are unaffected.
 * A browser page may call the API only if it is served from this server itself
 * (when addressed by loopback or IP literal, which also defeats DNS rebinding),
 * from a loopback dev server, from the Tauri shell, or from VETO_ALLOWED_ORIGINS.
 * Previously `Access-Control-Allow-Origin: *` let any website the operator
 * visited confirm held orders, flip keys, or reset state with a cross-site POST.
 */
function isAllowedOrigin(origin, hostHeader) {
  if (!origin) return true;
  if (EXTRA_ALLOWED_ORIGINS.has(origin)) return true;
  if (
    origin === 'tauri://localhost' ||
    origin === 'http://tauri.localhost' ||
    origin === 'https://tauri.localhost'
  ) {
    return true;
  }
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  if (LOOPBACK_HOSTS.has(parsed.hostname)) return true;
  const isIpLiteral = /^\d{1,3}(\.\d{1,3}){3}$/.test(parsed.hostname) || parsed.hostname.startsWith('[');
  return isIpLiteral && parsed.host === hostHeader;
}

function corsHeaders(req) {
  const origin = req.headers.origin;
  if (!origin || !isAllowedOrigin(origin, req.headers.host)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    ...corsHeaders(res.req),
  });
  res.end(JSON.stringify(payload, null, 2));
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'Request body too large');
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON');
  }
}

function explorerLinksFor(deployment, registryAddress, vaultAddress) {
  const base = (deployment?.explorerUrl || ME_TESTNET_CONFIG.explorerUrl).replace(/\/$/, '');
  return {
    base,
    registry: registryAddress ? `${base}/address/${registryAddress}` : null,
    vault: vaultAddress ? `${base}/address/${vaultAddress}` : null,
    registryDeployTx: deployment?.registryDeployTx
      ? `${base}/tx/${deployment.registryDeployTx}`
      : null,
    vaultDeployTx: deployment?.vaultDeployTx ? `${base}/tx/${deployment.vaultDeployTx}` : null,
  };
}

export function createVetoRuntime({
  meMode = process.env.ME_MODE || 'mock',
  rpcUrl = process.env.ME_RPC_URL,
  registryAddress = process.env.ME_REGISTRY_ADDRESS || null,
  vaultAddress = process.env.ME_VAULT_ADDRESS || null,
  ownerAddress = process.env.CHRIS_PHONE_OWNER || DEFAULT_OWNER,
  ownerMeId = process.env.OWNER_ME_ID || DEFAULT_OWNER_ME_ID,
  allowlistedDex = process.env.ALLOWLISTED_DEX || DEFAULT_ALLOWLISTED_DEX,
} = {}) {
  const deployment =
    loadOptionalJson(resolve(ROOT, 'deployments', 'me-testnet.json')) ??
    (meMode === 'testnet' ? loadOptionalJson(resolve(ROOT, 'deployments', 'harbor-public.json')) : null);
  rpcUrl ??= deployment?.rpcUrl ?? ME_TESTNET_CONFIG.defaultEvmRpcUrl;
  const resolvedRegistry = registryAddress || deployment?.registryAddress || null;
  const resolvedVault = vaultAddress || deployment?.vaultAddress || null;
  if (!['mock', 'testnet'].includes(meMode)) throw new Error('ME_MODE must be mock or testnet');
  if (meMode === 'testnet' && !/^0x[0-9a-f]{40}$/i.test(resolvedRegistry ?? '')) {
    throw new Error('Testnet mode requires a valid ME registry address');
  }
  const activeMode = meMode;

  let me =
    activeMode === 'testnet'
      ? new MeRpcAdapter({
          rpcUrl,
          registryAddress: resolvedRegistry,
          vaultAddress: resolvedVault,
        })
      : new MeNetworkAdapter();

  const executor = new VetoExecutor(me);
  let activeOwner = ownerAddress;

  function seedDefaultAgents(owner = activeOwner) {
    const atlas = createDefaultAtlasMandate({
      owner,
      ownerMeId,
      allowlistedDex,
    });
    const iris = createDefaultIrisMandate({
      owner,
      ownerMeId,
    });

    if (activeMode === 'mock') {
      me.registerGrant(atlas);
      me.registerGrant(iris);
      me.vaultDeposit(owner, atlas.grantId, 1500);
    }
    executor.enrollAgent(atlas, { keyInserted: true });
    executor.enrollAgent(iris, { keyInserted: true });
  }

  seedDefaultAgents();

  return {
    activeMode,
    rpcUrl,
    deployment,
    registryAddress: resolvedRegistry,
    vaultAddress: resolvedVault,
    explorerLinks: explorerLinksFor(deployment, resolvedRegistry, resolvedVault),
    get me() {
      return me;
    },
    executor,
    syncOwner(nextOwner) {
      if (!/^0x[0-9a-f]{40}$/i.test(nextOwner ?? '')) {
        throw new Error('owner must be a valid 0x EVM address');
      }
      activeOwner = nextOwner;
      this.reset();
      return activeOwner;
    },
    reset() {
      if (activeMode === 'mock') {
        me = new MeNetworkAdapter();
        executor.me = me;
      }
      executor.sessions.clear();
      executor.submissions = [];
      executor.incidents = [];
      seedDefaultAgents(activeOwner);
    },
  };
}

function sendHtml(res, filePath) {
  const html = readFileSync(filePath, 'utf8');
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
  });
  res.end(html);
}

function appendAudit(auditLogPath, event) {
  if (!auditLogPath) return;
  mkdirSync(dirname(auditLogPath), { recursive: true });
  appendFileSync(auditLogPath, JSON.stringify({ ts: new Date().toISOString(), ...event }) + '\n', 'utf8');
}

export function createVetoServer(options = {}) {
  const runtime = createVetoRuntime(options);
  const auditLogPath = options.auditLogPath ?? process.env.VETO_AUDIT_LOG ?? null;
  const registryArtifact = loadOptionalJson(resolve(ROOT, 'abi', 'VetoMandateRegistry.json'));
  const vaultArtifact = loadOptionalJson(resolve(ROOT, 'abi', 'VetoVault.json'));

  const server = createServer(async (req, res) => {
    if (!isAllowedOrigin(req.headers.origin, req.headers.host)) {
      return sendJson(res, 403, { error: 'Origin not allowed', origin: req.headers.origin });
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders(req));
      res.end();
      return;
    }

    const url = new URL(req.url || '/', 'http://localhost');
    const path = url.pathname;

    try {
      if (req.method === 'GET' && (path === '/' || path === '/console')) {
        return sendHtml(res, resolve(ROOT, 'web', 'console.html'));
      }

      if (req.method === 'GET' && path === '/mobile') {
        return sendHtml(res, resolve(ROOT, 'web', 'mobile.html'));
      }

      if (req.method === 'GET' && path === '/showcase') {
        return sendHtml(res, resolve(ROOT, 'web', 'showcase.html'));
      }

      if (req.method === 'GET' && path === '/motion') {
        return sendHtml(res, resolve(ROOT, 'docs', 'demo-motion.html'));
      }

      if (req.method === 'GET' && path === '/api/audit/export') {
        const snapshot = await runtime.executor.getSnapshot();
        return sendJson(res, 200, {
          exportedAt: new Date().toISOString(),
          meMode: runtime.activeMode,
          chain: ME_TESTNET_CONFIG,
          registryAddress: runtime.registryAddress,
          vaultAddress: runtime.vaultAddress,
          explorerLinks: runtime.explorerLinks,
          ...snapshot,
        });
      }

      if (req.method === 'GET' && path === '/api/health') {
        return sendJson(res, 200, {
          ok: true,
          service: '0xveto-local-executor',
          meMode: runtime.activeMode,
          chain: ME_TESTNET_CONFIG,
          rpcUrl: runtime.rpcUrl,
          registryAddress: runtime.registryAddress,
          vaultAddress: runtime.vaultAddress,
          registryDeployTx: runtime.deployment?.registryDeployTx ?? null,
          vaultDeployTx: runtime.deployment?.vaultDeployTx ?? null,
          explorerLinks: runtime.explorerLinks,
        });
      }

      if (req.method === 'GET' && path === '/api/contracts') {
        return sendJson(res, 200, {
          meMode: runtime.activeMode,
          chain: ME_TESTNET_CONFIG,
          rpcUrl: runtime.rpcUrl,
          registryAddress: runtime.registryAddress,
          vaultAddress: runtime.vaultAddress,
          explorerLinks: runtime.explorerLinks,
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
          rpcUrl: runtime.rpcUrl,
          registryAddress: runtime.registryAddress,
          vaultAddress: runtime.vaultAddress,
          explorerLinks: runtime.explorerLinks,
          ...snapshot,
        });
      }

      const txTemplateMatch = path.match(/^\/api\/grants\/([^/]+)\/tx-template$/);
      if (req.method === 'GET' && txTemplateMatch) {
        const agentId = decodeURIComponent(txTemplateMatch[1]);
        const session = runtime.executor._session(agentId);
        const ownerOverride = url.searchParams.get('owner');
        const mandate =
          ownerOverride && /^0x[0-9a-f]{40}$/i.test(ownerOverride)
            ? agentId === 'Iris'
              ? createDefaultIrisMandate({
                  grantId: session.mandate.grantId,
                  owner: ownerOverride,
                  ownerMeId: session.mandate.ownerMeId,
                  perOrderCap: session.mandate.perOrderCap,
                  totalBudget: session.mandate.totalBudget,
                  toolsSha256: session.mandate.toolsSha256,
                })
              : createDefaultAtlasMandate({
                  grantId: session.mandate.grantId,
                  owner: ownerOverride,
                  ownerMeId: session.mandate.ownerMeId,
                  allowlistedDex: session.mandate.allowedRecipients?.[0] || DEFAULT_ALLOWLISTED_DEX,
                  perOrderCap: session.mandate.perOrderCap,
                  totalBudget: session.mandate.totalBudget,
                  toolsSha256: session.mandate.toolsSha256,
                })
            : session.mandate;

        const fallbackZero = '0x0000000000000000000000000000000000000001';
        const signerAddr = /^0x[0-9a-f]{40}$/i.test(mandate.owner) ? mandate.owner : fallbackZero;
        const agentAddr = url.searchParams.get('agent') || signerAddr;
        const executorAddr = url.searchParams.get('executor') || signerAddr;
        const capWei = (BigInt(mandate.perOrderCap) * 10n ** 18n).toString();
        const budgetWei = (BigInt(mandate.totalBudget) * 10n ** 18n).toString();

        return sendJson(res, 200, {
          chainId: ME_TESTNET_CONFIG.evmChainId,
          chainIdHex: '0x190',
          rpcUrl: runtime.rpcUrl,
          registryAddress: runtime.registryAddress,
          vaultAddress: runtime.vaultAddress,
          agentId: mandate.agentId,
          grantId: mandate.grantId,
          grantIdBytes32: mandate.grantIdBytes32,
          owner: mandate.owner,
          mandateHash: mandate.mandateHash,
          registerTx: {
            to: runtime.registryAddress,
            data: encodeRegisterGrantCall({
              grantId: mandate.grantId,
              agent: agentAddr,
              executor: executorAddr,
              mandateHash: mandate.mandateHash,
              perOrderCapWei: capWei,
              totalBudgetWei: budgetWei,
              expiresAt: mandate.expiresAt ?? 0,
            }),
            args: {
              grantIdBytes32: mandate.grantIdBytes32,
              agent: agentAddr,
              executor: executorAddr,
              mandateHash: mandate.mandateHash,
              perOrderCapWei: capWei,
              totalBudgetWei: budgetWei,
              expiresAt: mandate.expiresAt ?? 0,
            },
          },
          revokeTx: {
            to: runtime.registryAddress,
            data: encodeRevokeGrantCall(mandate.grantId),
            args: { grantIdBytes32: mandate.grantIdBytes32 },
          },
          vaultTxs: runtime.vaultAddress
            ? {
                depositTx: {
                  to: runtime.vaultAddress,
                  data: encodeVaultDepositCall(mandate.grantId),
                },
                allowRecipientTx: {
                  to: runtime.vaultAddress,
                  data: encodeVaultSetRecipientCall(mandate.grantId, agentAddr, true),
                },
                sampleSpendTx: {
                  to: runtime.vaultAddress,
                  data: encodeVaultExecuteSpendCall({
                    grantId: mandate.grantId,
                    expectedRevision: mandate.revision,
                    orderId: 'vault-sample-1',
                    recipient: agentAddr,
                    amountWei: (100n * 10n ** 18n).toString(),
                  }),
                },
              }
            : null,
        });
      }

      const vaultStateMatch = path.match(/^\/api\/vault\/([^/]+)$/);
      if (req.method === 'GET' && vaultStateMatch) {
        const agentId = decodeURIComponent(vaultStateMatch[1]);
        const session = runtime.executor._session(agentId);
        const recipient = url.searchParams.get('recipient') || session.mandate.allowedRecipients?.[0] || null;
        const state = await runtime.me.getVaultState(session.mandate.grantId, recipient);
        return sendJson(res, 200, {
          meMode: runtime.activeMode,
          agentId,
          grantId: session.mandate.grantId,
          grantIdBytes32: session.mandate.grantIdBytes32,
          vaultAddress: runtime.vaultAddress,
          ...state,
        });
      }

      const vaultSimMatch = path.match(/^\/api\/vault\/([^/]+)\/simulate$/);
      if (req.method === 'POST' && vaultSimMatch) {
        const agentId = decodeURIComponent(vaultSimMatch[1]);
        const session = runtime.executor._session(agentId);
        const body = await readBody(req);
        const m = session.mandate;
        const recipient = body.recipient || m.allowedRecipients?.[0] || '0x0000000000000000000000000000000000000001';
        const rawAmount = body.amount === undefined ? 100 : body.amount;
        const amount = typeof rawAmount === 'number' ? rawAmount : Number.NaN;
        if (!body.amountWei && (!Number.isFinite(amount) || amount <= 0)) {
          throw new HttpError(400, 'Simulation amount must be a positive finite number');
        }
        const orderId = body.orderId || `sim-${Date.now()}`;
        const sim =
          runtime.activeMode === 'testnet'
            ? await runtime.me.simulateVaultSpend({
                from: body.from || (/^0x[0-9a-f]{40}$/i.test(m.owner) ? m.owner : undefined),
                grantId: m.grantId,
                expectedRevision: body.expectedRevision ?? m.revision,
                orderId,
                recipient: /^0x[0-9a-f]{40}$/i.test(recipient)
                  ? recipient
                  : '0x0000000000000000000000000000000000000001',
                amountWei: body.amountWei || (BigInt(Math.max(1, Math.round(amount))) * 10n ** 18n).toString(),
              })
            : runtime.me.simulateVaultSpend({
                caller: m.agentId,
                grantId: m.grantId,
                expectedRevision: body.expectedRevision ?? m.revision,
                orderId,
                recipient,
                amount,
              });
        return sendJson(res, 200, { agentId, grantId: m.grantId, orderId, ...sim });
      }

      if (req.method === 'POST' && path === '/api/grants/sync-owner') {
        const body = await readBody(req);
        const owner = runtime.syncOwner(body.owner);
        const snapshot = await runtime.executor.getSnapshot();
        return sendJson(res, 200, { ok: true, owner, ...snapshot });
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
          const session = runtime.executor._session(body.agentId);
          const actor = body.actor ?? session.mandate.owner;
          const out = runtime.executor.resumeFromPause(actor, body.agentId);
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
        appendAudit(auditLogPath, { event: 'order_evaluate', input: body, result });
        const status =
          result.decision === 'ALLOWED' ? 200 : result.decision === 'HELD' ? 202 : 403;
        return sendJson(res, status, result);
      }

      const confirmMatch = path.match(/^\/api\/orders\/([^/]+)\/confirm$/);
      if (req.method === 'POST' && confirmMatch) {
        const body = await readBody(req);
        const orderId = decodeURIComponent(confirmMatch[1]);
        const session = runtime.executor._session(body.agentId);
        const actor = body.actor ?? session.mandate.owner;
        const result = await runtime.executor.confirmPendingOrder(
          actor,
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
      if (err.status === 413) res.setHeader('Connection', 'close');
      return sendJson(res, err.status ?? 400, { error: err.message });
    }
  });

  return { server, runtime };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || '127.0.0.1';
  const { server, runtime } = createVetoServer(
    process.argv.includes('--testnet') ? { meMode: 'testnet' } : {},
  );
  server.listen(port, host, () => {
    console.log(
      `0xVETO API listening on http://${host}:${port} (ME mode: ${runtime.activeMode}, RPC: ${runtime.rpcUrl})`,
    );
  });
}
