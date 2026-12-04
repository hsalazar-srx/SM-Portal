// src/components/NewVersionBanner.tsx
// Uses skill: architecture/ui-ux-best-practices
// After a deploy, a tab left open keeps running the old page against the new servers, the commonest version mismatch.
// This checks version.json when the tab comes back into view and every 15 minutes, and offers a reload when the build
// on the server is not the one running.
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { BUILD, fetchServedBuild, isSameBuild } from '@/lib/buildInfo';

const CHECK_EVERY_MS = 15 * 60 * 1000;

export default function NewVersionBanner() {
  const [newer, setNewer] = useState(false);

  useEffect(() => {
    // A development build has no version.json to compare with.
    if (BUILD.commit === 'dev' || newer) return;
    let stopped = false;

    const check = async () => {
      const served = await fetchServedBuild();
      if (!stopped && served && !isSameBuild(served, BUILD)) setNewer(true);
    };
    const onVisible = () => { if (document.visibilityState === 'visible') void check(); };

    const timer = window.setInterval(() => void check(), CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [newer]);

  if (!newer) return null;

  return (
    <div
      role="status"
      className="fixed bottom-md left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 flex-wrap items-center gap-md rounded-md border border-primary-500 bg-bg px-md py-sm text-sm shadow-lg"
    >
      <p className="flex-1">
        A newer version of the portal is available. Reload to use it; anything you are typing now will be lost.
      </p>
      <div className="flex gap-sm">
        <Button size="sm" onClick={() => window.location.reload()}>Reload</Button>
        <Button size="sm" variant="tertiary" onClick={() => setNewer(false)}>Later</Button>
      </div>
    </div>
  );
}
