'use client';

import { useEffect } from 'react';

/**
 * Keeps `--app-height` synced to `window.visualViewport.height` on mobile
 * so opening the virtual keyboard shrinks the chat container cleanly
 * instead of pushing the top header off-screen or leaving a bottom gap.
 */
export function useVisualViewport() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const update = () => {
      const vv = window.visualViewport;
      const height = vv ? vv.height : window.innerHeight;
      document.documentElement.style.setProperty('--app-height', `${height}px`);

      // Prevent browser from keeping a residual scroll offset when keyboard opens
      if (vv && vv.offsetTop > 0) {
        window.scrollTo(0, 0);
      }
    };

    update();

    const vv = window.visualViewport;
    window.addEventListener('resize', update);
    if (vv) {
      vv.addEventListener('resize', update);
      vv.addEventListener('scroll', update);
    }

    return () => {
      window.removeEventListener('resize', update);
      if (vv) {
        vv.removeEventListener('resize', update);
        vv.removeEventListener('scroll', update);
      }
    };
  }, []);
}
