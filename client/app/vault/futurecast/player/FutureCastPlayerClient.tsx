'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { VaultPlayerProfileRoute } from '@/components/vault/VaultPlayerProfileRoute';
import { UiError } from '@/components/site/UiMessage';
import { PLAYER_SLUG_PATTERNS, playerSlugFromPath } from '@/lib/player-slug-from-path';
import { usePathname } from '@/lib/use-pathname';

export default function FutureCastPlayerClient(): React.ReactElement {
  const pathname = usePathname();
  const slug = useMemo(
    () => playerSlugFromPath(pathname, PLAYER_SLUG_PATTERNS.futurecast),
    [pathname]
  );
  const [fromPortal, setFromPortal] = useState(false);

  useEffect(() => {
    setFromPortal(new URLSearchParams(window.location.search).get('from') === 'portal');
  }, [pathname]);

  const backHref = fromPortal ? '/vault/futurecast/portal' : '/vault/futurecast';
  const backLabel = fromPortal ? '← Portal Room' : '← FutureCast';

  if (!slug) {
    return (
      <UiError
        title="Player not found"
        message="No player slug in this URL."
        backHref={backHref}
        backLabel={backLabel}
      />
    );
  }

  return (
    <VaultPlayerProfileRoute
      slug={slug}
      context="futurecast"
      backHref={backHref}
      backLabel={backLabel}
    />
  );
}
