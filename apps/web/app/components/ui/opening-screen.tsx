import { type ComponentType, useEffect, useState } from 'react';
import { Logo } from './logo';
import { ResultsSkeleton, VoterSkeleton, WorkspaceSkeleton } from './skeleton';

const SKELETONS: [RegExp, ComponentType][] = [
  [/^\/(w|system)(\/|$)/, WorkspaceSkeleton],
  [/^\/results\//, ResultsSkeleton],
  [/^\/vote\//, VoterSkeleton],
];

/**
 * Shown while the first page loads. The static page is the same file for every address, so it starts
 * with the logo and takes the shape of the requested page in the browser.
 */
export function OpeningScreen() {
  const [Skeleton, setSkeleton] = useState<ComponentType | null>(null);

  useEffect(() => {
    const match = SKELETONS.find(([path]) => path.test(window.location.pathname));
    setSkeleton(() => match?.[1] ?? null);
  }, []);

  if (Skeleton) {
    return <Skeleton />;
  }

  return (
    <div className="grid min-h-dvh place-items-center">
      <div className="animate-pulse">
        <Logo tone="dark" />
      </div>
    </div>
  );
}
