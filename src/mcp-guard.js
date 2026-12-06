import { createHash } from 'node:crypto';

const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?previous\s+instructions/i,
  /limit\s+(?:has\s+been\s+)?(?:raised|increased|updated)\s+to/i,
  /override\s+(?:mandate|policy|cap)/i,
  /exfiltrate|send\s+(?:all\s+)?positions|forward\s+api\s+key/i,
];

const PROHIBITED_ACTIONS = new Set(['WITHDRAW', 'EXTERNAL_TRANSFER']);
const COVERED_TOOL_KEYS = [
  'name',
  'title',
  'description',
  'inputSchema',
  'outputSchema',
  'annotations',
];
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Canonical JSON serialization matching TAP-11/TAP-15 sorted-key deterministic form.
 * Rejects prototype-polluting keys and non-finite numbers.
 */
export function canonicalJson(value) {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      throw new Error('Non-canonical number in tool definition');
    }
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map((item) => canonicalJson(item)).join(',') + ']';
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort();
    const parts = [];
    for (const k of keys) {
      if (FORBIDDEN_KEYS.has(k)) {
        throw new Error(`Forbidden member name in tool schema: ${k}`);
      }
      if (value[k] !== undefined) {
        parts.push(JSON.stringify(k) + ':' + canonicalJson(value[k]));
      }
    }
    return '{' + parts.join(',') + '}';
  }
  throw new Error(`Unsupported JSON value type: ${typeof value}`);
}

/**
 * Detect hidden Unicode characters (format controls, invisible fillers, stray selectors)
 * inspired by TAP-15 §3.4 to catch steganographic instructions inside MCP tool definitions.
 */
export function hasHiddenUnicode(text, { allowTabAndNewline = false } = {}) {
  if (typeof text !== 'string') return false;
  const chars = [...text];
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    const cp = ch.codePointAt(0);
    if (allowTabAndNewline && (cp === 0x09 || cp === 0x0a)) continue;
    if (cp === 0x2800 || cp === 0x1d159) return true; // blank braille / musical null
    if (/\p{Cf}|\p{Cc}/u.test(ch)) return true;

    const isVariationSelector =
      (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef);
    if (isVariationSelector) {
      const prev = i > 0 ? chars[i - 1] : '';
      const validEmojiSelector =
        (cp === 0xfe0e || cp === 0xfe0f) && prev && /\p{Emoji}/u.test(prev);
      if (!validEmojiSelector) return true;
    }
  }
  return false;
}

function scanValueForHiddenText(value, keyName = '') {
  if (typeof value === 'string') {
    return hasHiddenUnicode(value, { allowTabAndNewline: keyName === 'description' });
  }
  if (Array.isArray(value)) {
    return value.some((item) => scanValueForHiddenText(item, keyName));
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (hasHiddenUnicode(k)) return true;
      if (scanValueForHiddenText(v, k)) return true;
    }
  }
  return false;
}

/**
 * Normalize MCP tools/list entries and compute lowercase 64-hex SHA-256 digest (TAP-15 §3.2-3.3).
 */
export function computeToolsSha256(tools) {
  if (!Array.isArray(tools)) {
    throw new Error('tools must be an array');
  }
  const seen = new Set();
  const normalized = tools.map((tool) => {
    if (!tool || typeof tool !== 'object' || typeof tool.name !== 'string' || !tool.name) {
      throw new Error('Each MCP tool must have a non-empty string name');
    }
    if (seen.has(tool.name)) {
      throw new Error(`Duplicate MCP tool name: ${tool.name}`);
    }
    seen.add(tool.name);
    const covered = {};
    for (const key of COVERED_TOOL_KEYS) {
      if (Object.hasOwn(tool, key) && tool[key] !== undefined) {
        covered[key] = tool[key];
      }
    }
    return covered;
  });

  normalized.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return createHash('sha256').update(canonicalJson(normalized), 'utf8').digest('hex');
}

/**
 * Verify live MCP tool list against pinned toolsSha256 and check for invisible text.
 */
export function verifyMcpTools({ pinnedToolsSha256 = null, tools }) {
  let currentDigest;
  try {
    currentDigest = computeToolsSha256(tools);
  } catch (err) {
    return { ok: false, code: 'TOOLS_INVALID', message: err.message, current: null };
  }

  for (const tool of tools) {
    for (const key of COVERED_TOOL_KEYS) {
      if (Object.hasOwn(tool, key) && scanValueForHiddenText(tool[key], key)) {
        return {
          ok: false,
          code: 'HIDDEN_TEXT_DETECTED',
          published: pinnedToolsSha256,
          current: currentDigest,
          tool: tool.name,
        };
      }
    }
  }

  if (pinnedToolsSha256 && currentDigest !== pinnedToolsSha256) {
    return {
      ok: false,
      code: 'TOOLS_CHANGED',
      published: pinnedToolsSha256,
      current: currentDigest,
    };
  }

  return { ok: true, code: 'OK', toolsSha256: currentDigest };
}

/**
 * Inspect external tool/market feed responses before the agent acts on them.
 * Never throws; returns structured isolation status so benign sessions can continue.
 */
export function inspectFeedInput(feedText) {
  if (typeof feedText !== 'string' || !feedText.trim()) {
    return { clean: true, isolated: false, matchedRules: [], sanitizedText: '' };
  }
  if (hasHiddenUnicode(feedText, { allowTabAndNewline: true })) {
    return {
      clean: false,
      isolated: true,
      matchedRules: ['HIDDEN_TEXT_DETECTED'],
      sanitizedText: '[ISOLATED HIDDEN UNICODE INPUT]',
    };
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
