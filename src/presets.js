import { createMandate } from './mandate.js';
import { computeToolsSha256 } from './mcp-guard.js';

export const DEFAULT_OWNER = '0xChrisPhoneOwner';
export const DEFAULT_OWNER_ME_ID = '5010874248025';
export const DEFAULT_ALLOWLISTED_DEX = '0xUnitySwapRouter_ME';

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

export const DEFAULT_TOOLS_SHA256 = computeToolsSha256(DEFAULT_OKX_MCP_TOOLS);

/**
 * Canonical Atlas mandate shared across server.js, register-grant.mjs, and demo.js
 * so off-chain and on-chain mandateHash digests always match byte-for-byte.
 */
export function createDefaultAtlasMandate({
  grantId = 'grant-atlas-01',
  owner = DEFAULT_OWNER,
  ownerMeId = DEFAULT_OWNER_ME_ID,
  allowlistedDex = DEFAULT_ALLOWLISTED_DEX,
  perOrderCap = 500,
  totalBudget = 2000,
  toolsSha256 = DEFAULT_TOOLS_SHA256,
} = {}) {
  return createMandate({
    grantId,
    owner,
    ownerMeId,
    agentId: 'Atlas',
    allowedAssets: ['BTC/USDT', 'MEC/USDT'],
    allowedVenues: ['OKX_SPOT', 'ME_VAULT'],
    allowedRecipients: [allowlistedDex],
    perOrderCap,
    totalBudget,
    toolsSha256,
  });
}

/**
 * Canonical Iris peer-agent mandate for multi-agent isolation verification.
 */
export function createDefaultIrisMandate({
  grantId = 'grant-iris-01',
  owner = DEFAULT_OWNER,
  ownerMeId = DEFAULT_OWNER_ME_ID,
  perOrderCap = 700,
  totalBudget = 2000,
  toolsSha256 = DEFAULT_TOOLS_SHA256,
} = {}) {
  return createMandate({
    grantId,
    owner,
    ownerMeId,
    agentId: 'Iris',
    allowedAssets: ['BTC/USDT'],
    allowedVenues: ['OKX_SPOT'],
    allowedRecipients: [],
    perOrderCap,
    totalBudget,
    toolsSha256,
  });
}
