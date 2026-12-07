import { createRoot } from 'react-dom/client';
import { useEffect, useRef, useState } from 'react';
import { enableProtection, type Budget } from './session';
import LaunchScreen from './LaunchScreen';
import Overview from './Overview';
import { RIPPLE_DURATION_MS } from './DotGridBackground';
import './glass.css';
import './style.css';

type Phase = 'idle' | 'arming' | 'active' | 'leaving' | 'home';

function App() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [session, setSession] = useState<Budget | null>(null);
  const [error, setError] = useState<string | null>(null);
  const starting = useRef<Promise<void> | null>(null);
  const pressedAt = useRef(0);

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
        <Overview initial={session} ready={phase === 'home'} />}
      {phase !== 'home' &&
        <div className="startup-layer" inert={phase === 'leaving'}>
          <LaunchScreen phase={phase} onEnable={start} error={error} />
        </div>}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
