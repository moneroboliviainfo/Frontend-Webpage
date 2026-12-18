'use client';

import React, { useEffect, useState } from 'react';
import { getGiftCard, type GiftCard } from '@/services/giftCardService';
import { isApiStatus } from '@/shared/api/client';
import { PAYMENT_VERIFICATION_INTERVAL } from '@/shared/config/env';
import './QRPaymentModal.css';

interface GiftCardQRModalProps {
  isOpen: boolean;
  onClose: () => void;
  qrImageBase64: string;
  giftCardId: number;
  /** The real expiry BNB gave for this QR, not a guessed fixed duration. */
  qrExpiresAt: string;
  onPaid: (giftCard: GiftCard) => void;
}

/**
 * Adapted from `QRPaymentModal`: same shape, different thing being polled.
 *
 * A gift card is not an order, so it does not use `/payments/verify/:id` —
 * that endpoint is order-specific. Here the only way to know it was paid is to
 * re-read the gift card itself until `status` becomes `"active"`.
 *
 * Also unlike an order, a late payment still activates the card (nothing is
 * reserved for it to conflict with), so there is no hard countdown that
 * redirects the customer away — only the QR's own `qrExpiresAt`.
 *
 * Since 2026-12-17 the card itself also has a payment window
 * (`paymentExpiresAt`, doc 18 §2.4). Once it passes, the purchase has failed:
 * `paymentExpired` turns true and the polling starts answering `404`. The
 * customer is then told to buy it again, not to generate another QR (that
 * would be a `409`).
 */
