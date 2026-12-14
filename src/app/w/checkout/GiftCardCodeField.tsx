'use client';

import React, { useState } from 'react';
import { normalizeGiftCardCode } from '@/utils/giftCardCode';

interface GiftCardCodeFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Hidden where a gift card cannot apply at all (a FedEx-only checkout). */
  disabled?: boolean;
}

/**
 * Where the customer puts a gift card towards this purchase.
 *
 * Sits **above** the payment methods, and that placement is the whole point:
 * choosing card is one-way (Cybersource cannot un-sign a charge), so the
 * backend refuses to apply a gift card once the order has moved to card. Asked
 * for afterwards, the field would simply not work.
 *
 * Collapsed by default so the usual customer — who has no gift card — walks
 * past a single line of text instead of an empty box asking for a code.
 */
const GiftCardCodeField: React.FC<GiftCardCodeFieldProps> = ({
  value,
  onChange,
  disabled = false,
}) => {
  const [isOpen, setIsOpen] = useState(value.trim().length > 0);

  if (disabled) return null;

  const kind = value.trim() ? normalizeGiftCardCode(value).kind : null;
  const looksWrong = kind === 'invalid';

  if (!isOpen) {
    return (
      <div style={{ marginBottom: '1rem' }}>
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            color: 'var(--color-primary)',
            fontSize: '0.875rem',
            fontWeight: 500,
            cursor: 'pointer',
            textDecoration: 'underline',
          }}
        >
          ¿Tienes una gift card?
        </button>
      </div>
    );
  }

  return (
    <div
      style={{
        marginBottom: '1rem',
        padding: '0.875rem 1rem',
        border: '1px solid #e5e7eb',
        borderRadius: '0.5rem',
        background: '#fafafa',
      }}
    >
      <label
        htmlFor="gift-card-code"
        style={{
          display: 'block',
          fontSize: '0.875rem',
          fontWeight: 600,
          marginBottom: '0.375rem',
        }}
      >
        Código de gift card
      </label>
      <input
        id="gift-card-code"
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="GC-XXXX-XXXX"
        autoComplete="off"
        spellCheck={false}
        style={{
          width: '100%',
          padding: '0.625rem 0.75rem',
          borderRadius: '0.5rem',
          border: `1px solid ${looksWrong ? '#dc2626' : '#d1d5db'}`,
          fontFamily: 'monospace',
          letterSpacing: '0.03em',
        }}
      />
      {looksWrong ? (
        <p
          style={{ color: '#dc2626', fontSize: '0.8rem', marginTop: '0.375rem' }}
        >
          Revisa el código: son 8 caracteres, como GC-AB12-CD34.
        </p>
      ) : (
        <p style={{ color: '#6b7280', fontSize: '0.8rem', marginTop: '0.375rem' }}>
          {/* Stated up front because it changes which method they should pick:
              the accountant's rule is that the gift card covers garments only. */}
          Se descuenta de tus prendas. El envío se paga aparte, con QR o
          tarjeta.
        </p>
      )}
      {value.trim().length > 0 && (
        <button
          type="button"
          onClick={() => {
            onChange('');
            setIsOpen(false);
          }}
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            marginTop: '0.5rem',
            color: '#6b7280',
            fontSize: '0.8rem',
            cursor: 'pointer',
            textDecoration: 'underline',
          }}
        >
          Quitar
        </button>
      )}
    </div>
  );
};

export default GiftCardCodeField;
