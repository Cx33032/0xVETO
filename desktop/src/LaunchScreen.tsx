import BrandMark from './BrandMark';
import DotGridBackground from './DotGridBackground';
import { GlassActionButton } from '@/components/liquid-glass/glass-action-button';
import './launch.css';

type LaunchProps = {
  phase: 'idle' | 'arming' | 'active' | 'leaving';
  onEnable: () => Promise<void>;
  error: string | null;
};

function Shield() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2.5c2.8 2.2 5.6 3 9 3.8v5.3c0 4.6-3.3 7.9-9 10.8-5.7-2.9-9-6.2-9-10.8V6.3c3.4-.8 6.2-1.6 9-3.8Z" />
    </svg>
  );
}

export default function LaunchScreen({ phase, onEnable, error }: LaunchProps) {
  const active = phase === 'active' || phase === 'leaving';
  return (
    <main className="launch-screen" data-phase={phase} aria-label="Protection startup">
      <div className="dot-backdrop" aria-hidden="true"><DotGridBackground /></div>
      <header className="launch-header" data-tauri-drag-region="">
        <span className="launch-brand" data-tauri-drag-region=""><BrandMark /></span>
        <span className="launch-status" role="status" aria-live="polite" aria-atomic="true">
          <i aria-hidden="true" />{active ? 'Active' : phase === 'arming' ? 'Starting' : 'Standby'}
        </span>
      </header>
      <div className="launch-center">
        <GlassActionButton
          size="lg"
          material="tinted"
          className="bg-[#372d2c] text-[#fff6ef]"
          icon={<Shield />}
          pendingLabel="Enabling protection"
          successLabel="Protection active"
          errorLabel="Retry protection"
          onAction={onEnable}
          aria-describedby={error ? 'launch-error' : undefined}
        >
          Enable protection
        </GlassActionButton>
        {error && <p id="launch-error" role="alert">{error}</p>}
      </div>
    </main>
  );
}
