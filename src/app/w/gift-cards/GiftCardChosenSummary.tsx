'use client';

import React from 'react';
import {
  describeTypeBonus,
  describeTypePrice,
  isFreeAmountType,
  type GiftCardType,
} from '@/services/giftCardService';
import { formatBs } from '@/shared/lib/formatCurrency';
import './GiftCardCatalog.css';

interface GiftCardChosenSummaryProps {
  type: GiftCardType;
  /** Back to the catalog. */
  onChange: () => void;
  /** Only used by a free-amount type; ignored otherwise. */
  amount: string;
  onAmountChange: (value: string) => void;
  amountError?: string;
}

/** Steps offered as one-tap raises on a free-amount card. */
const QUICK_RAISES = [500, 1000, 5000];

/**
 * What the customer picked, kept in view while they fill in their details.
 *
 * Replaces the full picker in the form: once the choice is made, showing
 * every other card again is noise — but leaving no trace of it is worse,
 * because the form asks for a CI and a phone number with nothing on screen
 * saying what is being bought.
 */
const GiftCardChosenSummary: React.FC<GiftCardChosenSummaryProps> = ({
  type,
  onChange,
  amount,
  onAmountChange,
  amountError,
}) => {
  const bonus = describeTypeBonus(type);
  const freeAmount = isFreeAmountType(type);

  const min = type.minAmount === null ? null : Number(type.minAmount);
  const max = type.maxAmount === null ? null : Number(type.maxAmount);
  const current = Number(amount);
  const hasAmount = amount.trim() !== '' && !Number.isNaN(current);

  /**
   * The headline figure.
   *
   * On a free-amount card it tracks what the customer actually typed, not
   * the catalog's "Desde Bs 5.000" — reading "desde" next to a box already
   * holding 5.000 was the thing that made this confusing.
   */
  const headline =
    freeAmount && hasAmount ? formatBs(current, 2) : describeTypePrice(type);

  const raise = (step: number) => {
    const base = hasAmount ? current : (min ?? 0);
    const next = max === null ? base + step : Math.min(base + step, max);
    onAmountChange(String(next));
  };

  const canRaise = max === null || !hasAmount || current < max;

  return (
    <div className="gift-card-chosen">
      <div className="gift-card-chosen__row">
        {type.coverImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={type.coverImageUrl}
            alt=""
            className="gift-card-chosen__cover"
          />
        ) : (
          <div className="gift-card-chosen__cover gift-card-item__cover--empty" />
        )}

        <div className="gift-card-chosen__info">
          <p className="gift-card-chosen__label">Tu gift card</p>
          <p className="gift-card-chosen__name">{type.name}</p>
          <p className="gift-card-chosen__price">{headline}</p>
          {bonus && <p className="gift-card-item__bonus">{bonus}</p>}
        </div>

        <button
          type="button"
          onClick={onChange}
          className="gift-card-chosen__change"
        >
          Cambiar
        </button>
      </div>

      {/* Only a free-amount type asks for a figure: sending `amount` for a
          fixed one is a 400. */}
      {freeAmount && (
        <div className="gift-card-chosen__amount">
          <label
            htmlFor="gift-card-amount"
            className="gift-card-chosen__amount-label"
          >
            Monto de la gift card
          </label>
          <p
            id="gift-card-amount-help"
            className="gift-card-chosen__amount-help"
          >
            {min !== null
              ? `El monto mínimo es ${formatBs(min, 2)} y ya está asignado. Puedes aumentarlo si lo deseas`
              : 'Indica el monto que deseas cargar'}
            {max !== null ? `, hasta ${formatBs(max, 2)}.` : '.'}
          </p>

          <div className="gift-card-chosen__amount-field">
            <span aria-hidden="true">Bs.</span>
            <input
              id="gift-card-amount"
              type="number"
              inputMode="decimal"
              min={min ?? undefined}
              max={max ?? undefined}
              step="0.01"
              value={amount}
              onChange={(e) => onAmountChange(e.target.value)}
              aria-describedby="gift-card-amount-help"
            />
          </div>

          {canRaise && (
            <div className="gift-card-chosen__raises">
              {QUICK_RAISES.filter(
                (step) =>
                  max === null ||
                  (hasAmount ? current : (min ?? 0)) + step <= max,
              ).map((step) => (
                <button
                  key={step}
                  type="button"
                  onClick={() => raise(step)}
                  className="gift-card-chosen__raise"
                >
                  +{step.toLocaleString('es-BO')}
                </button>
              ))}
            </div>
          )}

          {amountError && (
            <p className="gift-card-chosen__amount-error">{amountError}</p>
          )}
        </div>
      )}
    </div>
  );
};

export default GiftCardChosenSummary;
