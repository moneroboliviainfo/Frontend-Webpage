'use client';

import React, { useState } from 'react';
import {
  extractCardFirst4,
  generateDeviceFingerprintId,
  parseCardExpiry,
  submitCardPaymentToCybersource,
} from '@/utils/cybersourcePayment';
import {
  getGiftCardCheckoutParams,
  type GiftCard,
} from '@/services/giftCardService';
import { type CybersourceBilling } from '@/services/cybersourceService';
import './CardPaymentModal.css';

const VisaLogo: React.FC = () => (
  <img
    src="/logos/visa.png"
    alt="Visa"
    style={{ height: '38px', width: 'auto' }}
  />
);

const MastercardLogo: React.FC = () => (
  <img
    src="/logos/master_card.png"
    alt="Mastercard"
    style={{ height: '24px', width: 'auto' }}
  />
);

interface GiftCardCardPaymentModalProps {
  isOpen: boolean;
  giftCard: GiftCard;
  billing: CybersourceBilling;
  onBeforeRedirect?: () => void;
  /**
   * Required, not optional: without it the customer who changes their mind is
   * trapped — unlike an unpaid order, an unpaid gift card has no countdown
   * that eventually releases the screen.
   */
  onCancel: () => void;
}

interface CardFormErrors {
  cardNumber?: string;
  expiry?: string;
  cvv?: string;
  cardHolderName?: string;
}

/**
 * Card payment for a gift card purchase.
 *
 * Kept separate from `CardPaymentModal` (the order one) rather than
 * generalised: the two hit different endpoints with different error wording,
 * and a gift card has no stock reservation to race against, so there is no
 * countdown here — nothing expires it the way an unpaid order expires.
 */
