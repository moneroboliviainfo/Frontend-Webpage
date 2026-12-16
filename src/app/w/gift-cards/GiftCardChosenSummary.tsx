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
          <p className="gift-card-chosen__price">{describeTypePrice(type)}</p>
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
            Monto
            {type.minAmount !== null &&
              ` (mínimo ${formatBs(type.minAmount, 2)}`}
            {type.minAmount !== null &&
              type.maxAmount !== null &&
              `, máximo ${formatBs(type.maxAmount, 2)}`}
            {type.minAmount !== null && ')'}
          </label>
          <input
            id="gift-card-amount"
            type="number"
            min={type.minAmount ?? undefined}
            max={type.maxAmount ?? undefined}
            step="0.01"
            value={amount}
            onChange={(e) => onAmountChange(e.target.value)}
            placeholder={type.minAmount ?? ''}
            style={{
              width: '100%',
              padding: '0.625rem 0.75rem',
              borderRadius: '0.5rem',
              border: `1px solid ${amountError ? '#dc2626' : '#d1d5db'}`,
            }}
          />
          {amountError && (
            <p
              style={{
                color: '#dc2626',
                fontSize: '0.8rem',
                marginTop: '0.25rem',
              }}
            >
              {amountError}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default GiftCardChosenSummary;
