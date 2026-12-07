import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import BrandMark from './BrandMark';
import DotGridBackground, { RIPPLE_DURATION_MS } from './DotGridBackground';
import './account.css';

const methods = [
  { provider: 'Google', label: 'Continue with Google' },
  { provider: 'Apple', label: 'Continue with Apple' },
  { provider: 'Phone', label: 'Continue with phone' },
] as const;

export type DemoProvider = typeof methods[number]['provider'];
type AccountProps = {
  provider: DemoProvider | null;
  onSignIn: (provider: DemoProvider) => void;
  onSignOut: () => void;
  onBack: () => void;
};

const darkGlass = 'border border-solid border-[#403c3e] bg-[#1e1b1d] text-[#f5f1eb]';
const demoNumber = '+1 (•••) •••-0148';

function ProviderMark({ provider }: { provider: DemoProvider }) {
  if (provider === 'Google') {
    return <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#4285F4" d="M43.61 24.46c0-1.36-.12-2.66-.35-3.92H24v7.43h11a9.45 9.45 0 0 1-4.08 6.16v5.12h6.6c3.86-3.56 6.09-8.81 6.09-14.79Z" />
      <path fill="#34A853" d="M24 44c5.51 0 10.13-1.82 13.52-4.75l-6.6-5.12c-1.83 1.22-4.15 1.94-6.92 1.94-5.32 0-9.83-3.59-11.44-8.41H5.75v5.26A20 20 0 0 0 24 44Z" />
      <path fill="#FBBC05" d="M12.56 27.66a12.03 12.03 0 0 1 0-7.32v-5.26H5.75a20 20 0 0 0 0 17.84l6.81-5.26Z" />
      <path fill="#EA4335" d="M24 11.93c3 0 5.7 1.03 7.82 3.06l5.86-5.86C34.13 5.82 29.51 4 24 4A20 20 0 0 0 5.75 15.08l6.81 5.26c1.61-4.82 6.12-8.41 11.44-8.41Z" />
    </svg>;
  }
  if (provider === 'Apple') {
    return <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M17.05 12.54c.03 3.08 2.7 4.1 2.73 4.12-.02.07-.42 1.46-1.4 2.9-.84 1.24-1.72 2.48-3.1 2.5-1.34.03-1.78-.8-3.32-.8s-2.03.77-3.3.83c-1.33.05-2.35-1.34-3.2-2.57-1.74-2.52-3.07-7.13-1.28-10.23a5 5 0 0 1 4.23-2.57c1.32-.03 2.57.9 3.36.9.8 0 2.29-1.12 3.86-.96.66.03 2.52.27 3.72 2.02-.1.06-2.32 1.36-2.3 3.86ZM14.49 5.05c.71-.86 1.19-2.05 1.06-3.25-1.03.04-2.28.68-3.02 1.54-.66.76-1.24 1.98-1.09 3.15 1.15.09 2.33-.58 3.05-1.44Z" />
    </svg>;
  }
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="m7.4 3.4 2.1 3.5c.3.6.2 1.2-.2 1.7L7.9 10a15.4 15.4 0 0 0 6.1 6.1l1.4-1.4c.5-.4 1.1-.5 1.7-.2l3.5 2.1c.6.4.9 1.1.6 1.8-.7 1.8-2.1 2.8-4.1 2.5-6.7-1.1-12.9-7.3-14-14-.3-2 1-3.5 2.5-4.1.7-.3 1.4 0 1.8.6Z" />
  </svg>;
}

export default function AccountScreen({ provider, onSignIn, onSignOut, onBack }: AccountProps) {
  const [phoneStep, setPhoneStep] = useState(false);
  const [departing, setDeparting] = useState(false);
  const departure = useRef<number | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const phoneChoice = useRef<HTMLButtonElement>(null);
  const returnToPhoneChoice = useRef(false);

  useEffect(() => () => window.clearTimeout(departure.current), []);

  function leaveAfterRipple(action: () => void) {
    if (departure.current !== undefined) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      action();
      return;
    }
    setDeparting(true);
    // The ripple has time to clear the button and travel behind the other controls.
    departure.current = window.setTimeout(action, Math.min(620, RIPPLE_DURATION_MS));
  }

  function back(byButton: boolean) {
    if (phoneStep) {
      returnToPhoneChoice.current = true;
      setPhoneStep(false);
    } else if (byButton) {
      leaveAfterRipple(onBack);
    } else {
      onBack();
    }
  }

  useLayoutEffect(() => {
    if (returnToPhoneChoice.current && phoneChoice.current) {
      phoneChoice.current.focus({ preventScroll: true });
      returnToPhoneChoice.current = false;
    } else {
      heading.current?.focus({ preventScroll: true });
    }
  }, [phoneStep, provider]);

  useEffect(() => {
    function keyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.repeat || event.defaultPrevented || departure.current !== undefined) return;
      event.preventDefault();
      back(false);
    }
    window.addEventListener('keydown', keyDown);
    return () => window.removeEventListener('keydown', keyDown);
  }, [phoneStep, onBack]);

  return <div className="account-screen" data-departing={departing || undefined} inert={departing}>
    <div className="dot-backdrop" aria-hidden="true"><DotGridBackground /></div>
    <header className="account-header" data-tauri-drag-region="">
      <span className="wordmark" data-tauri-drag-region=""><BrandMark /></span>
      <GlassButton material="tinted" size="md" className={darkGlass} onClick={() => back(true)}
        iconPosition="start" icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m14.5 6.5-5.5 5.5 5.5 5.5" />
        </svg>}>Back</GlassButton>
    </header>
    <main className="account-content" aria-labelledby="account-title">
      <h1 id="account-title" ref={heading} tabIndex={-1}>
        {provider ? 'Demo account' : phoneStep ? 'Sign in with phone' : 'Sign in or sign up'}
      </h1>
      {provider ? <>
        <p className="account-identity"><ProviderMark provider={provider} />
          {provider === 'Phone' ? demoNumber : provider}
        </p>
        <GlassButton size="lg" material="tinted" className={darkGlass} onClick={() => leaveAfterRipple(onSignOut)}>Sign out</GlassButton>
      </> : phoneStep ? <>
        <p className="account-identity"><ProviderMark provider="Phone" />{demoNumber}</p>
        <GlassButton size="lg" material="tinted" className="bg-[#eee7df] text-[#211d1b]"
          onClick={() => leaveAfterRipple(() => onSignIn('Phone'))}>Use demo number</GlassButton>
        <p className="account-note">A sample number for this local demo.</p>
      </> : <>
        <div className="account-methods">
          {methods.map(({ provider: method, label }) =>
            <GlassButton key={method} ref={method === 'Phone' ? phoneChoice : undefined}
              size="lg" material="tinted" className={darkGlass}
              icon={<ProviderMark provider={method} />} iconPosition="start"
              onClick={() => method === 'Phone' ? setPhoneStep(true) : leaveAfterRipple(() => onSignIn(method))}>
              {label}
            </GlassButton>)}
        </div>
        <p className="account-note">Local demo. No credentials needed.</p>
      </>}
    </main>
  </div>;
}
