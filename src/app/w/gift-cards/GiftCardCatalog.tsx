'use client';

import React from 'react';
import {
  describeBonusRange,
  describeTypeBonus,
  describeTypePrice,
  describeTypeSaleEnd,
  describeTypeSaleStart,
  isTypeScheduled,
  type GiftCardType,
} from '@/services/giftCardService';
import { formatBs } from '@/shared/lib/formatCurrency';
// Hidden for now, kept for reuse — see the banner below.
// import { GiftCardHeroSign } from '@/components/GiftCardHeroButton';
import './GiftCardCatalog.css';

interface GiftCardCatalogProps {
  types: GiftCardType[];
  onBuy: (type: GiftCardType) => void;
  validityMonths: number | null;
}

/**
 * The shop front: every gift card on offer, laid out to be seen at a glance.
 *
 * This is step one of two. Buying used to put the cards in a side column of
 * the form, which pushed them below the fold and asked for a name and a CI
 * before the customer had even decided what they were buying. Choosing first
 * and filling in afterwards matches the order the decision actually happens
 * in — and it means a phone shows cards, not form fields.
 */
const GiftCardCatalog: React.FC<GiftCardCatalogProps> = ({
  types,
  onBuy,
  validityMonths,
}) => {
  const bonusRange = describeBonusRange(types);

  return (
    <section className="gift-card-catalog">
      {/* Decorative banner, hidden for now and kept here on purpose.
          `GiftCardHeroSign` still lives in components/GiftCardHeroButton.tsx
          with its styles, so bringing it back is uncommenting these two lines
          and its import above.

          Decoration, not a shortcut: this is the page it would link to, which
          is why it is a plain div with `pointer-events: none` rather than a
          link. It was positioned absolutely at the top right from 1024px up,
          so it never moved the heading or the cards. */}
      {/* <GiftCardHeroSign /> */}
      <h1 className="gift-card-catalog__title">Gift cards Monero</h1>
      <p className="gift-card-catalog__subtitle">
        Válidas en cualquiera de nuestras tiendas físicas
        {validityMonths
          ? `, por ${validityMonths} ${validityMonths === 1 ? 'mes' : 'meses'}.`
          : ', sin vencimiento.'}
      </p>

      {/* The headline the campaign is sold on. "Hasta" rather than a flat
        promise: not every card carries a bonus, and the ones that do draw
        theirs within their own range when they are paid for. */}
      {bonusRange && (
        <p className="gift-card-catalog__bonus">
          Compra con una bonificación de {formatBs(bonusRange.min, 0)} hasta{' '}
          {formatBs(bonusRange.max, 0)}
        </p>
      )}

      <div className="gift-card-catalog__grid">
        {types.map((type) => {
          const bonus = describeTypeBonus(type);
          const saleEnd = describeTypeSaleEnd(type);
          // Announced but not on sale yet (doc 18 §7): shown, not buyable.
          const scheduled = isTypeScheduled(type);
          const saleStart = describeTypeSaleStart(type);
          const unavailable = type.soldOut || scheduled;

          return (
            <article
              key={type.id}
              className={`gift-card-item${
                unavailable ? ' gift-card-item--sold-out' : ''
              }`}
            >
              {type.coverImageUrl ? (
                // Plain <img>: served by the multimedia host, which is not in
                // the Next image config.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={type.coverImageUrl}
                  alt=""
                  className="gift-card-item__cover"
                />
              ) : (
                <div className="gift-card-item__cover gift-card-item__cover--empty" />
              )}

              <div className="gift-card-item__body">
                {/* Takes the slack so the buy buttons line up across cards. */}
                <div className="gift-card-item__text">
                  <h2 className="gift-card-item__name">{type.name}</h2>
                  <p className="gift-card-item__price">
                    {describeTypePrice(type)}
                  </p>

                  {bonus && <p className="gift-card-item__bonus">{bonus}</p>}

                  {type.description && (
                    <p className="gift-card-item__description">
                      {type.description}
                    </p>
                  )}

                  {saleStart ? (
                    <p className="gift-card-item__sale-end">{saleStart}</p>
                  ) : (
                    saleEnd && (
                      <p className="gift-card-item__sale-end">{saleEnd}</p>
                    )
                  )}
                </div>

                <button
                  type="button"
                  className="gift-card-item__buy"
                  disabled={unavailable}
                  onClick={() => onBuy(type)}
                >
                  {type.soldOut
                    ? 'Agotada'
                    : scheduled
                      ? 'Próximamente'
                      : 'Comprar'}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};

export default GiftCardCatalog;
