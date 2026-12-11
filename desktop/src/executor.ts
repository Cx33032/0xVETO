import { useCallback, useEffect, useRef, useState } from 'react';

// The local signer API (`npm run server` / `npm run server:testnet` in the repo root).
// Override with VITE_VETO_API when the executor listens elsewhere.
export const API_BASE = ((import.meta.env.VITE_VETO_API as string | undefined) ?? 'http://127.0.0.1:8787').replace(/\/$/, '');
const POLL_MS = 4000;
const TIMEOUT_MS = 8000;

export type DisplayStatus = 'ACTIVE' | 'HELD' | 'PER_ORDER' | 'PAUSED' | 'REVOKED' | 'BLOCKED';
export type PendingOrder = {
  orderId: string; agentId: string; venue: string; asset: string; action: string;
  amount: number; overCap: boolean; heldRevision: number;
};
export type Incident = {
  agentId: string; grantId: string; revision: number; boundary: string; ruleCode: string;
  paused: boolean; incidentHash: string; createdAt?: string;
};
export type Submission = {
  orderId: string; agentId: string; venue: string; asset: string; action: string; amount: number;
  decision: string; remainingBudget: number; recordedAt?: string;
  venueReceipt?: { mode?: string } | null;
  okxReceipt?: { okxOrderId: string | null; status: string; recordedAt?: string } | null;
};
export type Agent = {
  agentId: string; grantId: string; owner: string; revision: number; mandateHash: string;
  toolsSha256: string | null; perOrderCap: number; totalBudget: number; spent: number;
  remainingBudget: number; keyInserted: boolean; localStatus: 'active' | 'paused';
  meStatus: { active: boolean; reason: string; source?: string };
  lastIncident: Incident | null; displayStatus: DisplayStatus; pendingOrders: PendingOrder[];
};
export type ExecutorState = {
  meMode: 'mock' | 'testnet'; rpcUrl: string | null; registryAddress: string | null; vaultAddress: string | null;
  explorerLinks?: { registry?: string | null; vault?: string | null } | null;
  agents: Agent[]; submissions: Submission[]; incidents: Incident[];
};
export type Link = 'connecting' | 'online' | 'offline';

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(API_BASE + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = await res.json().catch(() => ({})) as T & { error?: string };
  if (data.error) throw new Error(data.error);
  // Blocked orders answer 403 with a decision; those are results, not transport errors.
  if (!res.ok && !(data as { decision?: string }).decision) throw new Error(`HTTP ${res.status}`);
  return data;
}

export type Decision = { decision: 'ALLOWED' | 'HELD' | 'BLOCKED'; reason: string; deduplicated?: boolean };

export const executor = {
  state: () => call<ExecutorState>('/api/state'),
  setKey: (agentId: string, keyInserted: boolean) => call('/api/mode', { agentId, keyInserted }),
  resume: (agentId: string) => call('/api/mode', { action: 'resume', agentId }),
  confirm: (agentId: string, orderId: string, approved: boolean) =>
    call<Decision>(`/api/orders/${encodeURIComponent(orderId)}/confirm`, { agentId, approved }),
};

/**
 * Poll the executor one request at a time (testnet reads wait on live RPC), pause while the
 * window is hidden, and keep the previous object when nothing changed so React skips work.
 */
export function useExecutor() {
  const [state, setState] = useState<ExecutorState | null>(null);
  const [link, setLink] = useState<Link>('connecting');
  const lastKey = useRef('');
  const inFlight = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const timer = useRef(0);

  const refresh = useCallback((): Promise<void> => {
    // An action during a poll needs fresh state afterwards: run exactly one more fetch.
    if (inFlight.current) { again.current = true; return inFlight.current; }
    window.clearTimeout(timer.current);
    const run = executor.state().then(next => {
      const key = JSON.stringify(next);
      if (key !== lastKey.current) { lastKey.current = key; setState(next); }
      setLink('online');
    }).catch(() => {
      lastKey.current = '';
      setLink('offline');
    }).finally(() => {
      inFlight.current = null;
      if (again.current) { again.current = false; void refresh(); return; }
      if (!document.hidden) timer.current = window.setTimeout(() => { void refresh(); }, POLL_MS);
    });
    inFlight.current = run;
    return run;
  }, []);

  useEffect(() => {
    void refresh();
    const onVisibility = () => {
      if (document.hidden) window.clearTimeout(timer.current);
      else void refresh();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refresh]);

  return { state, link, refresh };
}

export const RULES: Record<string, string> = {
  PROMPT_INJECTION_DETECTED: 'Prompt injection isolated',
  FORGED_OR_STALE_REVISION: 'Forged or stale mandate revision',
  HIDDEN_TEXT_DETECTED: 'Hidden text in an MCP tool',
  TOOLS_CHANGED: 'MCP tools changed after pinning',
  TOOLS_INVALID: 'Malformed MCP tool manifest',
  POSITION_EXFILTRATION_BLOCKED: 'Position data exfiltration',
  PROHIBITED_OUTFLOW: 'Prohibited withdrawal or transfer',
  UNAUTHORIZED_SWAP_RECIPIENT: 'Swap to an unlisted recipient',
};
export const ruleText = (code: string) => RULES[code] ?? code.toLowerCase().replaceAll('_', ' ');
export const shortHash = (value: string | null | undefined, head = 6, tail = 4) => {
  const s = value ?? '';
  return s.length > head + tail + 1 ? `${s.slice(0, head)}…${s.slice(-tail)}` : s;
};
export const LIVE = new Set<DisplayStatus>(['ACTIVE', 'HELD', 'PER_ORDER']);
