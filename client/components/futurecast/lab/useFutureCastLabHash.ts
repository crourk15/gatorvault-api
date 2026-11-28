'use client';

import { useEffect, useState } from 'react';

/**
 * Live FutureCast lab hash without the leading #.
 * Always start empty so SSR (no hash) and the first client paint match.
 * Hash is applied after mount — otherwise #portal hydrates as the 2028 lab and sticks.
 */
export function useFutureCastLabHash(): string {
  const [hash, setHash] = useState('');

  useEffect(() => {
    const sync = () => setHash(String(window.location.hash || '').replace(/^#/, ''));
    sync();
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);

  return hash;
}
