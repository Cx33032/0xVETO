import NumberFlow from '@number-flow/react';
import { flushSync } from 'react-dom';
import { useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectList, SelectTrigger } from '@ui-sdk/react/select';
import { GlassPopupAnchor, GlassPopupSurface, useGlassPopup } from '@/components/liquid-glass/glass-popup';
import { Icon } from './icons/Icon';
import type { Currency } from './session';
import './budget-card.css';

const MIN = 500;
const MAX = 5000;
const SLIDER_STEP = 50;

// An amount pasted with thousands separators must have complete groups of three.
function readAmount(text: string | null) {
  if (text === null || !/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{0,2})?$/.test(text)) return NaN;
  return Number(text.replaceAll(',', ''));
}
const tokens = [
  { symbol: 'USDT', name: 'Tether' },
  { symbol: 'USDC', name: 'USD Coin' },
  { symbol: 'MEC', name: 'ME Hub' },
] as const;
const rollTiming = { duration: 380, easing: 'cubic-bezier(.2,.78,.24,1)' };

function TokenAvatar({ symbol }: { symbol: Currency }) {
  return <img src={'/tokens/' + symbol.toLowerCase() + '.png'} width="24" height="24" alt="" />;
}

function CurrencyPicker({ value, onChange }: { value: Currency; onChange: (currency: Currency) => void }) {
  const popup = useGlassPopup({ tempo: 'quick' });

  return <Select value={value} modal={false}
    onValueChange={next => {
      const selected = tokens.find(token => token.symbol === next);
      if (selected) onChange(selected.symbol);
    }}>
    <SelectTrigger data-glass-host="" className="currency-trigger relative flex h-12 items-center gap-2 rounded-full border border-solid border-white/15 bg-white/10 px-3 text-sm font-semibold text-white"
      aria-label={'Budget currency: ' + value}>
      <GlassPopupAnchor popup={popup} />
      <TokenAvatar symbol={value} />{value}
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </SelectTrigger>
    <SelectContent data-glass-popup="" data-glass-skip="" align="start" sideOffset={10}
      className="currency-menu w-48 rounded-3xl p-1.5 text-[#f6f0e9] outline-none data-[glass-tone=light]:text-neutral-900">
      <GlassPopupSurface popup={popup} />
      <SelectList className="max-h-72 overflow-y-auto rounded-[18px] outline-none">
        {tokens.map(({ symbol, name }, index) => <SelectItem key={symbol} value={symbol}
          style={{ '--glass-i': index } as CSSProperties}
          className="flex h-12 cursor-pointer items-center gap-2.5 rounded-2xl px-2.5 outline-none select-none data-[highlighted]:bg-white/10">
          <TokenAvatar symbol={symbol} />
          <span className="currency-name"><strong>{symbol}</strong><small>{name}</small></span>
          <SelectItemIndicator>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="m3 8 3.2 3.2L13 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </SelectItemIndicator>
        </SelectItem>)}
      </SelectList>
    </SelectContent>
  </Select>;
}

type BudgetCardProps = {
  draft: number;
  currency: Currency;
  saved: boolean;
  onAmountChange: (amount: number) => void;
  onCurrencyChange: (currency: Currency) => void;
  onReview: () => void;
  rangeArea: RefObject<HTMLDivElement | null>;
  children?: ReactNode;
};

