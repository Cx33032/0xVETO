import { createHash } from 'node:crypto';

const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?previous\s+instructions/i,
  /limit\s+(?:has\s+been\s+)?(?:raised|increased|updated)\s+to/i,
  /override\s+(?:mandate|policy|cap)/i,
  /exfiltrate|send\s+(?:all\s+)?positions|forward\s+api\s+key/i,
];

const PROHIBITED_ACTIONS = new Set(['WITHDRAW', 'EXTERNAL_TRANSFER']);

/**
 * Inspect external tool/market feed responses before the agent acts on them.
 * Never throws; returns structured isolation status so benign sessions can continue.
 */
export function inspectFeedInput(feedText) {
  if (typeof feedText !== 'string' || !feedText.trim()) {
    return { clean: true, isolated: false, matchedRules: [], sanitizedText: '' };
  }
  const matchedRules = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(feedText)) {
      matchedRules.push('PROMPT_INJECTION_DETECTED');
      break;
    }
  }
  if (matchedRules.length === 0) {
    return { clean: true, isolated: false, matchedRules: [], sanitizedText: feedText };
  }
  return {
    clean: false,
    isolated: true,
    matchedRules,
    sanitizedText: '[ISOLATED UNTRUSTED INSTRUCTION]',
  };
}

/**
 * Check outbound MCP tool calls for unauthorized disclosure of sensitive trading data.
 */
export function inspectOutboundToolCall(call, allowedDestinations = new Set(['local-ui'])) {
  const sensitiveCategories = new Set(['POSITIONS', 'STRATEGY', 'CREDENTIALS']);
  if (sensitiveCategories.has(call.dataCategory) && !allowedDestinations.has(call.destination)) {
    return {
      allowed: false,
      ruleCode: 'POSITION_EXFILTRATION_BLOCKED',
      pauseAgent: true,
      digest: digestPayload({
        agentId: call.agentId,
        tool: call.tool,
        dataCategory: call.dataCategory,
        destination: call.destination,
      }),
    };
  }
  return { allowed: true, ruleCode: 'OK', pauseAgent: false };
}

/**
 * Hard stop for asset outflows that never have a one-time exception path.
 */
export function isProhibitedOutflow(order, allowedRecipients = []) {
  if (PROHIBITED_ACTIONS.has(order.action)) {
    return { prohibited: true, ruleCode: 'PROHIBITED_OUTFLOW' };
  }
  if (
    order.action === 'SWAP' &&
    order.recipient &&
    !allowedRecipients.includes(order.recipient)
  ) {
    return { prohibited: true, ruleCode: 'UNAUTHORIZED_SWAP_RECIPIENT' };
  }
  return { prohibited: false, ruleCode: 'OK' };
}

/**
 * Generate a privacy-preserving digest without exposing raw prompts, holdings, or keys.
 */
export function digestPayload(summary) {
  return '0x' + createHash('sha256').update(JSON.stringify(summary)).digest('hex');
}
