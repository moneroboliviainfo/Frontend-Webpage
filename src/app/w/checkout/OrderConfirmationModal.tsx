'use client';
import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import OrderReviewSection from './OrderReviewSection';
import { useAppSelector } from '@/store/hooks';
import { QR_PAYMENT_DURATION_MINUTES } from '@/constants/qrPayment';
import { GenderStorage } from '@/shared/storage/genderStorage';
import TermsAndConditions from '@/components/TermsAndConditions';
import PrivacyPolicy from '@/components/PrivacyPolicy';
import QRPaymentModal from '@/components/QRPaymentModal';
import CardPaymentModal from '@/components/CardPaymentModal';
import {
  selectSelectedShipment,
  selectAddressId,
  selectCartToken,
  selectCheckoutCartItems,
  selectRepriceData,
  selectFedexShippingToken,
  selectSelectedFedexService,
} from '@/store/checkoutSlice';
import { getCart } from '@/shared/storage/cartStorage';
import { describeOutOfStockItems } from '@/utils/insufficientStock';
import GiftCardCodeField from './GiftCardCodeField';
import GiftCardRejectedNotice from './GiftCardRejectedNotice';
import AppliedGiftCardSummary from './AppliedGiftCardSummary';
import {
  confirmOrder,
  resumeOrderPayment,
  type ConfirmOrderResult,
  type AppliedGiftCard,
} from '@/utils/confirmOrder';
import { saveGuestOrderAccess } from '@/shared/storage/guestOrderAccess';
import { type CybersourceBilling } from '@/services/cybersourceService';
import { selectClient } from '@/store/clientSlice';
import { isGuestEmail } from '@/shared/auth/guestSession';
import { selectBranchStatus, selectSelectedBranch } from '@/store/branchSlice';

interface OrderConfirmationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBackToDelivery: () => void;
  selectedCountry: string;
  selectedDeliveryMethod: string;
  paymentMethod?: 'qr' | 'card';
  /**
   * Called when the session is rejected mid-payment. The parent owns the
   * recovery (new guest session, address discarded, back to step 1) because
   * this sheet cannot move the checkout between steps.
   */
  onSessionExpired?: () => void | Promise<void>;
  /**
   * Collected in the payment-method step, which the checkout page owns. It has
   * to be asked for there: once the order moves to card the backend refuses to
   * apply a gift card.
   */
  giftCardCode?: string;
  onGiftCardCodeChange?: (value: string) => void;
  formData: {
    name: string;
    email: string;
    phone: string;
    countryCode: string;
    country: string;
    departamento: string;
    cityProvince: string;
    detailedAddress: string;
    city: string;
    streetNumber: string;
    postalCode: string;
    // Optional billing fields
    billingCI?: string;
    billingComplemento?: string;
    billingName?: string;
  };
}

