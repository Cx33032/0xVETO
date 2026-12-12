import NumberFlow from '@number-flow/react';
import { useState, type ReactNode } from 'react';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { Icon } from './icons/Icon';
import {
  LIVE, ruleText, shortHash,
  type Agent, type ExecutorState, type Link, type PendingOrder,
} from './executor';
import './live-guard.css';

const money = new Intl.NumberFormat('en-US');
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const primaryTint = 'bg-[#f2eadf] text-[#211d1b]';
const secondaryTint = 'bg-[#373135] text-[#f6f0e9]';
const rollTiming = { duration: 380, easing: 'cubic-bezier(.2,.78,.24,1)' };

const STATUS: Record<Agent['displayStatus'], { label: string; tone: Tone }> = {
  ACTIVE: { label: 'Active', tone: 'ok' },
  HELD: { label: 'Awaiting you', tone: 'warn' },
  PER_ORDER: { label: 'Per-order review', tone: 'warn' },
  PAUSED: { label: 'Paused', tone: 'hot' },
  REVOKED: { label: 'Revoked', tone: 'off' },
  BLOCKED: { label: 'Fail-closed', tone: 'hot' },
};
type Tone = 'ok' | 'warn' | 'hot' | 'off' | 'chain';

export function KeyGlyph() {
  return <svg className="mini-glyph" viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="12" r="3.6" /><path d="M11.6 12H21M17.6 12v3M20.6 12v2.2" /></svg>;
}
function AlertGlyph() {
  return <svg className="mini-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.8 19.5h18.4Z" /><path d="M12 10v4.2M12 17.2v.1" /></svg>;
}

export function CopyHash({ value, head = 6, tail = 4 }: { value: string | null | undefined; head?: number; tail?: number }) {
  const [copied, setCopied] = useState(false);
  if (!value) return <>—</>;
  return <button type="button" className={'copy-hash' + (copied ? ' copied' : '')} title={value}
    aria-label={'Copy ' + value}
    onClick={async () => {
      try { await navigator.clipboard.writeText(value); setCopied(true); window.setTimeout(() => setCopied(false), 1100); } catch { /* clipboard unavailable */ }
    }}>{copied ? 'Copied' : shortHash(value, head, tail)}</button>;
}

/** ME anchor pill: what the chain boundary is doing right now. */
function chainPill(state: ExecutorState | null, link: Link): { text: string; tone: Tone } {
  if (link === 'offline') return { text: 'Fail-closed', tone: 'hot' };
  if (!state) return { text: 'Connecting…', tone: 'off' };
  if (state.agents.some(a => a.displayStatus === 'BLOCKED')) return { text: 'Fail-closed', tone: 'hot' };
  const revoked = state.agents.filter(a => a.displayStatus === 'REVOKED').length;
  if (revoked) return { text: revoked === 1 ? 'Revoked on phone' : `${revoked} revoked on phone`, tone: 'chain' };
  return state.meMode === 'testnet' ? { text: 'ME-400 synced', tone: 'chain' } : { text: 'Mock registry', tone: 'warn' };
}

export function ProtectionStrip({ state, link, onSettings }: { state: ExecutorState | null; link: Link; onSettings: () => void }) {
  const pill = chainPill(state, link);
  const agents = state?.agents ?? [];
  const pulled = agents.filter(a => !a.keyInserted && a.displayStatus !== 'REVOKED');
  const headline = link === 'offline' ? 'Executor offline' : link === 'connecting' ? 'Connecting to executor' : 'Protection active';
  return <div className="protection-strip live-strip" data-link={link} data-motion>
    <span className="strip-lead"><Icon name="shield-check" /><strong>{headline}</strong></span>
    {link === 'online' && <span className="strip-agents" aria-label="Agents">
      {agents.map(a => <span key={a.agentId} className="agent-dot" data-tone={STATUS[a.displayStatus]?.tone ?? 'hot'}
        title={`${a.agentId}: ${STATUS[a.displayStatus]?.label ?? a.displayStatus}`}><i />{a.agentId}</span>)}
      <span className="strip-key" data-pulled={pulled.length > 0 || undefined}><KeyGlyph />
        {pulled.length ? `Key pulled · ${pulled.map(a => a.agentId).join(', ')}` : 'Keys docked · autonomous'}</span>
    </span>}
    {link === 'offline' && <span className="strip-note">Orders fail closed until it is back</span>}
    <span className="strip-end">
      <span className="chain-pill" data-tone={pill.tone}><i />{pill.text}</span>
      <GlassButton size="sm" material="tinted" className={secondaryTint} icon={<Icon name="chevron-right" />}
        onClick={onSettings}>{link === 'online' ? 'Settings' : 'Setup required'}</GlassButton>
    </span>
  </div>;
}

