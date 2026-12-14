'use client';

import React from 'react';
import { formatBs } from '@/shared/lib/formatCurrency';
import {
  describeTypeBonus,
  isFreeAmountType,
  type GiftCardType,
} from '@/services/giftCardService';

interface GiftCardTypePickerProps {
  types: GiftCardType[];
  selectedId: number | null;
  onSelect: (type: GiftCardType) => void;
  /** Amount for a free-amount type; ignored by fixed ones. */
  amount: string;
  onAmountChange: (value: string) => void;
  typeError?: string;
  amountError?: string;
}

/** What the card costs, as a line of text under its name. */
const describePrice = (type: GiftCardType): string => {
  if (type.fixedAmount !== null) return formatBs(type.fixedAmount, 2);
  if (type.minAmount !== null) return `Desde ${formatBs(type.minAmount, 2)}`;
  return 'Monto a elegir';
};

/**
 * Picks which gift card is being bought.
 *
 * Replaces the free-form amount box the page used until 2026-12-09: the
 * backend now requires a `typeId` from its own catalog, and only a type the
 * admin marked as free-amount still lets the buyer name a figure.
 */
const GiftCardTypePicker: React.FC<GiftCardTypePickerProps> = ({
  types,
  selectedId,
  onSelect,
  amount,
  onAmountChange,
  typeError,
  amountError,
}) => {
  const selected = types.find((t) => t.id === selectedId) ?? null;
  const freeAmount = selected !== null && isFreeAmountType(selected);

  return (
    <div style={{ marginBottom: '1.25rem' }}>
      <label
        style={{
          display: 'block',
          fontSize: '0.875rem',
          fontWeight: 600,
          marginBottom: '0.5rem',
        }}
      >
        Elige tu gift card
      </label>

      <div
        style={{
          display: 'grid',
          // Two up on a phone, three from tablet, without a media query: the
          // cards are small enough that a 9rem floor does the same job.
          gridTemplateColumns: 'repeat(auto-fill, minmax(9rem, 1fr))',
          gap: '0.75rem',
        }}
      >
        {types.map((type) => {
          const isSelected = type.id === selectedId;
          const bonus = describeTypeBonus(type);

          return (
            <button
              key={type.id}
              type="button"
              // A sold-out type stays visible on purpose: it tells the buyer
              // the option exists and may come back, which hiding it does not.
              disabled={type.soldOut}
              onClick={() => onSelect(type)}
              aria-pressed={isSelected}
              style={{
                textAlign: 'left',
                padding: 0,
                borderRadius: '0.625rem',
                overflow: 'hidden',
                background: '#fff',
                border: isSelected
                  ? '2px solid var(--color-primary)'
                  : '1px solid #d1d5db',
                cursor: type.soldOut ? 'not-allowed' : 'pointer',
                opacity: type.soldOut ? 0.55 : 1,
                position: 'relative',
              }}
            >
              {type.coverImageUrl ? (
                // Plain <img>: these come from the multimedia host, which is
                // not in the Next image config, and the card art is small.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={type.coverImageUrl}
                  alt=""
                  style={{
                    width: '100%',
                    // The cover art is authored at 1600 × 600.
                    aspectRatio: '8 / 3',
                    objectFit: 'cover',
                    display: 'block',
                  }}
                />
              ) : (
                <div
                  style={{
                    width: '100%',
                    aspectRatio: '8 / 3',
                    background: 'var(--color-secondary, #f3f4f6)',
                  }}
                />
              )}

              <div style={{ padding: '0.5rem 0.625rem 0.625rem' }}>
                <p
                  style={{
                    fontWeight: 700,
                    fontSize: '0.875rem',
                    color: '#111827',
                  }}
                >
                  {type.name}
                </p>
                <p
                  style={{
                    fontSize: '0.875rem',
                    color: '#111827',
                    marginTop: '0.125rem',
                  }}
                >
                  {describePrice(type)}
                </p>
                {bonus && (
                  <p
                    style={{
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      color: 'var(--color-primary)',
                      marginTop: '0.25rem',
                    }}
                  >
                    {bonus}
                  </p>
                )}
                {type.soldOut && (
                  <p
                    style={{
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      color: '#dc2626',
                      marginTop: '0.25rem',
                    }}
                  >
                    Agotada
                  </p>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {typeError && (
        <p
          style={{ color: '#dc2626', fontSize: '0.8rem', marginTop: '0.5rem' }}
        >
          {typeError}
        </p>
      )}

      {selected?.description && (
        <p
          style={{ fontSize: '0.8rem', color: '#6b7280', marginTop: '0.5rem' }}
        >
          {selected.description}
        </p>
      )}

      {/* Only a free-amount type asks for a figure: sending `amount` for a
          fixed one is a 400. */}
      {freeAmount && selected && (
        <div style={{ marginTop: '0.75rem' }}>
          <label
            style={{
              display: 'block',
              fontSize: '0.875rem',
              fontWeight: 600,
              marginBottom: '0.375rem',
            }}
          >
            Monto
            {selected.minAmount !== null &&
              ` (mínimo ${formatBs(selected.minAmount, 2)}`}
            {selected.minAmount !== null &&
              selected.maxAmount !== null &&
              `, máximo ${formatBs(selected.maxAmount, 2)}`}
            {selected.minAmount !== null && ')'}
          </label>
          <input
            type="number"
            min={selected.minAmount ?? undefined}
            max={selected.maxAmount ?? undefined}
            step="0.01"
            value={amount}
            onChange={(e) => onAmountChange(e.target.value)}
            placeholder={selected.minAmount ?? ''}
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

export default GiftCardTypePicker;
