'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { fetchRecruitingPortalPayload } from '@/lib/recruiting-api';
import { playerProfilePath } from '@/lib/player-routes';
import { ensurePlayerSlug, isValidSlug } from '@/lib/slug';
import { navigateVaultHref } from '@/lib/navigate-vault-href';
import {
  PORTAL_PREP_SEED,
  daysUntilPortalOpen,
  namelessPortalPrep,
  portalChip,
  type FanPortalPrep,
  type FanPortalPrepChip,
  type FanPortalPrepRoom,
} from '@/lib/portal-prep';

/** Same cadence as Gator Nation Live — names follow the live API, not a baked top five. */
const PORTAL_ROOM_REFRESH_MS = 20_000;

function chipHref(chip: FanPortalPrepChip): string {
  const portal = chip.status === 'gap' || chip.status === 'scan';
  return playerProfilePath(
    chip.slug,
    portal ? 'PORTAL' : 'HIGH_SCHOOL',
    true,
    chip.name,
    portal ? 'futurecast' : 'recruiting'
  );
}

function chipHasProfile(chip: FanPortalPrepChip): boolean {
  return isValidSlug(ensurePlayerSlug(chip.slug, chip.name));
}

/** Capacitor has no per-slug HTML. An `<a href>` tap is swallowed on iOS. */
function PortalProfileButton({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <button
      type="button"
      className={className}
      data-testid="portal-call-open"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        navigateVaultHref(href);
      }}
    >
      {children}
    </button>
  );
}

function chipLabel(chip: FanPortalPrepChip): string {
  const bits = [chip.name];
  if (chip.committedTo) bits.push(chip.committedTo);
  return bits.join(' · ');
}