/** Pending approvals and containment cards; renders nothing when all is clear. */
export function Attention({ state, onReview, onResume }: {
  state: ExecutorState | null;
  onReview: (agentId: string, orderId: string) => void;
  onResume: (agentId: string) => Promise<void>;
}) {
  if (!state) return null;
  const items: ReactNode[] = [];
  for (const a of state.agents) {
    if (a.displayStatus === 'REVOKED') continue;
    for (const p of a.pendingOrders) {
      items.push(<div key={'p' + p.orderId} className="attention-banner" role="status">
        <AlertGlyph />
        <div className="attention-copy">
          <strong>Action needed</strong>
          <span>{a.agentId} wants to {p.action.toLowerCase()} <b>{money.format(p.amount)} USDT</b> of {p.asset}.
            {' '}{p.overCap ? `That is ${money.format(p.amount - a.perOrderCap)} over its ${money.format(a.perOrderCap)} USDT cap.` : 'Its key is pulled, so every order needs you.'}</span>
        </div>
        <GlassButton size="sm" material="tinted" className={primaryTint} onClick={() => onReview(a.agentId, p.orderId)}>Review</GlassButton>
      </div>);
    }
    if (a.localStatus === 'paused' && a.lastIncident) {
      const inc = a.lastIncident;
      items.push(<div key={'c' + a.agentId} className="containment" role="alert">
        <div className="containment-head"><i />Contained · {a.agentId} paused</div>
        <p>{ruleText(inc.ruleCode)} at the {inc.boundary === 'INFO_BOUNDARY' ? 'information boundary' : 'execution boundary'}. No orders go out until you verify this host.</p>
        <div className="containment-foot">
          <dl>
            <div><dt>Rule</dt><dd>{inc.ruleCode}</dd></div>
            <div><dt>Proof digest</dt><dd><CopyHash value={inc.incidentHash} head={8} /></dd></div>
          </dl>
          <GlassButton size="md" material="tinted" className={primaryTint} onClick={() => onResume(a.agentId)}>Verify &amp; resume on host</GlassButton>
        </div>
      </div>);
    }
  }
  return items.length ? <div className="attention-stack">{items}</div> : null;
}

/** Live per-agent budgets and physical key toggles, replacing the static settings card when online. */
export function AgentsPanel({ state, onToggleKey, children }: {
  state: ExecutorState;
  onToggleKey: (agentId: string, keyInserted: boolean) => Promise<void>;
  children?: ReactNode;
}) {
  const testnet = state.meMode === 'testnet';
  return <section className="panel settings-panel agents-panel" data-motion aria-labelledby="agents-title">
    <h2 id="agents-title"><Icon name="settings" />Agents &amp; keys</h2>
    <ul className="agent-rows">
      {state.agents.map(a => {
        const st = STATUS[a.displayStatus] ?? { label: a.displayStatus, tone: 'hot' as Tone };
        const revoked = a.displayStatus === 'REVOKED';
        const live = LIVE.has(a.displayStatus);
        return <li key={a.agentId} className="agent-row" data-tone={st.tone} data-live={live || undefined}>
          <div className="agent-id"><i /><strong>{a.agentId}</strong><span>{st.label}</span></div>
          <div className="agent-budget">
            <NumberFlow value={a.remainingBudget} locales="en-US" transformTiming={rollTiming} spinTiming={rollTiming} />
            <small>of {money.format(a.totalBudget)} USDT · cap {money.format(a.perOrderCap)}</small>
          </div>
          <GlassButton size="sm" material="tinted" disabled={revoked}
            className={a.keyInserted ? secondaryTint : 'bg-[#3d2f1f] text-[#f0ad56]'}
            aria-pressed={!a.keyInserted}
            title={a.keyInserted ? 'Pull the key: every order needs your approval' : 'Dock the key: trade autonomously within the cap'}
            onClick={() => onToggleKey(a.agentId, !a.keyInserted)}>
            {a.keyInserted ? 'Key docked' : 'Key pulled'}
          </GlassButton>
          {revoked && <span className="revoked-stamp">Revoked on {testnet ? 'ME chain' : 'ME mock'}</span>}
        </li>;
      })}
    </ul>
    {children}
  </section>;
}

type Row = { key: string; time: number; tone: Tone; event: ReactNode; detail: ReactNode };

