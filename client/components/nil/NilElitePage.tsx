'use client';

import React, { useState } from 'react';
import '@/lib/nil-elite.css';
import { UiError } from '@/components/site/UiMessage';
import { NilHero } from '@/components/nil/NilHero';
import { NilRosterEarners } from '@/components/nil/NilRosterEarners';
import { NilLeaderboard } from '@/components/nil/NilLeaderboard';
import { NilProgramRankingsTable } from '@/components/nil/NilProgramRankingsTable';
import { NilPositionRooms } from '@/components/nil/NilPositionRooms';
import { useNilEliteData } from '@/components/nil/useNilEliteData';

export function NilElitePage(): React.ReactElement {
  const { bundle, loading, error, reload } = useNilEliteData();
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = () => {
    setRefreshing(true);
    void reload().finally(() => setRefreshing(false));
  };

  const landscape = bundle?.landscape || (
    bundle?.editorial
      ? {
          asOf: bundle.editorial.asOf,
          sourceNote: 'Estimated annual pools from public reporting — updated quarterly',
          disclaimer: bundle.editorial.disclaimer,
          uf: bundle.editorial.uf ? { ...bundle.editorial.uf } : null,
          sec: bundle.editorial.sec || [],
        }
      : null
  );

  return (
    <div className="rh-page rh-page--elite gv-nil-page mobile-app" data-testid="vault-nil">
      {loading && !bundle ? (
        <div className="rh-cc-page rh-frame" aria-busy="true" data-testid="nil-elite-loading">
          <div className="rh-cc-skeleton" style={{ minHeight: 280, borderRadius: 16 }} />
          <div className="rh-cc-skeleton" style={{ minHeight: 180, borderRadius: 12, marginTop: 16 }} />
        </div>
      ) : null}

      {error && !bundle ? (
        <div className="rh-frame">
          <UiError message={error} retry={() => void reload()} backHref="/vault" backLabel="← Home" />
        </div>
      ) : null}

      {bundle ? (
        <div className="rh-cc-page nil-cc-page">
          <NilHero
            hero={bundle.hero}
            money={bundle.money}
            desk={bundle.desk}
            topEarners={bundle.rosterEarners || []}
          />

          <NilPositionRooms rooms={bundle.positionRooms || []} />

          <div className="nil-desk-stack rh-frame">
            <div className="nil-desk-duo">
              <div className="nil-desk-duo__primary">
                <NilRosterEarners earners={bundle.rosterEarners || []} startRank={1} />
              </div>
              {landscape ? (
                <div className="nil-desk-duo__secondary">
                  <NilProgramRankingsTable landscape={landscape} />
                </div>
              ) : null}
            </div>
            <NilLeaderboard marketBoard={bundle.marketBoard} />

            <div className="nil-desk-foot">
              <p className="nil-desk-foot__meta">
                {bundle.desk?.provider || 'Sideline NIL Market Index'}
                {bundle.generatedAt
                  ? ` · Updated ${new Date(bundle.generatedAt).toLocaleString()}`
                  : ''}
              </p>
              <button
                type="button"
                className="nil-editorial-toggle"
                onClick={handleRefresh}
                disabled={refreshing || loading}
              >
                {refreshing || loading ? 'Refreshing…' : 'Refresh desk'}
              </button>
            </div>
          </div>

          <p className="nil-disclaimer rh-frame">
            2026 season is over. Player dollars are GatorVault 2027 keep estimates, not audited
            contracts. On3 confirmed is a floor. Football $38M is the 2027 keep pool. All-sport
            school markets are Sideline. Sideline player shares are not on this board.
          </p>
        </div>
      ) : null}
    </div>
  );
}
