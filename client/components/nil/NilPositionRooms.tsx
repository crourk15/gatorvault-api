'use client';

import React from 'react';
import type { NilElitePositionRoom } from '@/lib/nil-elite-api';

type Props = {
  rooms: NilElitePositionRoom[];
};

export function NilPositionRooms({ rooms }: Props): React.ReactElement | null {
  if (!rooms?.length) return null;

  return (
    <section
      className="nil-elite-section nil-elite-section--rooms rh-frame"
      data-testid="nil-position-rooms"
    >
      <header className="nil-elite-section__head">
        <h2 className="nil-elite-section__title">Money left by position</h2>
        <p className="nil-elite-section__sub">
          2027 football keep pool split by room. Keeping is who is still here. Leftover is
          what Florida can still spend — portal or depth.
        </p>
      </header>

      <div className="nil-pos-rooms">
        {rooms.map((room) => (
          <article
            key={room.id}
            className={`nil-pos-room${room.over ? ' is-over' : ''}`}
            data-room={room.id}
          >
            <header className="nil-pos-room__head">
              <h3 className="nil-pos-room__pos">{room.label}</h3>
              <span className="nil-pos-room__share">{room.sharePct}% of pool</span>
            </header>
            <p className="nil-pos-room__budget">
              Budget <strong>{room.budgetLabel}</strong>
            </p>
            <p className="nil-pos-room__keeping">
              Keeping {room.keepingLabel}
              {room.keeperCount ? ` · ${room.keeperCount}` : ''}
            </p>
            <p className="nil-pos-room__leftover">
              <strong>{room.leftoverLabel}</strong>
              <span>{room.over ? 'over keep' : 'left to spend'}</span>
            </p>
            {room.keepers.length ? (
              <ul className="nil-pos-room__keepers">
                {room.keepers.map((p) => (
                  <li key={p.slug || p.name}>
                    {p.name} <em>{p.nilValuation}</em>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="nil-pos-room__empty">No named keepers in this room.</p>
            )}
            {room.note ? <p className="nil-pos-room__note">{room.note}</p> : null}
          </article>
        ))}
      </div>
    </section>
  );
}