const OrderConfirmationModal: React.FC<OrderConfirmationModalProps> = ({
  isOpen,
  onBackToDelivery,
  selectedCountry,
  selectedDeliveryMethod,
  formData,
  paymentMethod = 'qr',
  onSessionExpired,
  giftCardCode = '',
  onGiftCardCodeChange,
}) => {
  const router = useRouter();
  const selectedShipment = useAppSelector(selectSelectedShipment);
  const selectedFedexService = useAppSelector(selectSelectedFedexService);
  const fedexShippingToken = useAppSelector(selectFedexShippingToken);
  const addressId = useAppSelector(selectAddressId);
  const cartToken = useAppSelector(selectCartToken);
  const cartItems = useAppSelector(selectCheckoutCartItems);
  const repriceData = useAppSelector(selectRepriceData);
  const client = useAppSelector(selectClient);
  const branchStatus = useAppSelector(selectBranchStatus);
  const selectedBranch = useAppSelector(selectSelectedBranch);
  const isGuestUser = isGuestEmail(client?.email);

  const [hasAcceptedTerms, setHasAcceptedTerms] = useState(false);
  const [showQRPayment, setShowQRPayment] = useState(false);
  const [qrImageBase64, setQrImageBase64] = useState<string>('');
  const [qrGloss, setQrGloss] = useState<string>('');
  const [isCreatingOrder, setIsCreatingOrder] = useState(false);
  const [orderError, setOrderError] = useState<string>('');
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [createdOrderId, setCreatedOrderId] = useState<number | null>(null);
  /**
   * An order that exists but whose gift card was refused. Kept so a retry
   * acts on *this* order rather than creating a second one holding the same
   * garments.
   */
  const [giftCardRejection, setGiftCardRejection] = useState<{
    orderId: number;
    message: string;
  } | null>(null);
  const [appliedGiftCard, setAppliedGiftCard] =
    useState<AppliedGiftCard | null>(null);
  /**
   * Set when a gift card was applied and the payment screen is being held
   * back so the breakdown can be read first — otherwise the modal opened in
   * the same instant and covered it.
   */
  const [pendingPaymentKind, setPendingPaymentKind] = useState<
    'qr' | 'card' | null
  >(null);

  /** Opens the payment screen that was held back. */
  const openHeldPayment = () => {
    const kind = pendingPaymentKind;
    setPendingPaymentKind(null);
    if (kind === 'card') setShowCardPayment(true);
    else if (kind === 'qr') setShowQRPayment(true);
  };

  // Card payment modal state
  const [showCardPayment, setShowCardPayment] = useState(false);
  const [cybersourceOrderId, setCybersourceOrderId] = useState<number | null>(
    null,
  );
  const [cardBilling, setCardBilling] = useState<CybersourceBilling | null>(
    null,
  );

  /**
   * Renders whatever the order flow came back with. Shared by the first
   * attempt and by a retry after a refused gift card, so the two cannot drift.
   */
  const handleConfirmResult = async (result: ConfirmOrderResult) => {
    switch (result.status) {
      case 'card':
        setGiftCardRejection(null);
        setAppliedGiftCard(result.giftCard ?? null);
        setCreatedOrderId(result.orderId);
        setCybersourceOrderId(result.orderId);
        setCardBilling(result.billing);
        // With a gift card the breakdown gets a moment on screen first.
        if (result.giftCard) setPendingPaymentKind('card');
        else setShowCardPayment(true);
        break;

      case 'qr':
        setGiftCardRejection(null);
        setAppliedGiftCard(result.giftCard ?? null);
        setCreatedOrderId(result.orderId);
        setQrImageBase64(result.qr);
        setQrGloss(result.gloss);
        if (result.giftCard) setPendingPaymentKind('qr');
        else setShowQRPayment(true);
        break;

      case 'paid':
        // The gift card covered everything: nothing left to collect, so the
        // payment screens are skipped altogether.
        setGiftCardRejection(null);
        setAppliedGiftCard(result.giftCard);
        if (isGuestUser) {
          try {
            saveGuestOrderAccess(result.orderId);
          } catch {
            // A blocked localStorage must not stop a paid order.
          }
        }
        router.push(`/w/checkout/order-confirmed?orderId=${result.orderId}`);
        break;

      case 'gift-card-rejected':
        // The order is fine and already holding stock; only the code failed.
        setGiftCardRejection({
          orderId: result.orderId,
          message: result.message,
        });
        setCreatedOrderId(result.orderId);
        break;

      case 'out-of-stock': {
        // This sheet has no out-of-stock modal, so name the garments in the
        // message instead of showing the raw backend text.
        const names = describeOutOfStockItems(
          result.variantIds,
          getCart().items,
        );
        setOrderError(
          names
            ? `Se quedaron sin stock: ${names}. Quítalas del carrito para continuar.`
            : 'Una de las prendas se quedó sin stock. Revisa tu carrito e intenta de nuevo.',
        );
        break;
      }

      case 'session-expired':
        setOrderError(
          'Tu sesión expiró. Vuelve a ingresar tu dirección para continuar.',
        );
        await onSessionExpired?.();
        break;

      case 'blocked':
      case 'error':
        setOrderError(result.message);
        break;

      default: {
        // Same exhaustiveness guard as the desktop flow.
        const unhandled: never = result;
        throw new Error(`Unhandled confirm order result: ${unhandled}`);
      }
    }
  };

  /**
   * Retries the payment step on the order that already exists — with a
   * corrected code, or with none at all when `keepGiftCard` is false.
   */
  const handleRetryGiftCard = async (keepGiftCard: boolean) => {
    const rejection = giftCardRejection;
    if (!rejection) return;

    setIsCreatingOrder(true);
    setOrderError('');
    try {
      const result = await resumeOrderPayment({
        orderId: rejection.orderId,
        paymentMethod: paymentMethod === 'card' ? 'card' : 'qr',
        giftCardCode: keepGiftCard ? giftCardCode : undefined,
        formData,
        selectedCountry,
        isLoggedIn: !!client && !isGuestUser,
      });
      await handleConfirmResult(result);
    } finally {
      setIsCreatingOrder(false);
    }
  };

  const handlePayOrder = async () => {
    if (!hasAcceptedTerms) return;

    // The order already exists and is only waiting for the payment screen:
    // pressing pay again must open it, never create a second order.
    if (pendingPaymentKind) {
      openHeldPayment();
      return;
    }

    // A refused code left an order behind: act on that one, never create a
    // second reservation for the same garments.
    if (giftCardRejection) {
      await handleRetryGiftCard(giftCardCode.trim().length > 0);
      return;
    }

    setIsCreatingOrder(true);
    setOrderError('');

    try {
      const result = await confirmOrder({
        branchStatus,
        branchId: selectedBranch?.id ?? null,
        addressId,
        cartToken,
        fedexShippingToken,
        formData,
        paymentMethod: paymentMethod === 'card' ? 'card' : 'qr',
        selectedShipment,
        selectedFedexService,
        selectedCountry,
        isLoggedIn: !!client && !isGuestUser,
        giftCardCode,
      });
      await handleConfirmResult(result);
    } finally {
      setIsCreatingOrder(false);
    }
  };

  /**
   * After the customer cancelled from the QR screen: the order is gone and
   * the cart with it, so the store is the only place left to go.
   */
  const handleOrderCancelled = () => {
    setShowQRPayment(false);
    setCreatedOrderId(null);
    setAppliedGiftCard(null);
    router.push(`/${GenderStorage.getGender()}`);
  };

  const handleCardPaymentBeforeRedirect = () => {
    // Save guest order access before the browser navigates away to Cybersource
    if (createdOrderId && isGuestUser) {
      try {
        saveGuestOrderAccess(createdOrderId);
      } catch (e) {
        // ignore localStorage errors
      }
    }
  };

  const handlePaymentConfirmed = () => {
    const orderId = createdOrderId;
    setShowQRPayment(false);
    setCreatedOrderId(null);
    // Redirect to order confirmation page with order ID
    if (orderId) {
      try {
        if (isGuestEmail(client?.email)) {
          saveGuestOrderAccess(orderId);
        }
      } catch (e) {
        // ignore localStorage errors
      }
      router.push(`/w/checkout/order-confirmed?orderId=${orderId}`);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-white z-50 flex flex-col"
      style={{
        paddingTop: 'var(--nav-height, 60px)',
      }}
    >
      {/* Modal Top Bar */}
      <div
        className="fixed top-0 left-0 right-0 bg-white flex items-center border-b z-50"
        style={{
          height: 'var(--nav-height, 60px)',
          borderBottom: '1px solid #e5e7eb',
          padding: '0 1rem',
        }}
      >
        {/* Back Arrow */}
        <button
          onClick={() => {
            if (
              typeof window !== 'undefined' &&
              window.history &&
              window.history.length > 0
            ) {
              window.history.back();
            } else {
              onBackToDelivery();
            }
          }}
          className="flex items-center justify-center hover:bg-gray-100 rounded-full"
          style={{
            width: '40px',
            height: '40px',
          }}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>

        {/* Title */}
        <h2
          className="font-semibold flex-1"
          style={{ fontSize: '1.1rem', marginLeft: '1rem' }}
        >
          Por favor revisa tu orden
        </h2>

        {/* Close Button - Redirect to Last Gender Page */}
        <button
          onClick={() => {
            const lastGender = GenderStorage.getGender();
            router.push(`/${lastGender}`);
          }}
          className="flex items-center justify-center hover:bg-gray-100 rounded-full"
          style={{
            width: '40px',
            height: '40px',
          }}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            style={{ color: '#374151' }}
          >
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Modal Content */}
      <div
        className="flex-1 overflow-y-auto"
        style={{ padding: '1.5rem', paddingBottom: '12rem' }}
      >
        {/* Items Count */}
        <div
          style={{
            fontSize: '0.875rem',
            color: '#6b7280',
            marginBottom: '1rem',
          }}
        >
          {cartItems.length} prendas
        </div>

        {/* Cart Items - Horizontal Scrollable */}
        <div
          className="flex gap-4 overflow-x-auto pb-4"
          style={{
            marginBottom: '2rem',
            scrollSnapType: 'x mandatory',
          }}
        >
          {cartItems.map((item) => (
            <div
              key={item.variantId}
              className="flex-shrink-0 rounded-lg overflow-hidden"
              style={{
                width: '120px',
                height: '120px',
                scrollSnapAlign: 'start',
                position: 'relative',
                backgroundColor: '#f3f4f6',
              }}
            >
              {item.imageUrl ? (
                <Image
                  src={item.imageUrl}
                  alt={item.productName}
                  fill
                  sizes="120px"
                  style={{ objectFit: 'cover' }}
                />
              ) : (
                <div
                  className="w-full h-full flex items-center justify-center"
                  style={{
                    fontSize: '0.75rem',
                    color: '#6b7280',
                    textAlign: 'center',
                    padding: '0.5rem',
                  }}
                >
                  {item.productName}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Order Review Section - Delivery Method and Address */}
        <OrderReviewSection
          selectedDeliveryMethod={selectedDeliveryMethod}
          selectedCountry={selectedCountry}
          formData={formData}
          showConfirmButton={false}
          showBackButton={false}
          showSectionTitles={false}
          giftCardField={
            // Same place as the desktop review: beside the totals. Left out
            // of a FedEx order, which can only be paid by card and therefore
            // can never carry a gift card.
            onGiftCardCodeChange && !selectedFedexService
              ? ({ itemsTotal, orderTotal }) => (
                  <GiftCardCodeField
                    value={giftCardCode}
                    onChange={onGiftCardCodeChange}
                    itemsTotal={itemsTotal}
                    orderTotal={orderTotal}
                  />
                )
              : undefined
          }
        />

        {/* Payment Method */}
        <div
          className="border-b"
          style={{
            paddingBottom: '1.5rem',
            marginBottom: '2rem',
            borderBottom: '1px solid #e5e7eb',
          }}
        >
          <div className="flex items-center" style={{ gap: '0.75rem' }}>
            <div
              className="flex items-center justify-center bg-blue-100 rounded"
              style={{
                width: '40px',
                height: '30px',
              }}
            >
              {paymentMethod === 'card' ? (
                /* Card Icon */
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  style={{ color: '#3b82f6' }}
                >
                  <rect x="2" y="5" width="20" height="14" rx="2" />
                  <path d="M2 10h20" />
                </svg>
              ) : (
                /* QR Code Icon */
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  style={{ color: '#3b82f6' }}
                >
                  <rect x="3" y="3" width="5" height="5" />
                  <rect x="3" y="16" width="5" height="5" />
                  <rect x="16" y="3" width="5" height="5" />
                  <path d="M21 16h-3a2 2 0 0 0-2 2v3" />
                  <path d="M21 21v.01" />
                  <path d="M12 7v3a2 2 0 0 1-2 2H7" />
                  <path d="M3 12h.01" />
                  <path d="M12 3h.01" />
                  <path d="M12 16v.01" />
                  <path d="M16 12h1" />
                  <path d="M21 12v.01" />
                  <path d="M12 21v-1" />
                </svg>
              )}
            </div>
            <div>
              <div
                className="font-medium"
                style={{
                  fontSize: '1rem',
                  color: '#111827',
                }}
              >
                {paymentMethod === 'card' ? 'Pago por Tarjeta' : 'Pago por QR'}
              </div>
              <div
                style={{
                  fontSize: '0.875rem',
                  color: '#6b7280',
                }}
              >
                {paymentMethod === 'card' ? (
                  <>
                    Ingresa los datos de tu tarjeta para completar el pago. Si
                    no se completa el pago en {QR_PAYMENT_DURATION_MINUTES}{' '}
                    minutos, la orden será cancelada automáticamente.
                  </>
                ) : (
                  <>
                    Se generará un código QR válido por{' '}
                    {QR_PAYMENT_DURATION_MINUTES} minutos. Si no se completa el
                    pago en este tiempo, la orden será cancelada
                    automáticamente.
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Fixed Bottom Section with Terms and Cost Summary */}
      {/* Fixed Bottom Section with Terms and Cost Summary */}
      <div
        className="fixed bottom-0 left-0 right-0 bg-white"
        style={{
          borderTop: '1px solid #e5e7eb',
          zIndex: 40,
        }}
      >
        {/* Terms and Conditions */}
        <div
          style={{
            padding: '1rem 1rem 0.5rem 1rem',
            borderBottom: '1px solid #e5e7eb',
          }}
        >
          <div
            className="flex items-start"
            style={{
              gap: '0.75rem',
            }}
          >
            <button
              onClick={() => setHasAcceptedTerms(!hasAcceptedTerms)}
              className="flex items-center justify-center border rounded"
              style={{
                width: '20px',
                height: '20px',
                border: hasAcceptedTerms
                  ? '2px solid #3b82f6'
                  : '2px solid #d1d5db',
                backgroundColor: hasAcceptedTerms ? '#3b82f6' : 'white',
                marginTop: '2px',
                flexShrink: 0,
              }}
            >
              {hasAcceptedTerms && (
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="white"
                  strokeWidth="3"
                >
                  <path d="M20 6L9 17l-5-5" />
                </svg>
              )}
            </button>
            <div
              style={{
                fontSize: '0.875rem',
                color: '#374151',
                lineHeight: '1.4',
              }}
            >
              He leído y acepto las{' '}
              <button
                onClick={() => setShowTermsModal(true)}
                style={{
                  color: '#3b82f6',
                  textDecoration: 'underline',
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  font: 'inherit',
                }}
              >
                Condiciones de Compra
              </button>{' '}
              y entiendo la información sobre el uso de mis datos personales
              explicada en la{' '}
              <button
                onClick={() => setShowPrivacyModal(true)}
                style={{
                  color: '#3b82f6',
                  textDecoration: 'underline',
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  font: 'inherit',
                }}
              >
                Política de Privacidad
              </button>
            </div>
          </div>
        </div>

        {/* Cost Summary */}
        <div style={{ padding: '1rem', borderBottom: '1px solid #e5e7eb' }}>
          <div className="flex justify-between items-center">
            <span
              className="font-semibold"
              style={{
                fontSize: '1.125rem',
                color: '#111827',
              }}
            >
              Total
            </span>
            <div className="flex items-center" style={{ gap: '0.5rem' }}>
              <span
                className="font-semibold"
                style={{
                  fontSize: '1.125rem',
                  color: '#111827',
                }}
              >
                Bs.{' '}
                {(() => {
                  const delivery = selectedFedexService
                    ? selectedFedexService.amountBOB
                    : selectedShipment
                      ? parseFloat(selectedShipment.price)
                      : 0;
                  return repriceData
                    ? (parseFloat(repriceData.total || '0') + delivery).toFixed(
                        2,
                      )
                    : '0.00';
                })()}
              </span>
              <button
                className="flex items-center justify-center hover:bg-gray-100 rounded-full"
                style={{
                  width: '32px',
                  height: '32px',
                }}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  style={{ color: '#374151' }}
                >
                  <path d="M18 15l-6-6-6 6" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        {/* Error Message */}
        {orderError && (
          <div
            style={{
              padding: '1rem',
              backgroundColor: '#fef2f2',
              borderLeft: '4px solid #ef4444',
              marginBottom: '1rem',
            }}
          >
            <p style={{ color: '#991b1b', fontSize: '0.875rem' }}>
              {orderError}
            </p>
          </div>
        )}

        <div style={{ padding: '0 1rem' }}>
          <AppliedGiftCardSummary
            giftCard={appliedGiftCard}
            onContinue={pendingPaymentKind ? openHeldPayment : undefined}
          />
        </div>

        {giftCardRejection && (
          <div style={{ padding: '0 1rem' }}>
            <GiftCardRejectedNotice
              message={giftCardRejection.message}
              isBusy={isCreatingOrder}
              onRetry={() => handleRetryGiftCard(true)}
              onContinueWithout={() => handleRetryGiftCard(false)}
            />
          </div>
        )}

        {/* Pay Button */}
        <div style={{ padding: '1rem' }}>
          <button
            onClick={handlePayOrder}
            disabled={!hasAcceptedTerms || isCreatingOrder}
            className="w-full font-bold flex items-center justify-center"
            style={{
              backgroundColor:
                hasAcceptedTerms && !isCreatingOrder ? '#000' : '#d1d5db',
              color: hasAcceptedTerms && !isCreatingOrder ? 'white' : '#9ca3af',
              padding: '1rem',
              borderRadius: '0.375rem',
              fontSize: '1rem',
              cursor:
                hasAcceptedTerms && !isCreatingOrder
                  ? 'pointer'
                  : 'not-allowed',
              border: 'none',
              transition: 'all 0.2s ease',
            }}
          >
            {isCreatingOrder ? (
              <>
                <svg
                  className="animate-spin"
                  style={{
                    width: '20px',
                    height: '20px',
                    marginRight: '0.5rem',
                  }}
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  ></circle>
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  ></path>
                </svg>
                Creando orden...
              </>
            ) : paymentMethod === 'card' ? (
              'Ingresar datos de tarjeta y pagar'
            ) : (
              'Generar QR y pagar orden'
            )}
          </button>
        </div>
      </div>

      {/* Privacy Policy Modal */}
      {showPrivacyModal && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center"
          style={{ zIndex: 70, padding: '1rem' }}
        >
          <div
            className="bg-white rounded-lg flex flex-col"
            style={{
              maxWidth: '800px',
              width: '100%',
              maxHeight: '90vh',
              overflow: 'hidden',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '1.5rem',
                borderBottom: '1px solid #e5e7eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <h2
                style={{
                  fontSize: '1.25rem',
                  fontWeight: 'bold',
                  color: '#111827',
                }}
              >
                Política de Privacidad
              </h2>
              <button
                onClick={() => setShowPrivacyModal(false)}
                className="flex items-center justify-center hover:bg-gray-100 rounded-full"
                style={{
                  width: '32px',
                  height: '32px',
                }}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Modal Content - Scrollable */}
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '1.5rem',
              }}
            >
              <PrivacyPolicy showTitle={false} compact={true} />
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: '1.5rem',
                borderTop: '1px solid #e5e7eb',
                display: 'flex',
                justifyContent: 'flex-end',
              }}
            >
              <button
                onClick={() => setShowPrivacyModal(false)}
                className="font-semibold hover:bg-gray-100"
                style={{
                  backgroundColor: '#000',
                  color: 'white',
                  padding: '0.75rem 2rem',
                  borderRadius: '0.375rem',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '1rem',
                }}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Terms and Conditions Modal */}
      {showTermsModal && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center"
          style={{ zIndex: 70, padding: '1rem' }}
        >
          <div
            className="bg-white rounded-lg flex flex-col"
            style={{
              maxWidth: '800px',
              width: '100%',
              maxHeight: '90vh',
              overflow: 'hidden',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '1.5rem',
                borderBottom: '1px solid #e5e7eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <h2
                style={{
                  fontSize: '1.25rem',
                  fontWeight: 'bold',
                  color: '#111827',
                }}
              >
                Términos y Condiciones de Compra
              </h2>
              <button
                onClick={() => setShowTermsModal(false)}
                className="flex items-center justify-center hover:bg-gray-100 rounded-full"
                style={{
                  width: '32px',
                  height: '32px',
                }}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Modal Content - Scrollable */}
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '1.5rem',
              }}
            >
              <TermsAndConditions showTitle={false} compact={true} />
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: '1.5rem',
                borderTop: '1px solid #e5e7eb',
                display: 'flex',
                justifyContent: 'flex-end',
              }}
            >
              <button
                onClick={() => setShowTermsModal(false)}
                className="font-semibold hover:bg-gray-100"
                style={{
                  backgroundColor: '#000',
                  color: 'white',
                  padding: '0.75rem 2rem',
                  borderRadius: '0.375rem',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '1rem',
                }}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QR Payment Popup */}
      {showQRPayment && createdOrderId && (
        <QRPaymentModal
          isOpen={showQRPayment}
          onClose={() => setShowQRPayment(false)}
          qrImageBase64={qrImageBase64}
          orderId={createdOrderId}
          onPaymentConfirmed={handlePaymentConfirmed}
          onOrderCancelled={handleOrderCancelled}
          gloss={qrGloss}
        />
      )}

      {/* Card Payment Popup */}
      {showCardPayment && cybersourceOrderId && cardBilling && (
        <CardPaymentModal
          isOpen={showCardPayment}
          orderId={cybersourceOrderId}
          billing={cardBilling}
          onBeforeRedirect={handleCardPaymentBeforeRedirect}
        />
      )}
    </div>
  );
};

export default OrderConfirmationModal;
