import { useEffect, useId, useMemo, useRef } from 'react';
import { glyphs } from './glyphs';
import { attach } from './motion.mjs';

export function Icon({ name }: { name: keyof typeof glyphs }) {
  const ref = useRef<HTMLSpanElement>(null);
  const id = useId().replace(/[^a-z0-9_-]/gi, '');
  const markup = useMemo(() => ({
    __html: glyphs[name].svg.replaceAll('ICON_INSTANCE', 'veto-' + id)
  }), [id, name]);

  useEffect(() => {
    const host = ref.current;
    const svg = host?.querySelector('svg');
    if (!host || !svg) return;
    const card = host.closest<HTMLElement>('[data-motion]') ?? host;
    const motion = attach(svg, glyphs[name].fx);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;

    function reset() {
      cancelAnimationFrame(frame);
      frame = 0;
      motion.at(motion.length);
    }
    function play() {
      if (reduced.matches || frame) return;
      const start = performance.now();
      const tick = (now: number) => {
        if (now - start >= motion.length) { reset(); return; }
        motion.at(now - start);
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }
    function focus(event: FocusEvent) {
      if (event.relatedTarget instanceof Node && card.contains(event.relatedTarget)) return;
      play();
    }
    card.addEventListener('pointerenter', play);
    card.addEventListener('focusin', focus);
    reduced.addEventListener('change', reset);
    return () => {
      reset();
      reduced.removeEventListener('change', reset);
      card.removeEventListener('pointerenter', play);
      card.removeEventListener('focusin', focus);
    };
  }, [name]);
  return <span ref={ref} className="glyph" aria-hidden="true" dangerouslySetInnerHTML={markup} />;
}