const GiftCardCardPaymentModal: React.FC<GiftCardCardPaymentModalProps> = ({
  isOpen,
  giftCard,
  billing,
  onBeforeRedirect,
  onCancel,
}) => {
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [cardHolderName, setCardHolderName] = useState('');
  const [errors, setErrors] = useState<CardFormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  if (!isOpen) return null;

  const handleCardNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 19);
    const grouped = digits.replace(/(.{4})/g, '$1 ').trim();
    setCardNumber(grouped);
  };

  const handleExpiryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value.replace(/[^0-9]/g, '').slice(0, 4);
    if (value.length > 2) {
      value = `${value.slice(0, 2)}/${value.slice(2)}`;
    }
    setExpiry(value);
  };

  const handleCvvChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCvv(e.target.value.replace(/[^0-9]/g, '').slice(0, 3));
  };

  const validate = (): boolean => {
    const newErrors: CardFormErrors = {};
    const digits = cardNumber.replace(/\s/g, '');

    if (digits.length < 12) {
      newErrors.cardNumber = 'Ingresa un número de tarjeta válido';
    }
    if (!parseCardExpiry(expiry)) {
      newErrors.expiry = 'Formato inválido (MM/AA)';
    }
    if (cvv.length < 3) {
      newErrors.cvv = 'CVV inválido';
    }
    if (!cardHolderName.trim()) {
      newErrors.cardHolderName = 'El titular de la tarjeta es obligatorio';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handlePay = async () => {
    if (!validate()) return;

    setSubmitError('');
    setIsSubmitting(true);

    try {
      const parsedExpiry = parseCardExpiry(expiry);
      if (!parsedExpiry) throw new Error('Fecha de vencimiento inválida');

      const cardFirst4 = extractCardFirst4(cardNumber);
      const deviceFingerprintId = generateDeviceFingerprintId();

      const checkoutData = await getGiftCardCheckoutParams({
        giftCardId: giftCard.id,
        cardFirst4,
        deviceFingerprintId,
        billing,
      });

      onBeforeRedirect?.();

      submitCardPaymentToCybersource(
        checkoutData,
        deviceFingerprintId,
        cardNumber,
        parsedExpiry.month,
        parsedExpiry.year,
        cvv,
      );
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'No se pudo procesar el pago. Inténtalo nuevamente.',
      );
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.5)' }}
    >
      <div className="card-payment-modal">
        <h2 className="card-payment-modal__title">Introducir tarjeta</h2>
        <p
          style={{
            textAlign: 'center',
            color: '#6b7280',
            fontSize: '0.875rem',
            marginTop: '-0.5rem',
            marginBottom: '1rem',
          }}
        >
          Gift card de Bs. {giftCard.amount}
        </p>

        <div className="card-payment-modal__field">
          <label className="card-payment-modal__label">
            Número de la tarjeta
          </label>
          <div className="card-payment-modal__input-wrapper">
            <svg
              className="card-payment-modal__input-icon"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <rect x="2" y="5" width="20" height="14" rx="2" />
              <path d="M2 10h20" />
            </svg>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="cc-number"
              value={cardNumber}
              onChange={handleCardNumberChange}
              placeholder="0000 0000 0000 0000"
              className={`card-payment-modal__input ${
                errors.cardNumber ? 'card-payment-modal__input--error' : ''
              }`}
              maxLength={23}
            />
            <div
              className="card-payment-modal__brands"
              style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}
            >
              <VisaLogo />
              <MastercardLogo />
            </div>
          </div>
          <div className="card-payment-modal__counter">
            {cardNumber.replace(/\s/g, '').length}/19
          </div>
          {errors.cardNumber && (
            <p className="card-payment-modal__error-text">
              {errors.cardNumber}
            </p>
          )}
        </div>

        <div className="card-payment-modal__row">
          <div className="card-payment-modal__field">
            <label className="card-payment-modal__label">Válida hasta</label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="cc-exp"
              value={expiry}
              onChange={handleExpiryChange}
              placeholder="MM/AA"
              maxLength={5}
              className={`card-payment-modal__input ${
                errors.expiry ? 'card-payment-modal__input--error' : ''
              }`}
            />
            {errors.expiry && (
              <p className="card-payment-modal__error-text">{errors.expiry}</p>
            )}
          </div>

          <div className="card-payment-modal__field card-payment-modal__field--cvv">
            <label className="card-payment-modal__label">CVV</label>
            <div className="card-payment-modal__input-wrapper">
              <input
                type="text"
                inputMode="numeric"
                autoComplete="cc-csc"
                value={cvv}
                onChange={handleCvvChange}
                placeholder="123"
                className={`card-payment-modal__input ${
                  errors.cvv ? 'card-payment-modal__input--error' : ''
                }`}
              />
            </div>
            <div className="card-payment-modal__counter">{cvv.length}/3</div>
            {errors.cvv && (
              <p className="card-payment-modal__error-text">{errors.cvv}</p>
            )}
          </div>
        </div>

        <div className="card-payment-modal__field">
          <label className="card-payment-modal__label">
            Titular de tarjeta
          </label>
          <input
            type="text"
            autoComplete="cc-name"
            value={cardHolderName}
            onChange={(e) => setCardHolderName(e.target.value)}
            placeholder="Nombre como aparece en la tarjeta"
            className={`card-payment-modal__input ${
              errors.cardHolderName ? 'card-payment-modal__input--error' : ''
            }`}
          />
          {errors.cardHolderName && (
            <p className="card-payment-modal__error-text">
              {errors.cardHolderName}
            </p>
          )}
        </div>

        {submitError && (
          <div className="card-payment-modal__submit-error">{submitError}</div>
        )}

        <button
          type="button"
          onClick={handlePay}
          disabled={isSubmitting}
          className="card-payment-modal__pay-btn"
        >
          {isSubmitting ? 'Procesando...' : 'Pagar'}
        </button>

        <button
          type="button"
          onClick={onCancel}
          disabled={isSubmitting}
          style={{
            display: 'block',
            width: '100%',
            background: 'none',
            border: 'none',
            color: '#6b7280',
            cursor: isSubmitting ? 'default' : 'pointer',
            fontSize: '0.875rem',
            marginTop: '0.75rem',
            textDecoration: 'underline',
          }}
        >
          Cancelar
        </button>

        <div className="card-payment-modal__security">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
            <path d="m9 12 2 2 4-4" />
          </svg>
          <span>Pago 100% seguro y protegido por Linkser</span>
        </div>
      </div>
    </div>
  );
};

export default GiftCardCardPaymentModal;
