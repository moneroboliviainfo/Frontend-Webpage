import React from 'react';
import { formatBs } from '@/shared/lib/formatCurrency';

interface OrderTotalDisplayProps {
  subtotal: number;
  deliveryCost: number;
  total: number;
  /**
   * What a gift card will take off, when one has been entered.
   *
   * Shown *below* the total rather than folded into it: the order's total
   * does not change — the invoice is still issued for the full amount — and
   * what the customer pays now is a separate line.
   */
  giftCardDiscount?: number;
  showDeliveryCostMessage?: boolean;
  deliveryCostMessage?: string;
}

const OrderTotalDisplay: React.FC<OrderTotalDisplayProps> = ({
  subtotal,
  deliveryCost,
  total,
  giftCardDiscount = 0,
  showDeliveryCostMessage = false,
  deliveryCostMessage = '',
}) => {
  return (
    <div style={{ marginTop: '1rem' }}>
      {/* Subtotal */}
      <div
        className="flex justify-between"
        style={{
          fontSize: '0.875rem',
          color: '#6b7280',
          marginBottom: '0.5rem',
        }}
      >
        <span>Subtotal:</span>
        <span>{formatBs(subtotal, 2)}</span>
      </div>

      {/* Delivery Cost */}
      <div
        className="flex justify-between"
        style={{
          fontSize: '0.875rem',
          color: '#6b7280',
          marginBottom: '0.5rem',
        }}
      >
        <span>Costo de envío:</span>
        {showDeliveryCostMessage ? (
          <span style={{ fontSize: '0.75rem', fontStyle: 'italic' }}>
            {deliveryCostMessage}
          </span>
        ) : (
          <span>{formatBs(deliveryCost, 2)}</span>
        )}
      </div>

      {/* Total */}
      <div
        className="flex justify-between font-bold"
        style={{
          fontSize: '1rem',
          color: '#111827',
          paddingTop: '0.5rem',
          borderTop: '1px solid #e5e7eb',
          marginTop: '0.5rem',
        }}
      >
        <span>Total:</span>
        {showDeliveryCostMessage ? (
          <span style={{ fontSize: '0.875rem' }}>Por determinar</span>
        ) : (
          <span>{formatBs(total, 2)}</span>
        )}
      </div>

      {giftCardDiscount > 0 && !showDeliveryCostMessage && (
        <>
          <div
            className="flex justify-between"
            style={{
              fontSize: '0.875rem',
              color: '#065f46',
              marginTop: '0.5rem',
            }}
          >
            <span>Gift card:</span>
            <span>−{formatBs(giftCardDiscount, 2)}</span>
          </div>
          <div
            className="flex justify-between font-bold"
            style={{
              fontSize: '1rem',
              color: '#065f46',
              paddingTop: '0.5rem',
              borderTop: '1px solid #e5e7eb',
              marginTop: '0.5rem',
            }}
          >
            <span>A pagar:</span>
            <span>{formatBs(Math.max(0, total - giftCardDiscount), 2)}</span>
          </div>
        </>
      )}
    </div>
  );
};

export default OrderTotalDisplay;
