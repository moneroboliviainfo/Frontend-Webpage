'use client';

import React from 'react';
import Image from 'next/image';
import {
  CAMPAIGN_CLOSES_AT,
  CAMPAIGN_OPENS_AT,
  type CampaignPhase,
} from '@/shared/config/giftCardCampaign';
import './GiftCardCountdownCover.css';

/** The artwork is 1877 × 981; these keep its ratio so nothing is cropped. */
const WIDTH = 1877;
const HEIGHT = 981;

interface Remaining {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

const splitRemaining = (ms: number): Remaining => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
};

const pad = (n: number): string => String(n).padStart(2, '0');

const remainingFor = (
  phase: CampaignPhase | null,
  now: number | null,
): Remaining | null => {
  if (now === null) return null;
  if (phase === 'before') return splitRemaining(CAMPAIGN_OPENS_AT - now);
  if (phase === 'open') return splitRemaining(CAMPAIGN_CLOSES_AT - now);
  return null;
};

interface GiftCardCountdownCoverProps {
  /** `null` before the clock starts: the banner shows with no countdown. */
  phase: CampaignPhase | null;
  now: number | null;
}

/**
 * The campaign banner with its countdown, for the phases where there is
 * nothing to sell yet (or no longer).
 *
 * Deliberately **uncropped**: see the note at the top of the stylesheet.
 */
export const GiftCardCountdownCover: React.FC<GiftCardCountdownCoverProps> = ({
  phase,
  now,
}) => {
  const remaining = remainingFor(phase, now);

  const label = phase === 'before' ? 'Faltan para el lanzamiento' : null;
  const note =
    phase === 'before'
      ? 'Disponibles desde el viernes 18 de diciembre.'
      : 'La venta de gift cards de Navidad terminó.';

  return (
    <section className="gift-card-cover">
      <div className="gift-card-cover__media">
        <Image
          src="/images/portadagifcard.webp"
          alt="Monero Christmas Gift Card"
          width={WIDTH}
          height={HEIGHT}
          // First thing on the page, so unlike the hero button it is worth
          // fetching early.
          priority
          className="gift-card-cover__image"
          sizes="(max-width: 1152px) 100vw, 1152px"
        />
      </div>

      {/* Rendered even with no countdown: the note alone still tells the
          visitor where they are. */}
      <div className="gift-card-cover__panel">
        {label && <p className="gift-card-cover__label">{label}</p>}

        {remaining && (
          <div
            className="gift-card-cover__units"
            // Not announced: a screen reader reciting every second would make
            // the page unusable. The note below carries the date in words,
            // which is the part that matters.
            aria-live="off"
          >
            {[
              { value: remaining.days, name: 'días' },
              { value: remaining.hours, name: 'horas' },
              { value: remaining.minutes, name: 'min' },
              { value: remaining.seconds, name: 'seg' },
            ].map((unit) => (
              <div key={unit.name} className="gift-card-cover__unit">
                <span className="gift-card-cover__value">
                  {pad(unit.value)}
                </span>
                <span className="gift-card-cover__unit-name">{unit.name}</span>
              </div>
            ))}
          </div>
        )}

        <p className="gift-card-cover__note">{note}</p>
      </div>
    </section>
  );
};

/**
 * The same art as the page's backdrop while buying is open, under a white
 * veil, with the gift cards on top of it.
 *
 * Cropping is fine here and nowhere else: behind the veil the photograph is
 * atmosphere rather than something anyone has to read.
 */
export const GiftCardBackdrop: React.FC = () => (
  <div className="gift-card-backdrop" aria-hidden="true" />
);

/** Compact "time left to buy" bar, for the open phase. */
export const GiftCardCountdownStrip: React.FC<GiftCardCountdownCoverProps> = ({
  phase,
  now,
}) => {
  const remaining = remainingFor(phase, now);
  if (!remaining) return null;

  return (
    <div className="gift-card-strip">
      <p className="gift-card-strip__label">Quedan para comprar</p>
      <span className="gift-card-strip__time" aria-live="off">
        {pad(remaining.days)}d {pad(remaining.hours)}h {pad(remaining.minutes)}m{' '}
        {pad(remaining.seconds)}s
      </span>
    </div>
  );
};

export default GiftCardCountdownCover;
