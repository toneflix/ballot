import { useEffect, useRef, useState } from 'react';
import { useNavigation } from 'react-router';
import { useDelayed } from '../../lib/pending';

/** How long the bar takes to fill and fade once the page is ready. */
const FINISH_MS = 350;

/** A bar along the top of the screen that creeps forward while a page or form is loading, then fills. */
export function NavigationProgress() {
  const running = useDelayed(useNavigation().state !== 'idle');
  const [finishing, setFinishing] = useState(false);
  const wasRunning = useRef(false);

  useEffect(() => {
    const finished = wasRunning.current && !running;
    wasRunning.current = running;
    setFinishing(finished);
    if (!finished) {
      return;
    }

    const timer = setTimeout(() => setFinishing(false), FINISH_MS);

    return () => clearTimeout(timer);
  }, [running]);

  if (!running && !finishing) {
    return null;
  }

  return (
    <div
      role="progressbar"
      aria-label="Loading"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] overflow-hidden"
    >
      <div
        className={`h-full origin-left bg-accent ${running ? 'animate-progress-creep' : 'animate-progress-finish'}`}
      />
    </div>
  );
}
