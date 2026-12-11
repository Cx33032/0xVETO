import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { COHESION } from '@/components/liquid-glass/engine';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { GlassTabs } from '@/components/liquid-glass/glass-tabs';
import BudgetCard from './BudgetCard';
import './budget-confirmation.css';
import AccountScreen, { type DemoProvider } from './AccountScreen';
import BrandMark from './BrandMark';
import { Icon } from './icons/Icon';
import { saveBudget, type Budget, type Currency } from './session';
import { API_BASE, executor, useExecutor } from './executor';
import { activityRows, ActivityTable, AgentsPanel, ApprovalSheet, Attention, MandateList, ProtectionStrip } from './LiveGuard';

const money = new Intl.NumberFormat('en-US');
const tabs = [
  { value: 'Overview', label: 'Overview' },
  { value: 'Mandates', label: 'Mandates' },
  { value: 'Activity', label: 'Activity' },
] as const;
type Tab = typeof tabs[number]['value'];

const primaryTint = 'bg-[#f2eadf] text-[#211d1b]';
const secondaryTint = 'bg-[#373135] text-[#f6f0e9]';
type Sheet = 'budget' | 'settings' | 'approval' | null;
type Change = { time: number; amount: number; currency: Currency };

export default function Overview({ initial, ready }: { initial: Budget; ready: boolean }) {
  const [tab, setTab] = useState<Tab>('Overview');
  const [budget, setBudget] = useState(initial);
  const [draft, setDraft] = useState(initial.budget);
  const [currency, setCurrency] = useState(initial.currency);
  const [changes, setChanges] = useState<Change[]>([]);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [provider, setProvider] = useState<DemoProvider | null>(null);
  const [saving, setSaving] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const writing = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  const accountVisited = useRef(false);
  const rangeArea = useRef<HTMLDivElement>(null);
  const focusSlider = useRef(false);
  const saved = budget.saved && draft === budget.budget && currency === budget.currency;
  const { state: live, link, refresh } = useExecutor();
  const online = link === 'online' && live !== null;
  const [approval, setApproval] = useState<{ agentId: string; orderId: string } | null>(null);
  const [approving, setApproving] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const approvalAgent = approval ? live?.agents.find(a => a.agentId === approval.agentId) : undefined;
  const approvalOrder = approval ? approvalAgent?.pendingOrders.find(p => p.orderId === approval.orderId) : undefined;

  // A held order can be settled elsewhere (web console, a reset); drop its sheet when it goes.
  useEffect(() => {
    if (sheet === 'approval' && !approvalOrder && !writing.current) setSheet(null);
  }, [sheet, approvalOrder]);

  useEffect(() => {
    if (!showConfirmation) return;
    const timer = window.setTimeout(() => setShowConfirmation(false), 900);
    return () => window.clearTimeout(timer);
  }, [showConfirmation]);

  useLayoutEffect(() => {
    if (!ready || accountOpen) return;
    const target = accountVisited.current ? accountButton.current : heading.current;
    target?.focus({ preventScroll: true });
  }, [ready, accountOpen]);
  useLayoutEffect(() => {
    const modal = dialog.current;
    if (!sheet || !modal) return;

    // The glass engine measures in screen coordinates, even across the modal's backdrop.
    // Keep dialog buttons separate from the controls directly underneath them.
    const previousCohesion = COHESION.on;
    COHESION.on = false;
    modal.showModal();
    return () => {
      modal.close();
      COHESION.on = previousCohesion;
    };
  }, [sheet]);
  useEffect(() => {
    if (focusSlider.current && tab === 'Overview' && !sheet) {
      focusSlider.current = false;
      rangeArea.current?.querySelector<HTMLInputElement>('input[type="range"]')?.focus();
    }
  }, [tab, sheet]);

  function editBudget() {
    focusSlider.current = true;
    setSheet(null);
    setTab('Overview');
  }
  function openSheet(type: Exclude<Sheet, null>) {
    setError(null);
    setSheet(type);
  }
  async function confirmBudget() {
    if (writing.current) return;
    writing.current = true;
    setSaving(true);
    setError(null);
    try {
      const result = await saveBudget(draft, currency);
      setBudget(result);
      setDraft(result.budget);
      setChanges(list => [{ time: Date.now(), amount: result.budget, currency: result.currency }, ...list]);
      setShowConfirmation(true);
      setSheet(null);
    } catch {
      setError('The budget could not be saved on this Mac. Your draft is still here.');
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  function activityList() {
    return <ActivityTable rows={activityRows(online ? live : null, changes)} />;
  }

  async function act(run: () => Promise<unknown>, failure: string) {
    setLiveError(null);
    try { await run(); } catch (cause) { setLiveError(`${failure}: ${cause instanceof Error ? cause.message : 'unknown error'}`); }
    await refresh();
  }
  function review(agentId: string, orderId: string) {
    setError(null);
    setApproval({ agentId, orderId });
    setSheet('approval');
  }
  async function decide(approved: boolean) {
    if (!approval || writing.current) return;
    writing.current = true;
    setApproving(true);
    setError(null);
    try {
      const result = await executor.confirm(approval.agentId, approval.orderId, approved);
      if (approved && result.decision !== 'ALLOWED') setError(`Not executed: ${result.reason.toLowerCase().replaceAll('_', ' ')}.`);
      else setSheet(null);
    } catch (cause) {
      setError(`The executor did not accept this: ${cause instanceof Error ? cause.message : 'unknown error'}`);
    } finally {
      writing.current = false;
      setApproving(false);
      await refresh();
    }
  }

  if (accountOpen) {
    return <AccountScreen provider={provider}
      onSignIn={method => { setProvider(method); setAccountOpen(false); }}
      onSignOut={() => { setProvider(null); setAccountOpen(false); }}
      onBack={() => setAccountOpen(false)} />;
  }

  const accountAction = provider ? 'Open demo account' : 'Sign in to demo account';
  return <div className="desktop-home" aria-hidden={!ready} inert={!ready}>
    <header className="appbar" data-tauri-drag-region>
      <span className="wordmark" aria-label="0xVETO" data-tauri-drag-region><BrandMark /></span>
      <GlassTabs aria-label="Workspace" options={tabs} value={tab} onValueChange={setTab}
        size="md" highlightClassName="bg-[#544b4d]" />
      <div className="environment">
        <label htmlFor="account-entry">{provider ? `${provider} demo` : 'Local demo'}</label>
        <GlassButton id="account-entry" ref={accountButton} size="md" material="tinted"
          className="w-10 !px-0 bg-[#332e30] text-[#f6f0e9]" aria-label={accountAction} title={accountAction}
          onClick={() => { accountVisited.current = true; setAccountOpen(true); }}>
          <Icon name="user-round" />
        </GlassButton>
      </div>
    </header>
    <main className="workspace">
      <h1 ref={heading} tabIndex={-1}>{tab === 'Overview' ? 'Security overview' : tab === 'Mandates' ? 'Agent mandates' : 'Activity history'}</h1>
      {tab === 'Overview' && <>
        <ProtectionStrip state={live} link={link} onSettings={() => openSheet('settings')} />
        {liveError && <p role="alert" className="offline-hint error">{liveError}</p>}
        {online && <Attention state={live} onReview={review}
          onResume={agentId => act(() => executor.resume(agentId), `Could not resume ${agentId}`)} />}
        <div className="card-grid">
          <BudgetCard draft={draft} currency={currency} saved={saved}
            onAmountChange={setDraft} onCurrencyChange={setCurrency}
            onReview={() => openSheet('budget')} rangeArea={rangeArea}>
            {showConfirmation && saved && <div className="budget-confirmation" aria-hidden="true">
              {Array.from({ length: 6 }, (_, index) => <i key={index} />)}
            </div>}
          </BudgetCard>
          {online ? <AgentsPanel state={live}
            onToggleKey={(agentId, keyInserted) => act(() => executor.setKey(agentId, keyInserted), `Could not change ${agentId}'s key`)}>
            <div className="panel-actions"><GlassButton size="md" material="tinted" className={primaryTint} onClick={() => openSheet('settings')}>View settings</GlassButton></div>
          </AgentsPanel> : <section className="panel settings-panel" data-motion aria-labelledby="settings-title">
            <h2 id="settings-title"><Icon name="settings" />Protection settings</h2>
            <dl className="settings-list">
              <div><dt>Execution mode</dt><dd>Per-order review</dd></div>
              <div><dt>Per-order limit</dt><dd>Not set</dd></div>
            </dl>
            {link === 'offline' && <p className="offline-hint">Start the local executor with <code>npm run server</code> to see live agents.</p>}
            <div className="panel-actions"><GlassButton size="md" material="tinted" className={primaryTint} onClick={() => openSheet('settings')}>View settings</GlassButton></div>
          </section>}
          <section className="panel activity-panel" data-motion aria-labelledby="activity-title">
            <h2 id="activity-title"><Icon name="history" />Recent activity</h2>
            {activityList()}
          </section>
        </div>
      </>}
      {tab === 'Activity' && <section className="panel extra-panel" data-motion>
        <h2><Icon name="history" />This session</h2>{activityList()}
      </section>}
      {tab === 'Mandates' && <section className="panel extra-panel" data-motion>
        <h2><Icon name="shield-check" />Signed mandates</h2>
        {online ? <MandateList state={live} /> : <p className="empty">No signed mandates</p>}
        <dl className="settings-list"><div><dt>Local budget draft</dt><dd>{money.format(draft)} {currency}</dd></div></dl>
        <div className="panel-actions"><GlassButton size="md" material="tinted" className={primaryTint} onClick={editBudget}>Edit budget</GlassButton></div>
      </section>}
    </main>
    <dialog ref={dialog} className="sheet" data-sheet={sheet} aria-labelledby="sheet-title"
      onCancel={e => { e.preventDefault(); if (!writing.current) setSheet(null); }}>
      {sheet === 'budget' && <>
        <h2 id="sheet-title">Review budget</h2>
        <div className="sheet-amount">{money.format(draft)} <span>{currency}</span></div>
        <p>This saves the budget on this Mac for the local demo.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="sheet-actions">
          <GlassButton size="md" material="tinted" className={secondaryTint} disabled={saving} onClick={() => setSheet(null)}>Cancel</GlassButton>
          <GlassButton size="md" material="tinted" className={primaryTint} disabled={saving} onClick={confirmBudget}>{saving ? 'Saving…' : 'Save budget'}</GlassButton>
        </div>
      </>}
      {sheet === 'settings' && <>
        <h2 id="sheet-title">Protection settings</h2>
        <dl className="settings-list">
          <div><dt>Session</dt><dd>Active on this Mac</dd></div>
          <div><dt>Local executor</dt><dd>{online ? 'Connected' : link === 'offline' ? 'Offline · fail-closed' : 'Connecting…'}</dd></div>
          {online && <div><dt>ME registry</dt><dd>{live.meMode === 'testnet' ? 'Meta Earth testnet · 400' : 'Local mock'}</dd></div>}
          <div><dt>Execution mode</dt><dd>{online ? (live.agents.some(a => !a.keyInserted) ? 'Per-order review' : 'Autonomous within cap') : 'Per-order review'}</dd></div>
          <div><dt>Agent mandates</dt><dd>{online ? `${live.agents.length} signed` : 'Not signed'}</dd></div>
          <div><dt>Local budget</dt><dd>{money.format(budget.budget)} {budget.currency}{budget.saved ? '' : ' · Draft'}</dd></div>
        </dl>
        <div className="sheet-actions">
          <GlassButton size="md" material="tinted" className={secondaryTint} onClick={() => setSheet(null)}>Close</GlassButton>
          <GlassButton size="md" material="tinted" className={primaryTint} onClick={editBudget}>Edit budget</GlassButton>
        </div>
        {!online && <p className="offline-hint">Expecting the executor at <code>{API_BASE}</code>.</p>}
      </>}
      {sheet === 'approval' && approvalAgent && approvalOrder &&
        <ApprovalSheet agent={approvalAgent} order={approvalOrder} error={error} busy={approving} onDecide={decide} />}
    </dialog>
  </div>;
}
