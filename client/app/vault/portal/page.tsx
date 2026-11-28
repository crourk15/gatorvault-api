'use client';

import React from 'react';
import { FutureCastElitePageShell } from '@/components/futurecast/FutureCastElitePageShell';
import { PortalList } from '@/components/vault/recruiting/RecruitingPortalSection';
import { FUTURECAST_LAB_ANCHORS } from '@/lib/vault-route-map';

/** Legacy /vault/portal — same war room as FutureCast Portal Room. */
export default function VaultPortalRoute(): React.ReactElement {
  return (
    <FutureCastElitePageShell segment="master" testId="vault-portal-page">
      <div className="rh-cc-page fc-lab-cc-page fc-lab-cc-page--portal" data-testid="fc-lab-page-portal">
        <section id={FUTURECAST_LAB_ANCHORS.portal} className="rh-frame" data-testid="fc-portal-room">
          <PortalList />
        </section>
      </div>
    </FutureCastElitePageShell>
  );
}