const GiftCardQRModal: React.FC<GiftCardQRModalProps> = ({
  isOpen,
  onClose,
  qrImageBase64,
  giftCardId,
  qrExpiresAt,
  onPaid,
}) => {
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [showDownloadToast, setShowDownloadToast] = useState(false);
  const [qrDead, setQrDead] = useState(false);
  /** The card's payment window passed: the purchase failed (doc 18 §2.4). */
  const [paymentWindowOver, setPaymentWindowOver] = useState(false);

  useEffect(() => {
    setQrDead(false);
    setPaymentWindowOver(false);
  }, [isOpen, giftCardId, qrExpiresAt]);

  useEffect(() => {
    if (!isOpen) return;

    const endTimestamp = Date.parse(qrExpiresAt);
    if (!Number.isFinite(endTimestamp)) return;

    const tick = () => {
      const secs = Math.max(0, Math.ceil((endTimestamp - Date.now()) / 1000));
      setTimeLeft(secs);
      if (secs <= 0) setQrDead(true);
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [isOpen, qrExpiresAt]);

  useEffect(() => {
    if (!isOpen || !giftCardId || qrDead) return;

    let cancelled = false;

    const poll = async () => {
      try {
        const card = await getGiftCard(giftCardId);
        if (cancelled) return;

        if (card.status === 'active') {
          onPaid(card);
          return;
        }
        // Past its payment window it can no longer be paid; discarded, the
        // same. Either way stop polling.
        if (card.paymentExpired) {
          setPaymentWindowOver(true);
          setQrDead(true);
        } else if (card.status === 'cancelled') {
          setQrDead(true);
        }
      } catch (error) {
        // A card that ran out its payment window is a failed purchase and
        // the customer no longer sees it: `404` (doc 18 §2.4).
        if (isApiStatus(error, 404)) {
          if (cancelled) return;
          setPaymentWindowOver(true);
          setQrDead(true);
          return;
        }
        console.error('Error polling gift card status:', error);
      }
    };

    poll();
    const interval = setInterval(poll, PAYMENT_VERIFICATION_INTERVAL);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isOpen, giftCardId, qrDead, onPaid]);

  if (!isOpen) return null;

  const formatTime = (seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${remainingSeconds
      .toString()
      .padStart(2, '0')}`;
  };

  if (qrDead) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center"
        style={{ backgroundColor: 'rgba(0, 0, 0, 0.5)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="bg-white rounded-lg text-center"
          style={{
            width: '90%',
            maxWidth: '500px',
            padding: 'clamp(1rem, 4vw, 2rem)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            style={{ fontSize: '3rem', lineHeight: 1, marginBottom: '1rem' }}
            aria-hidden="true"
          >
            &#9203;
          </div>
          <p
            style={{
              fontSize: '1.25rem',
              fontWeight: 700,
              color: '#111827',
              margin: 0,
              marginBottom: '0.75rem',
            }}
          >
            {paymentWindowOver
              ? 'El tiempo para pagar terminó'
              : 'El QR venció'}
          </p>
          <p
            style={{
              color: '#4b5563',
              fontSize: '0.95rem',
              margin: 0,
              marginBottom: '1.5rem',
            }}
          >
            {paymentWindowOver
              ? 'Esta compra ya no se puede pagar. Vuelve a comprarla. '
              : ''}
            Si ya pagaste, contáctanos con el número de gift card{' '}
            <strong>#{giftCardId}</strong>.
            {paymentWindowOver ? '' : ' Si no, puedes volver a intentar.'}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="bg-black text-white font-semibold rounded-lg hover:bg-gray-800 transition-colors"
            style={{ padding: '0.75rem 1.5rem', cursor: 'pointer' }}
          >
            Cerrar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.5)' }}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="bg-white rounded-lg relative"
        style={{
          width: '90%',
          maxWidth: '500px',
          maxHeight: '90vh',
          overflow: 'auto',
          padding: 'clamp(1rem, 4vw, 2rem)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-center" style={{ marginBottom: '1rem' }}>
          <p
            style={{
              fontSize: '1.5rem',
              fontWeight: '700',
              margin: 0,
              marginBottom: '0.25rem',
              color: '#10b981',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
            }}
          >
            <span>✓</span>
            ¡Tu QR está listo!
          </p>
          <p
            style={{
              fontSize: '1rem',
              color: '#374151',
              fontWeight: '600',
              margin: 0,
            }}
          >
            Gift card
          </p>
        </div>

        <div className="flex justify-center" style={{ marginBottom: '1rem' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`data:image/png;base64,${qrImageBase64}`}
            alt="QR Code"
            style={{
              // Was a flat 300px: inside a modal that is 90% of the viewport
              // with 2rem of padding, that overflowed the box on any phone
              // narrower than ~400px. `min()` keeps it 300 where there is
              // room and shrinks it where there is not.
              width: 'min(300px, 100%)',
              height: 'auto',
              aspectRatio: '1 / 1',
              border: '1px solid #e5e7eb',
              borderRadius: '0.5rem',
            }}
          />
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            marginBottom: '1rem',
          }}
        >
          <button
            aria-label="Descargar código QR"
            className="qr-payment-modal__download-btn"
            onClick={() => {
              try {
                const binary = atob(qrImageBase64);
                const bytes = new Uint8Array(binary.length);
                for (let i = 0; i < binary.length; i++) {
                  bytes[i] = binary.charCodeAt(i);
                }
                const blob = new Blob([bytes.buffer], { type: 'image/png' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `gift-card-qr-${giftCardId}.png`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                setShowDownloadToast(true);
                setTimeout(() => setShowDownloadToast(false), 3000);
              } catch (e) {
                console.error('Download error', e);
              }
            }}
          >
            Descargar QR
          </button>
        </div>

        {/* Fixed label instead of the backend's glosa.
            The glosa reads "GIFT CARD 6 MONERO", and that 6 is the card's
            internal id — which customers read as a count of cards sold. It
            is still inside the QR payload, so the bank shows it where it
            actually matters; on screen it only caused confusion. */}
        <div
          className="text-center"
          style={{
            marginBottom: '1rem',
            padding: '0.75rem',
            backgroundColor: '#f3f4f6',
            borderRadius: '0.5rem',
          }}
        >
          <p
            style={{
              color: '#374151',
              fontSize: '0.875rem',
              fontFamily: 'monospace',
              letterSpacing: '0.05em',
            }}
          >
            GIFT CARD
          </p>
        </div>

        <div className="text-center" style={{ marginBottom: '1rem' }}>
          <p style={{ color: '#6b7280', fontSize: '0.875rem' }}>
            Tiempo restante
          </p>
          <p
            className="font-bold"
            style={{
              fontSize: '1.5rem',
              color: timeLeft < 60 ? '#ef4444' : '#000',
            }}
          >
            {formatTime(timeLeft)}
          </p>
        </div>

        <div style={{ marginBottom: '1rem' }}>
          <div className="qr-payment-modal__block">
            <div className="qr-payment-modal__info">
              <div className="qr-payment-modal__icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"
                    stroke="#0ea5a4"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M12 8v5l3 3"
                    stroke="#0ea5a4"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <div className="qr-payment-modal__text">
                Escanea el código QR desde tu Banco de confianza para completar
                el pago
              </div>
            </div>

            <div className="qr-payment-modal__progress">
              <div className="qr-payment-modal__track">
                <div className="qr-payment-modal__bar" />
              </div>
              <div className="qr-payment-modal__caption">
                Esperando confirmación de pago...
              </div>
            </div>
          </div>
        </div>

        {/* Without this the customer who changes their mind is stuck: closing
            the tab would leave an unpaid gift card behind forever. */}
        <button
          type="button"
          onClick={onClose}
          style={{
            display: 'block',
            width: '100%',
            background: 'none',
            border: 'none',
            color: '#6b7280',
            cursor: 'pointer',
            fontSize: '0.875rem',
            textDecoration: 'underline',
          }}
        >
          Cancelar
        </button>
      </div>
      {showDownloadToast && (
        <div className="qr-payment-modal__toast">
          <span className="text-sm">Imagen descargada</span>
        </div>
      )}
    </div>
  );
};

export default GiftCardQRModal;
