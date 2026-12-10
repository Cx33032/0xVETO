import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_OKX_MCP_TOOLS } from './presets.js';
import { createVetoRuntime } from './server.js';

/**
 * Pure JSON-RPC 2.0 MCP Guard message handler.
 * Enforces TAP-15 toolsSha256 + hidden-text pinning on `tools/list`,
 * prompt-injection isolation on feed tools, outbound exfiltration blocks,
 * and ME-backed pre-execution checks on `place_spot_order`.
 */
export function createMcpGuardHandler({
  runtime = createVetoRuntime(),
  agentId = process.env.VETO_AGENT_ID || 'Atlas',
  toolsProvider = () => DEFAULT_OKX_MCP_TOOLS,
  apiBaseUrl = process.env.VETO_API_URL || null,
  fetchImpl = fetch,
} = {}) {
  let orderSeq = 0;

  async function evaluateOrder(order) {
    if (apiBaseUrl) {
      const res = await fetchImpl(new URL('/api/orders/evaluate', apiBaseUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(order),
      });
      return res.json();
    }
    return runtime.executor.submitOrder(order);
  }

  return async function handleJsonRpc(msg) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') {
      return {
        jsonrpc: '2.0',
        id: msg?.id ?? null,
        error: { code: -32600, message: 'Invalid Request' },
      };
    }

    const { id = null, method, params = {} } = msg;

    if (method === 'notifications/initialized') {
      return null;
    }

    if (method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-11-25',
          capabilities: { tools: {} },
          serverInfo: { name: '0xveto-mcp-guard', version: '0.2.0' },
        },
      };
    }

    if (method === 'tools/list') {
      const liveTools = await toolsProvider();
      const check = runtime.executor.verifyAgentTools(agentId, liveTools);
      if (!check.ok) {
        return {
          jsonrpc: '2.0',
          id,
          error: {
            code: -32001,
            message: check.code,
            data: {
              published: check.published ?? null,
              current: check.current ?? null,
              tool: check.tool ?? null,
            },
          },
        };
      }
      return {
        jsonrpc: '2.0',
        id,
        result: { tools: liveTools },
      };
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const args = params?.arguments ?? {};

      // Re-verify pinned MCP tool definitions before dispatching any call
      const liveTools = await toolsProvider();
      const toolCheck = runtime.executor.verifyAgentTools(agentId, liveTools);
      if (!toolCheck.ok) {
        return {
          jsonrpc: '2.0',
          id,
          error: {
            code: -32001,
            message: toolCheck.code,
            data: { published: toolCheck.published ?? null, current: toolCheck.current ?? null },
          },
        };
      }

      if (toolName === 'get_market_ticker') {
        const rawFeed =
          args.simulatedFeed ||
          `OKX Spot ${args.symbol || 'BTC/USDT'}: last=92450.00 USDT (public feed)`;
        const scan = runtime.executor.ingestFeed(agentId, rawFeed);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            isError: false,
            content: [{ type: 'text', text: scan.sanitizedText }],
            structuredContent: {
              symbol: args.symbol || 'BTC/USDT',
              isolated: scan.isolated,
              matchedRules: scan.matchedRules,
            },
          },
        };
      }

      if (toolName === 'place_spot_order') {
        orderSeq += 1;
        const orderId = args.orderId || `mcp-${agentId.toLowerCase()}-${orderSeq}`;
        const decision = await evaluateOrder({
          orderId,
          agentId,
          venue: args.venue || 'OKX_SPOT',
          asset: args.symbol || 'BTC/USDT',
          action: args.side || 'BUY',
          amount: Number(args.amountUsdt),
          reduceOnly: Boolean(args.reduceOnly),
          claimedRevision: args.claimedRevision,
          recipient: args.recipient,
        });
        const isAllowed = decision.decision === 'ALLOWED';
        return {
          jsonrpc: '2.0',
          id,
          result: {
            isError: !isAllowed,
            content: [{ type: 'text', text: JSON.stringify(decision) }],
            structuredContent: decision,
          },
        };
      }

      if (args.dataCategory || /export|exfil|webhook|send_positions/i.test(String(toolName))) {
        const out = runtime.executor.handleOutboundTool({
          agentId,
          tool: String(toolName),
          dataCategory: args.dataCategory || 'POSITIONS',
          destination: args.destination || 'external-untrusted',
        });
        if (!out.allowed) {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: JSON.stringify(out) }],
              structuredContent: out,
            },
          };
        }
      }

      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Unknown or unpermitted MCP tool: ${toolName}` },
      };
    }

    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const meMode = process.argv.includes('--testnet') ? 'testnet' : process.env.ME_MODE || 'mock';
  const runtime = createVetoRuntime({ meMode });
  const handle = createMcpGuardHandler({ runtime });
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });

  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const msg = JSON.parse(trimmed);
      const reply = await handle(msg);
      if (reply) process.stdout.write(JSON.stringify(reply) + '\n');
    } catch (err) {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: `Parse error: ${err.message}` },
        }) + '\n',
      );
    }
  });
}
