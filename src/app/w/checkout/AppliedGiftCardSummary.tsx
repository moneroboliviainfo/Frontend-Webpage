'use client';

import React from 'react';
import { formatBs } from '@/shared/lib/formatCurrency';
import type { AppliedGiftCard } from '@/utils/confirmOrder';

interface AppliedGiftCardSummaryProps {
  giftCard: AppliedGiftCard | null;
}

/**
 * What the gift card covered and what is still owed.
 *
 * Worth showing even though the QR and card screens already charge the right
 * figure: the order total does **not** go down — the invoice is still issued
 * for the full amount — so without this line the customer sees a total that
 * does not match what they are being asked to pay.
 */
const AppliedGiftCardSummary: React.FC<AppliedGiftCardSummaryProps> = ({
  giftCard,
}) => {
  if (!giftCard || Number(giftCard.applied) <= 0) return null;

  return (
    <div
      style={{
        padding: '0.75rem 1rem',
        backgroundColor: '#ecfdf5',
        border: '1px solid #a7f3d0',
        borderRadius: '0.5rem',
        margin: '1rem 0',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '0.875rem',
          color: '#065f46',
        }}
      >
        <span>Gift card aplicada</span>
        <strong>−{formatBs(giftCard.applied, 2)}</strong>
      </div>
      {Number(giftCard.bonus) > 0 && (
        <p
          style={{
            fontSize: '0.75rem',
            color: '#047857',
            marginTop: '0.25rem',
          }}
        >
          Incluye {formatBs(giftCard.bonus, 2)} de bono de regalo.
        </p>
      )}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '0.875rem',
          color: '#065f46',
          marginTop: '0.5rem',
          paddingTop: '0.5rem',
          borderTop: '1px solid #a7f3d0',
        }}
      >
        <span>A pagar ahora</span>
        <strong>{formatBs(giftCard.remaining, 2)}</strong>
      </div>
    </div>
  );
};

export default AppliedGiftCardSummary;
