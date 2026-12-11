import { createRoot } from 'react-dom/client';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { enableProtection, type Budget } from './session';
import LaunchScreen from './LaunchScreen';
import { RIPPLE_DURATION_MS } from './DotGridBackground';
import './glass.css';
import './style.css';

type Phase = 'idle' | 'arming' | 'active' | 'leaving' | 'home';

// The overview (budget card, select, slider, popups, NumberFlow) is only shown
// after protection is enabled, so keep it out of the launch-screen bundle and
// prefetch it while the user is still on the launch screen.
const loadOverview = () => import('./Overview');
const Overview = lazy(loadOverview);

function App() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [session, setSession] = useState<Budget | null>(null);
  const [error, setError] = useState<string | null>(null);
  const starting = useRef<Promise<void> | null>(null);
  const pressedAt = useRef(0);

  useEffect(() => {
    const prefetch = () => { void loadOverview(); };
    // WKWebView (Safari < 18) has no requestIdleCallback.
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(prefetch, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(prefetch, 300);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    if (phase !== 'active' && phase !== 'leaving') return;
    const next = phase === 'active' ? 'leaving' : 'home';
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    // A slow native response can outlast the ripple. Still show its success state briefly.
    const duration = phase === 'active'
      ? Math.max(320, pressedAt.current + RIPPLE_DURATION_MS - performance.now())
      : 850;
    const advance = () => setPhase(next);
    const timer = window.setTimeout(advance, motion.matches ? 0 : duration);
    const onPreference = () => { if (motion.matches) advance(); };
    motion.addEventListener('change', onPreference);
    return () => {
      window.clearTimeout(timer);
      motion.removeEventListener('change', onPreference);
    };
  }, [phase]);

  function start(): Promise<void> {
    if (starting.current) return starting.current;
    pressedAt.current = performance.now();
    void loadOverview();
    setError(null);
    setPhase('arming');
    const request = enableProtection().then(result => {
      setSession(result);
      setPhase('active');
    }).catch((cause: unknown) => {
      starting.current = null;
      setError('Could not open the local protection session. Try again.');
      setPhase('idle');
      throw cause;
    });
    starting.current = request;
    return request;
  }

  return (
    <div className="app-frame" data-phase={phase}>
      {(phase === 'leaving' || phase === 'home') && session &&
        <Suspense fallback={null}>
          <Overview initial={session} ready={phase === 'home'} />
        </Suspense>}
      {phase !== 'home' &&
        <div className="startup-layer" inert={phase === 'leaving'}>
          <LaunchScreen phase={phase} onEnable={start} error={error} />
        </div>}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