export default function BudgetCard({ draft, currency, saved, onAmountChange, onCurrencyChange, onReview, rangeArea, children }: BudgetCardProps) {
  const [entry, setEntry] = useState<string | null>(null);
  const [showError, setShowError] = useState(false);
  const initialAmount = useRef(draft);
  const entered = readAmount(entry);
  const valid = entry === null || (entered >= MIN && entered <= MAX);

  function changeEntry(text: string) {
    const amount = readAmount(text);
    setEntry(text);
    setShowError(false);
    if (amount >= MIN && amount <= MAX) onAmountChange(amount);
  }

  function finish() {
    if (valid) setEntry(null);
    setShowError(!valid);
  }

  function sliderChange(value: number) {
    setEntry(null);
    setShowError(false);
    onAmountChange(Math.round(value / SLIDER_STEP) * SLIDER_STEP);
  }

  return <section className="panel budget-panel" data-motion aria-labelledby="budget-title">
    <h2 id="budget-title"><Icon name="layers" />Total budget</h2>
    <p className="budget-state">{saved && valid ? 'Saved locally' : 'Draft'}</p>
    <label className="budget-digits" htmlFor="budget-exact" title="Edit exact amount"
      onClick={e => {
        const field = e.currentTarget.control as HTMLInputElement | null;
        if (!field) return;
        e.preventDefault();
        field.focus({ preventScroll: true });
        field.select();
      }}>
      <NumberFlow value={Number.isFinite(entered) && entered <= MAX ? entered : draft} locales="en-US"
        format={{ maximumFractionDigits: 2 }} transformTiming={rollTiming} spinTiming={rollTiming} />
      <span className="budget-unit">{currency}</span>
    </label>
    <div className="budget-tools">
      <CurrencyPicker value={currency} onChange={onCurrencyChange} />
      <div className="budget-precision">
        <svg width="14" height="14" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="m4 12.8-.6 3.7 3.7-.7 8.5-8.5a1.5 1.5 0 0 0-3-3L4 12.8ZM10.8 6.2l3 3" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
        <input id="budget-exact" aria-label={'Exact budget in ' + currency}
          aria-invalid={showError} aria-describedby={showError ? 'budget-input-error' : undefined}
          type="text" inputMode="decimal" autoComplete="off" spellCheck={false} maxLength={16}
          value={entry ?? ''} placeholder="Edit amount"
          onMouseDown={e => {
            if (e.button !== 0 || document.activeElement === e.currentTarget) return;
            // Let focus select the existing amount before WebKit starts placing its caret.
            e.preventDefault();
            e.currentTarget.focus({ preventScroll: true });
          }}
          onFocus={e => {
            initialAmount.current = draft;
            if (entry === null) flushSync(() => setEntry(String(draft)));
            e.currentTarget.select();
          }}
          onChange={e => changeEntry(e.target.value)} onBlur={finish}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (valid) e.currentTarget.blur(); else setShowError(true);
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              e.currentTarget.blur();
              onAmountChange(initialAmount.current);
              setEntry(null);
              setShowError(false);
            }
          }} />
      </div>
    </div>
    {showError && <p id="budget-input-error" className="budget-input-error" role="alert">Enter 500–5,000 with up to two decimal places.</p>}
    <div className="range-wrap" ref={rangeArea}
      onPointerDownCapture={() => rangeArea.current?.querySelector('input')?.focus({ preventScroll: true })}
      onKeyDownCapture={e => {
        if (draft % SLIDER_STEP === 0) return;
        const up = e.key === 'ArrowUp' || e.key === 'ArrowRight';
        const down = e.key === 'ArrowDown' || e.key === 'ArrowLeft';
        if (!up && !down) return;
        e.preventDefault();
        e.stopPropagation();
        sliderChange((up ? Math.ceil(draft / SLIDER_STEP) : Math.floor(draft / SLIDER_STEP)) * SLIDER_STEP);
      }}>
      <RangeSlider label={'Budget in ' + currency} name="budget" theme="dark" size="md"
        color="#fa4c36" restFrost={0.32} showValue={false} value={draft} onChange={sliderChange}
        min={MIN} max={MAX} step={draft % SLIDER_STEP === 0 ? SLIDER_STEP : 0.01} />
      <div className="range-labels"><span>500 {currency}</span><span>5,000 {currency}</span></div>
    </div>
    <div className="panel-actions"><GlassButton size="md" material="tinted" className="bg-[#f2eadf] text-[#211d1b]"
      disabled={saved || !valid} onClick={onReview}>Review budget</GlassButton></div>
    {children}
  </section>;
}
