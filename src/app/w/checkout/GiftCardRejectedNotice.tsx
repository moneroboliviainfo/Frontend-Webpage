'use client';

import React from 'react';

interface GiftCardRejectedNoticeProps {
  message: string;
  /** Disabled while either action is in flight. */
  isBusy: boolean;
  onRetry: () => void;
  onContinueWithout: () => void;
}

/**
 * Shown when the order went through but the gift card did not.
 *
 * Both ways out act on the order that already exists: a refused code leaves a
 * pending order holding the garments, so pressing "pay" again must not create
 * a second reservation for the same stock. That is why this is a notice with
 * its own actions rather than a plain error message.
 */
const GiftCardRejectedNotice: React.FC<GiftCardRejectedNoticeProps> = ({
  message,
  isBusy,
  onRetry,
  onContinueWithout,
}) => (
  <div
    style={{
      padding: '0.875rem 1rem',
      backgroundColor: '#fffbeb',
      border: '1px solid #fde68a',
      borderRadius: '0.5rem',
      margin: '1rem 0',
    }}
  >
    <p
      style={{
        color: '#92400e',
        fontSize: '0.875rem',
        margin: 0,
        marginBottom: '0.25rem',
      }}
    >
      <strong>No pudimos aplicar tu gift card.</strong> {message}
    </p>
    <p
      style={{
        color: '#92400e',
        fontSize: '0.8rem',
        margin: 0,
        marginBottom: '0.75rem',
      }}
    >
      Tu pedido quedó reservado. Corrige el código y vuelve a intentar, o
      continúa pagando el total.
    </p>
    <div className="flex items-center" style={{ gap: '1rem', flexWrap: 'wrap' }}>
      <button
        type="button"
        onClick={onRetry}
        disabled={isBusy}
        style={{
          background: 'none',
          border: 'none',
          padding: 0,
          color: 'var(--color-primary)',
          fontSize: '0.875rem',
          fontWeight: 600,
          cursor: isBusy ? 'default' : 'pointer',
          textDecoration: 'underline',
          opacity: isBusy ? 0.6 : 1,
        }}
      >
        Reintentar con este código
      </button>
      <button
        type="button"
        onClick={onContinueWithout}
        disabled={isBusy}
        style={{
          background: 'none',
          border: 'none',
          padding: 0,
          color: '#6b7280',
          fontSize: '0.875rem',
          cursor: isBusy ? 'default' : 'pointer',
          textDecoration: 'underline',
          opacity: isBusy ? 0.6 : 1,
        }}
      >
        Pagar sin la gift card
      </button>
    </div>
  </div>
);

export default GiftCardRejectedNotice;