function sizeLine(chip: FanPortalPrepChip): string | null {
  const bits = [];
  if (chip.ht) bits.push(chip.ht.replace(/"/g, ''));
  if (chip.wt) bits.push(String(chip.wt));
  return bits.length ? bits.join(' ') : null;
}

function conferenceLine(chip: FanPortalPrepChip): string | null {
  const conf = String(chip.conference || '').trim();
  if (!conf) return null;
  const job = String(chip.idlJob || '').trim();
  if (job && conf.toLowerCase().startsWith(job.toLowerCase())) {
    return conf.slice(job.length).replace(/^\s*[·•]\s*/, '').trim() || null;
  }
  return conf;
}

function CallCards({ rows }: { rows: FanPortalPrepChip[] }): React.ReactElement | null {
  if (!rows.length) return null;
  return (
    <div className="gv-rh-portal-room__chips gv-rh-portal-room__chips--scan" data-testid="portal-gv-calls">
      <p className="gv-rh-portal-room__chip-label">GatorVault call</p>
      <ul className="gv-rh-portal-room__calls">
        {rows.map((chip) => {
          const school = chip.school || chip.committedTo;
          const size = sizeLine(chip);
          const meta = [
            school,
            conferenceLine(chip),
            size,
            chip.snaps != null ? `${chip.snaps} snaps` : null,
            chip.pffGrade != null ? `PFF ${Number(chip.pffGrade).toFixed(1)}` : null,
            chip.yearsLeft != null ? `${chip.yearsLeft} yr left` : null,
          ].filter(Boolean);
          const href = chipHasProfile(chip) ? `${chipHref(chip)}?from=portal` : '';
          const body = (
            <>
              <div className="gv-rh-portal-room__call-head">
                <span className="gv-rh-portal-room__call-name">{chip.name}</span>
                {chip.idlJob ? (
                  <span className="gv-rh-portal-room__call-job">{chip.idlJob}</span>
                ) : null}
                {chip.announcedPortal ? (
                  <span className="gv-rh-portal-room__call-stamp">Entering portal</span>
                ) : null}
              </div>
              {meta.length ? <p className="gv-rh-portal-room__call-meta">{meta.join(' · ')}</p> : null}
            </>
          );
          return (
            <li key={chip.slug || chip.name} className="gv-rh-portal-room__call">
              {href ? (
                <PortalProfileButton href={href} className="gv-rh-portal-room__call-link">
                  {body}
                </PortalProfileButton>
              ) : (
                <div className="gv-rh-portal-room__call-link">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function RoomChips({
  label,
  rows,
  kind,
}: {
  label: string;
  rows: FanPortalPrepChip[];
  kind: 'signed' | 'gap' | 'scan';
}): React.ReactElement | null {
  if (!rows.length) return null;
  return (
    <div className={`gv-rh-portal-room__chips gv-rh-portal-room__chips--${kind}`}>
      <p className="gv-rh-portal-room__chip-label">{label}</p>
      <ul className="gv-rh-portal-room__signed">
        {rows.map((chip) => {
          const href = chipHasProfile(chip) ? chipHref(chip) : '';
          const text = chipLabel(chip);
          return (
            <li key={chip.slug || chip.name}>
              {href ? (
                <PortalProfileButton href={href} className="gv-rh-portal-room__chip-link">
                  {text}
                </PortalProfileButton>
              ) : (
                text
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function isHuntRoom(tier: string): boolean {
  return tier === 'must-add' || tier === 'high';
}

function CallSkeleton(): React.ReactElement {
  return (
    <div className="gv-rh-portal-room__chips gv-rh-portal-room__chips--scan" aria-hidden="true">
      <p className="gv-rh-portal-room__chip-label">GatorVault call</p>
      <ul className="gv-rh-portal-room__calls">
        {[0, 1, 2].map((i) => (
          <li key={i} className="gv-rh-portal-room__call gv-rh-portal-room__call--skeleton" />
        ))}
      </ul>
    </div>
  );
}

function RoomCard({
  room,
  loading,
}: {
  room: FanPortalPrepRoom;
  loading?: boolean;
}): React.ReactElement {
  const signed = (room.alreadySigned || []).map(portalChip).filter(Boolean) as FanPortalPrepChip[];
  const fillers = (room.gapFillers || []).map(portalChip).filter(Boolean) as FanPortalPrepChip[];
  const scans = (room.scanTargets || []).map(portalChip).filter(Boolean) as FanPortalPrepChip[];
  const hunt = room.hunt || room.dek;
  return (
    <li className={`gv-rh-portal-room gv-rh-portal-room--${room.tier}`}>
      <span className="gv-rh-portal-room__rank">#{room.rank}</span>
      <div className="gv-rh-portal-room__main">
        <div className="gv-rh-portal-room__head">
          <h3 className="gv-rh-portal-room__pos">{room.room}</h3>
          <span className="gv-rh-portal-room__tier">{room.tierLabel}</span>
        </div>
        {hunt ? <p className="gv-rh-portal-room__hunt">{hunt}</p> : null}
        <RoomChips label="On the 2027 board" rows={signed} kind="signed" />
        {loading && !scans.length ? <CallSkeleton /> : <CallCards rows={scans} />}
        <RoomChips label="Fits this hole" rows={fillers} kind="gap" />
      </div>
    </li>
  );
}

/** FutureCast Portal Room — ranked holes with GatorVault calls on every room. */
export function PortalList(): React.ReactElement {
  const [prep, setPrep] = useState<FanPortalPrep>(() => namelessPortalPrep(PORTAL_PREP_SEED));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    function applyLive(data: { prep?: FanPortalPrep | null }): boolean {
      if (cancelled) return false;
      if (data.prep && Array.isArray(data.prep.rooms) && data.prep.rooms.length > 0) {
        setPrep(data.prep);
        setLoading(false);
        return true;
      }
      return false;
    }

    function loadQuiet(): void {
      void fetchRecruitingPortalPayload()
        .then(applyLive)
        .catch(() => {
          /* keep "Loading live GatorVault calls…" until a live payload lands */
        });
    }

    loadQuiet();
    const timer = window.setInterval(loadQuiet, PORTAL_ROOM_REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') loadQuiet();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onVisible);
    };
  }, []);

  const daysLeft = useMemo(() => {
    if (typeof prep.window.daysUntilOpen === 'number') return prep.window.daysUntilOpen;
    return daysUntilPortalOpen(prep.window.opens);
  }, [prep.window.daysUntilOpen, prep.window.opens]);
  const windowOpen = prep.season?.active === true;
  const huntRooms = (prep.rooms || []).filter((row) => isHuntRoom(row.tier));
  const holdRooms = (prep.rooms || []).filter((row) => !isHuntRoom(row.tier));

  return (
    <section className="gv-rh-portal-prep fc-portal-room" data-testid="portal-prep">
      <header className="fc-portal-room__head">
        <p className="fc-portal-room__kicker">{prep.window.label}</p>
        <h2 className="fc-portal-room__title">Portal Room</h2>
        <p className="fc-portal-room__dek">{prep.thesis.line}</p>
        {loading ? (
          <p className="fc-portal-room__loading" role="status" aria-live="polite" data-testid="portal-loading">
            Loading live GatorVault calls…
          </p>
        ) : null}
        <div className="fc-portal-room__pills" role="list">
          <span role="listitem">
            {windowOpen ? 'Window open' : `Opens in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`}
          </span>
          <span role="listitem">
            Must add {prep.mustAdd.length ? prep.mustAdd.join(' · ') : '—'}
          </span>
          <span role="listitem">{prep.thesis.addCount.replace(/ difference makers$/i, '') || '10–12'}</span>
        </div>
      </header>

      <div className="gv-rh-portal-prep__board">
        <h3 className="gv-rh-portal-prep__section-title">Must buy</h3>
        <ol className="gv-rh-portal-prep__rooms gv-rh-portal-prep__rooms--hunt" data-testid="portal-rooms">
          {huntRooms.map((room) => (
            <RoomCard key={room.room} room={room} loading={loading} />
          ))}
        </ol>
      </div>

      {holdRooms.length ? (
        <div className="gv-rh-portal-prep__board gv-rh-portal-prep__board--hold">
          <h3 className="gv-rh-portal-prep__section-title">Hold the room</h3>
          <ol className="gv-rh-portal-prep__rooms gv-rh-portal-prep__rooms--hold" data-testid="portal-hold-rooms">
            {holdRooms.map((room) => (
              <RoomCard key={room.room} room={room} loading={loading} />
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
}

/** @deprecated use PortalList */
export const RecruitingPortalSection = PortalList;
