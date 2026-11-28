'use client';

import React from 'react';
import { FutureCastElitePageShell } from '@/components/futurecast/FutureCastElitePageShell';
import { PortalList } from '@/components/vault/recruiting/RecruitingPortalSection';
import { FUTURECAST_LAB_ANCHORS } from '@/lib/vault-route-map';

/** Portal Room is its own FutureCast page so first paint is the war room. */
export default function VaultFutureCastPortalRoute(): React.ReactElement {
  return (
    <FutureCastElitePageShell segment="master" testId="vault-futurecast-portal-page">
      <div className="rh-cc-page fc-lab-cc-page fc-lab-cc-page--portal" data-testid="fc-lab-page-portal">
        <section id={FUTURECAST_LAB_ANCHORS.portal} className="rh-frame" data-testid="fc-portal-room">
          <PortalList />
        </section>
      </div>
    </FutureCastElitePageShell>
  );
}
