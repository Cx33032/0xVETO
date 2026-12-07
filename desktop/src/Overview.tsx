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

const money = new Intl.NumberFormat('en-US');
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const tabs = [
  { value: 'Overview', label: 'Overview' },
  { value: 'Mandates', label: 'Mandates' },
  { value: 'Activity', label: 'Activity' },
] as const;
type Tab = typeof tabs[number]['value'];

const primaryTint = 'bg-[#f2eadf] text-[#211d1b]';
const secondaryTint = 'bg-[#373135] text-[#f6f0e9]';
type Sheet = 'budget' | 'settings' | null;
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
    if (!changes.length) return <p className="empty">No activity yet</p>;
    return <div className="activity-scroll" tabIndex={0} role="region" aria-label="Budget activity this session">
      <table><thead><tr><th>Time</th><th>Event</th><th>Amount</th></tr></thead>
        <tbody>{changes.map((change, index) => <tr key={changes.length - index}>
          <td>{clock.format(change.time)}</td><td>Budget saved locally</td>
          <td><strong>{money.format(change.amount)}</strong> {change.currency}</td>
        </tr>)}</tbody>
      </table>
    </div>;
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
        <div className="protection-strip" data-motion>
          <span><Icon name="shield-check" /><strong>Protection active</strong></span>
          <GlassButton size="sm" material="tinted" className={secondaryTint} icon={<Icon name="chevron-right" />}
            onClick={() => openSheet('settings')}>Setup required</GlassButton>
        </div>
        <div className="card-grid">
          <BudgetCard draft={draft} currency={currency} saved={saved}
            onAmountChange={setDraft} onCurrencyChange={setCurrency}
            onReview={() => openSheet('budget')} rangeArea={rangeArea}>
            {showConfirmation && saved && <div className="budget-confirmation" aria-hidden="true">
              {Array.from({ length: 6 }, (_, index) => <i key={index} />)}
            </div>}
          </BudgetCard>
          <section className="panel settings-panel" data-motion aria-labelledby="settings-title">
            <h2 id="settings-title"><Icon name="settings" />Protection settings</h2>
            <dl className="settings-list">
              <div><dt>Execution mode</dt><dd>Per-order review</dd></div>
              <div><dt>Per-order limit</dt><dd>Not set</dd></div>
            </dl>
            <div className="panel-actions"><GlassButton size="md" material="tinted" className={primaryTint} onClick={() => openSheet('settings')}>View settings</GlassButton></div>
          </section>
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
        <p className="empty">No signed mandates</p>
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
          <div><dt>Execution mode</dt><dd>Per-order review</dd></div>
          <div><dt>Agent mandate</dt><dd>Not signed</dd></div>
          <div><dt>Local budget</dt><dd>{money.format(budget.budget)} {budget.currency}{budget.saved ? '' : ' · Draft'}</dd></div>
        </dl>
        <div className="sheet-actions">
          <GlassButton size="md" material="tinted" className={secondaryTint} onClick={() => setSheet(null)}>Close</GlassButton>
          <GlassButton size="md" material="tinted" className={primaryTint} onClick={editBudget}>Edit budget</GlassButton>
        </div>
      </>}
    </dialog>
  </div>;
}
