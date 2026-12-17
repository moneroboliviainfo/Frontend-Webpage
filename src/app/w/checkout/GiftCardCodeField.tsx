'use client';

import React, { useState } from 'react';
import { normalizeGiftCardCode } from '@/utils/giftCardCode';
import {
  lookupGiftCard,
  type GiftCardLookup,
} from '@/services/giftCardService';
import { isApiStatus } from '@/shared/api/client';
import { formatBs } from '@/shared/lib/formatCurrency';

interface GiftCardCodeFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Hidden where a gift card cannot apply at all (a FedEx-only checkout). */
  disabled?: boolean;
  /** Garments after discounts — the most a gift card can ever cover. */
  itemsTotal?: number;
  /** Garments plus delivery: what is actually owed. */
  orderTotal?: number;
}

/**
 * Where the customer puts a gift card towards this purchase, and checks what
 * it is worth before committing to anything.
 *
 * The balance comes from `POST /web-page/gift-cards/lookup`, which reads
 * without spending. Two things about that endpoint shape this component:
 *
 * 1. **Its rate limit is shared with the payment step** (10/minute per IP),
 *    so a wasted lookup is an attempt the customer may not have left when
 *    they try to pay. Hence a deliberate button, no lookup while typing, and
 *    no second lookup for a code already checked.
 * 2. **It reserves nothing.** The figure shown here is an estimate; the
 *    binding one appears at the payment step. Said out loud below, because
 *    otherwise two different numbers look like a bug.
 */
const GiftCardCodeField: React.FC<GiftCardCodeFieldProps> = ({
  value,
  onChange,
  disabled = false,
  itemsTotal,
  orderTotal,
}) => {
  const [isOpen, setIsOpen] = useState(value.trim().length > 0);
  const [isChecking, setIsChecking] = useState(false);
  const [lookup, setLookup] = useState<GiftCardLookup | null>(null);
  /** The code `lookup` belongs to, so a changed code invalidates it. */
  const [checkedCode, setCheckedCode] = useState('');
  const [lookupError, setLookupError] = useState('');

  if (disabled) return null;

  const normalized = value.trim() ? normalizeGiftCardCode(value) : null;
  const looksWrong = normalized?.kind === 'invalid';
  const sendable = normalized !== null && !looksWrong;
  const alreadyChecked = sendable && normalized.value === checkedCode;

  const handleChange = (next: string) => {
    onChange(next);
    // A different code makes the old answer meaningless.
    if (lookup || lookupError) {
      setLookup(null);
      setLookupError('');
    }
  };

  const handleCheck = async () => {
    if (!sendable || alreadyChecked) return;

    setIsChecking(true);
    setLookupError('');
    try {
      const result = await lookupGiftCard(normalized.value);
      setLookup(result);
      setCheckedCode(normalized.value);
    } catch (err) {
      console.error('Gift card lookup failed:', err);
      setLookup(null);
      setLookupError(
        isApiStatus(err, 429)
          ? 'Demasiadas consultas seguidas. Espera un momento antes de volver a intentar.'
          : err instanceof Error && err.message
            ? err.message
            : 'No pudimos consultar esta gift card.',
      );
    } finally {
      setIsChecking(false);
    }
  };

  const available = lookup ? Number(lookup.available) : 0;
  // The card never pays delivery, so what it can cover is capped by the
  // garments, not by its own balance.
  const covers =
    lookup && itemsTotal !== undefined ? Math.min(available, itemsTotal) : null;
  const left =
    covers !== null && orderTotal !== undefined
      ? Math.max(0, orderTotal - covers)
      : null;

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

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <input
          id="gift-card-code"
          type="text"
          value={value}
          onChange={(e) => handleChange(e.target.value)}
          placeholder="GC-XXXX-XXXX"
          autoComplete="off"
          spellCheck={false}
          style={{
            flex: 1,
            // Zero so the field can shrink instead of pushing the button off
            // the row on a narrow screen.
            minWidth: 0,
            padding: '0.625rem 0.75rem',
            borderRadius: '0.5rem',
            border: `1px solid ${
              looksWrong || lookupError ? '#dc2626' : '#d1d5db'
            }`,
            fontFamily: 'monospace',
            letterSpacing: '0.03em',
            background: '#fff',
          }}
        />
        <button
          type="button"
          onClick={handleCheck}
          disabled={!sendable || alreadyChecked || isChecking}
          style={{
            padding: '0.625rem 1rem',
            borderRadius: '0.5rem',
            border: 'none',
            background:
              !sendable || alreadyChecked || isChecking
                ? '#9ca3af'
                : 'var(--color-primary)',
            color: '#fff',
            fontWeight: 600,
            fontSize: '0.875rem',
            cursor:
              !sendable || alreadyChecked || isChecking ? 'default' : 'pointer',
          }}
        >
          {isChecking ? 'Consultando...' : 'Consultar'}
        </button>
      </div>

      {looksWrong ? (
        <p
          style={{
            color: '#dc2626',
            fontSize: '0.8rem',
            marginTop: '0.375rem',
          }}
        >
          Revisa el código: son 8 caracteres, como GC-AB12-CD34.
        </p>
      ) : lookupError ? (
        <p
          style={{
            color: '#dc2626',
            fontSize: '0.8rem',
            marginTop: '0.375rem',
          }}
        >
          {lookupError}
        </p>
      ) : lookup ? (
        <div
          style={{
            marginTop: '0.625rem',
            padding: '0.625rem 0.75rem',
            borderRadius: '0.5rem',
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#065f46',
            fontSize: '0.8125rem',
          }}
        >
          <p style={{ margin: 0, fontWeight: 600 }}>
            {lookup.typeName ? `Gift card ${lookup.typeName}: ` : 'Gift card: '}
            {formatBs(available, 2)} disponibles
          </p>
          {covers !== null && left !== null && (
            <p style={{ margin: '0.25rem 0 0' }}>
              Se descontarán {formatBs(covers, 2)} de tus prendas. Quedarán{' '}
              <strong>{formatBs(left, 2)}</strong> por pagar.
            </p>
          )}
          {/* The lookup holds nothing, so this is a forecast. Without saying
              so, the figure at the payment step can differ and read as a
              fault. */}
          <p style={{ margin: '0.375rem 0 0', opacity: 0.85 }}>
            Es un cálculo aproximado. El monto final se confirma al pagar.
          </p>
        </div>
      ) : (
        <p
          style={{
            color: '#6b7280',
            fontSize: '0.8rem',
            marginTop: '0.375rem',
          }}
        >
          {/* Stated up front because it changes which method they should pick:
              the accountant's rule is that the gift card covers garments
              only. */}
          Se descuenta de tus prendas. El envío se paga aparte, con QR o
          tarjeta.
        </p>
      )}

      {value.trim().length > 0 && (
        <button
          type="button"
          onClick={() => {
            onChange('');
            setLookup(null);
            setLookupError('');
            setCheckedCode('');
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