/** Merge executor fills and incidents with this session's local budget saves, newest first. */
export function activityRows(state: ExecutorState | null, budgetChanges: { time: number; amount: number; currency: string }[]): Row[] {
  const rows: Row[] = budgetChanges.map((c, i) => ({
    key: 'b' + i + c.time, time: c.time, tone: 'off',
    event: 'Budget saved on this Mac',
    detail: <><strong>{money.format(c.amount)}</strong> {c.currency}</>,
  }));
  for (const [i, s] of (state?.submissions ?? []).entries()) {
    const at = Date.parse(s.recordedAt ?? s.okxReceipt?.recordedAt ?? '') || 0;
    rows.push({
      key: 's' + i + s.orderId, time: at, tone: 'ok',
      event: <>{s.agentId} {s.action === 'BUY' ? 'bought' : s.action === 'SELL' ? 'sold' : s.action.toLowerCase()} {s.asset} <small>{s.okxReceipt ? `OKX ${s.okxReceipt.okxOrderId ?? ''} · ${s.okxReceipt.status}` : s.venue}</small></>,
      detail: <><strong>{money.format(s.amount)}</strong> USDT</>,
    });
  }
  for (const [i, inc] of (state?.incidents ?? []).entries()) {
    rows.push({
      key: 'i' + i + inc.incidentHash, time: Date.parse(inc.createdAt ?? '') || 0, tone: 'hot',
      event: <>{ruleText(inc.ruleCode)} <small>{inc.agentId} · {inc.boundary === 'INFO_BOUNDARY' ? 'Info boundary' : 'Execution boundary'}{inc.paused ? ' · paused' : ''}</small></>,
      detail: <CopyHash value={inc.incidentHash} />,
    });
  }
  return rows.sort((a, b) => b.time - a.time);
}

export function ActivityTable({ rows }: { rows: Row[] }) {
  if (!rows.length) return <p className="empty">No activity yet</p>;
  return <div className="activity-scroll" tabIndex={0} role="region" aria-label="Activity this session">
    <table className="live-activity"><thead><tr><th>Time</th><th>Event</th><th>Amount / proof</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.key} data-tone={r.tone}>
        <td>{r.time ? clock.format(r.time) : '—'}</td><td>{r.event}</td><td>{r.detail}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

export function MandateList({ state }: { state: ExecutorState }) {
  return <dl className="settings-list mandate-list">
    {state.agents.map(a => <div key={a.agentId} className="mandate-row">
      <dt><strong>{a.agentId}</strong><small>{a.grantId} · rev {a.revision}</small></dt>
      <dd>
        <span>{money.format(a.perOrderCap)} / order · {money.format(a.totalBudget)} total</span>
        <small>mandate <CopyHash value={a.mandateHash} /> · ME {a.meStatus.reason}</small>
      </dd>
    </div>)}
  </dl>;
}

/** Body of the native approval sheet: the held order in plain English. */
export function ApprovalSheet({ agent, order, error, busy, onDecide }: {
  agent: Agent; order: PendingOrder; error: string | null; busy: boolean;
  onDecide: (approved: boolean) => void;
}) {
  const over = order.amount - agent.perOrderCap;
  return <>
    <h2 id="sheet-title">Approve once?</h2>
    <div className="sheet-amount">{money.format(order.amount)} <span>USDT</span></div>
    <p>{agent.agentId} wants to {order.action.toLowerCase()} {order.asset} on {order.venue === 'OKX_SPOT' ? 'OKX Spot' : order.venue}.
      {' '}{order.overCap ? 'Approving lets this one order exceed the cap; the cap itself does not change.' : 'The key is pulled, so this order waits for you.'}</p>
    <dl className="settings-list">
      {order.overCap
        ? <div><dt>Over the cap by</dt><dd className="warn-text">+{money.format(over)} USDT</dd></div>
        : <div><dt>Per-order cap</dt><dd>{money.format(agent.perOrderCap)} USDT</dd></div>}
      <div><dt>Bound to</dt><dd>rev {order.heldRevision} · single use</dd></div>
      <div><dt>Left after fill</dt><dd>{money.format(agent.remainingBudget - order.amount)} USDT</dd></div>
      <div><dt>Order</dt><dd><CopyHash value={order.orderId} head={10} /></dd></div>
    </dl>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="sheet-actions">
      <GlassButton size="md" material="tinted" className={secondaryTint} disabled={busy} onClick={() => onDecide(false)}>Decline</GlassButton>
      <GlassButton size="md" material="tinted" className={primaryTint} disabled={busy} onClick={() => onDecide(true)}>{busy ? 'Sending…' : 'Approve once'}</GlassButton>
    </div>
  </>;
}
