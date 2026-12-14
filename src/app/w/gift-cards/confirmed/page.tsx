'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import NavBar from '@/components/nav/NavBar';
import { GenderStorage } from '@/shared/storage/genderStorage';
import GiftCardShareActions from '@/components/GiftCardShareActions';
import { getGiftCard, type GiftCard } from '@/services/giftCardService';

type PaymentIssue = 'rejected' | 'review';

/**
 * Where Cybersource sends the customer back after paying for a gift card
 * (`{FRONTEND_URL}/w/gift-cards/confirmed?giftCardId=&paymentStatus=`), and
 * also where the purchase page redirects after a QR pays (no `paymentStatus`
 * there — same convention as `/w/checkout/order-confirmed`).
 *
 * `rejected`/`review` are shown without reading the gift card, mirroring
 * `PaymentIssueNotice`: with `review` the money may be stuck pending manual
 * resolution, and the one thing worth saying is exactly that — not whatever
 * the gift card's current status happens to be.
 */
function GiftCardConfirmedContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const giftCardId = searchParams.get('giftCardId');
  const paymentStatus = searchParams.get('paymentStatus') as
    PaymentIssue | 'confirmed' | null;

  const [giftCard, setGiftCard] = useState<GiftCard | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const issue: PaymentIssue | null =
    paymentStatus === 'rejected' || paymentStatus === 'review'
      ? paymentStatus
      : null;

  useEffect(() => {
    if (issue || !giftCardId) {
      setIsLoading(false);
      return;
    }

    let mounted = true;
    getGiftCard(Number(giftCardId))
      .then((data) => {
        if (mounted) setGiftCard(data);
      })
      .catch((err) => {
        console.error('Error loading gift card:', err);
        if (mounted) {
          setError(
            'No pudimos cargar tu gift card. Contáctanos si ya pagaste.',
          );
        }
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [issue, giftCardId]);

  const goToStore = () => router.push(`/${GenderStorage.getGender()}`);

  if (issue) {
    const rejected = issue === 'rejected';
    return (
      <Shell>
        <div
          style={{ fontSize: '3rem', marginBottom: '1rem' }}
          aria-hidden="true"
        >
          {rejected ? '❌' : '⚠️'}
        </div>
        <h1
          className="font-bold text-gray-900"
          style={{ fontSize: '1.5rem', marginBottom: '1rem' }}
        >
          {rejected
            ? 'No se pudo procesar tu pago'
            : 'Recibimos tu pago, pero falta confirmar tu gift card'}
        </h1>
        <p className="text-gray-600" style={{ marginBottom: '1.5rem' }}>
          {rejected
            ? 'El banco no aprobó el pago, así que no se te cobró nada. Puedes intentarlo de nuevo.'
            : 'Se cobró el pago, pero no pudimos activarla. Escríbenos con el número de gift card y lo resolvemos.'}
        </p>
        {giftCardId && (
          <p
            className="text-gray-900"
            style={{ marginBottom: '1.5rem', fontSize: '0.95rem' }}
          >
            Número de gift card:{' '}
            <strong style={{ letterSpacing: '0.02em' }}>#{giftCardId}</strong>
          </p>
        )}
        <Actions>
          {rejected ? (
            <PrimaryButton onClick={() => router.push('/w/gift-cards')}>
              Volver a intentar
            </PrimaryButton>
          ) : (
            <PrimaryButton onClick={() => router.push('/contact')}>
              Contactanos
            </PrimaryButton>
          )}
          <SecondaryButton onClick={goToStore}>
            Volver a la tienda
          </SecondaryButton>
        </Actions>
      </Shell>
    );
  }

  if (isLoading) {
    return (
      <Shell>
        <p style={{ color: '#6b7280' }}>Cargando tu gift card...</p>
      </Shell>
    );
  }

  if (error || !giftCard) {
    return (
      <Shell>
        <div
          style={{ fontSize: '3rem', marginBottom: '1rem' }}
          aria-hidden="true"
        >
          ⚠️
        </div>
        <h1
          className="font-bold text-gray-900"
          style={{ fontSize: '1.5rem', marginBottom: '1rem' }}
        >
          No encontramos esa gift card
        </h1>
        <p className="text-gray-600" style={{ marginBottom: '1.5rem' }}>
          {error || 'Verifica el enlace o contáctanos si ya pagaste.'}
        </p>
        <Actions>
          <PrimaryButton onClick={goToStore}>Volver a la tienda</PrimaryButton>
        </Actions>
      </Shell>
    );
  }

  if (giftCard.status === 'active') {
    return (
      <Shell>
        <div
          style={{ fontSize: '3rem', marginBottom: '1rem', color: '#10b981' }}
          aria-hidden="true"
        >
          ✓
        </div>
        <h1
          className="font-bold text-gray-900"
          style={{ fontSize: '1.5rem', marginBottom: '0.75rem' }}
        >
          {giftCard.recipientName?.trim()
            ? `¡Listo! Enviamos la gift card para ${giftCard.recipientName.trim()}`
            : '¡Listo! Te enviamos la gift card a tu correo'}
        </h1>
        <p className="text-gray-600" style={{ marginBottom: '1.5rem' }}>
          {giftCard.recipientName?.trim()
            ? 'También puedes compartirle el enlace de la tarjeta ahora mismo.'
            : 'Guárdala: se usa al pagar en cualquiera de nuestras tiendas.'}
        </p>

        {/* The two halves with a gap, same as the card's own page: the space
            takes the page colour instead of the strip baked into `imageUrl`.
            The QR is already drawn inside the artwork. */}
        {giftCard.imageCoverUrl && giftCard.imageInfoUrl && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '1.5%',
              marginBottom: '1.5rem',
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={giftCard.imageCoverUrl}
              alt=""
              style={{
                width: '100%',
                aspectRatio: '8 / 3',
                objectFit: 'cover',
                borderRadius: '0.5rem',
                display: 'block',
              }}
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={giftCard.imageInfoUrl}
              alt={`Gift card de Bs. ${giftCard.value}`}
              style={{
                width: '100%',
                aspectRatio: '8 / 3',
                objectFit: 'cover',
                borderRadius: '0.5rem',
                display: 'block',
              }}
            />
          </div>
        )}

        <div
          style={{
            padding: '1.25rem',
            backgroundColor: '#f9fafb',
            borderRadius: '0.75rem',
            marginBottom: '1.5rem',
          }}
        >
          <p
            style={{
              fontSize: '1.5rem',
              fontWeight: 700,
              letterSpacing: '0.05em',
              fontFamily: 'monospace',
              margin: 0,
            }}
          >
            {giftCard.code}
          </p>
          <p
            style={{
              color: '#6b7280',
              fontSize: '0.875rem',
              marginTop: '0.5rem',
            }}
          >
            Saldo: Bs. {giftCard.available}
          </p>
          {/* The bonus is only drawn when the card is paid for, so this is the
              first screen that can name the figure instead of a range. */}
          {Number(giftCard.bonusAmount) > 0 && (
            <p
              style={{
                fontSize: '0.875rem',
                marginTop: '0.25rem',
                color: 'var(--color-primary)',
                fontWeight: 600,
              }}
            >
              ¡Te regalamos Bs. {giftCard.bonusAmount} extra!
            </p>
          )}
        </div>

        <div
          className="flex items-center justify-center"
          style={{ marginBottom: '1.5rem' }}
        >
          <GiftCardShareActions
            shareUrl={giftCard.shareUrl}
            recipientName={giftCard.recipientName}
            senderName={giftCard.senderName}
          />
        </div>

        <Actions>
          <PrimaryButton onClick={goToStore}>Volver a la tienda</PrimaryButton>
        </Actions>
      </Shell>
    );
  }

  // pending_payment / cancelled / voided reaching this page directly (e.g. a
  // stale bookmark) — nothing to show, just explain and send them onward.
  return (
    <Shell>
      <h1
        className="font-bold text-gray-900"
        style={{ fontSize: '1.5rem', marginBottom: '0.75rem' }}
      >
        Esta gift card no está activa
      </h1>
      <p className="text-gray-600" style={{ marginBottom: '1.5rem' }}>
        {giftCard.status === 'pending_payment'
          ? 'Todavía está esperando el pago.'
          : 'Fue cancelada o anulada.'}
      </p>
      <Actions>
        <PrimaryButton onClick={goToStore}>Volver a la tienda</PrimaryButton>
      </Actions>
    </Shell>
  );
}

const Shell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div
    className="min-h-screen bg-white"
    style={{ paddingTop: 'var(--nav-height, 60px)' }}
  >
    <NavBar dynamicTransparent={false} />
    <div
      className="flex items-center justify-center"
      style={{ minHeight: 'calc(100vh - var(--nav-height, 60px))' }}
    >
      <div
        className="text-center"
        style={{ maxWidth: '32rem', padding: '1.5rem' }}
      >
        {children}
      </div>
    </div>
  </div>
);

const Actions: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div
    className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center"
    style={{ gap: '0.75rem' }}
  >
    {children}
  </div>
);

const PrimaryButton: React.FC<{
  onClick: () => void;
  children: React.ReactNode;
}> = ({ onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    className="bg-black text-white font-semibold rounded-lg hover:bg-gray-800 transition-colors"
    style={{ padding: '0.75rem 1.5rem', cursor: 'pointer' }}
  >
    {children}
  </button>
);

const SecondaryButton: React.FC<{
  onClick: () => void;
  children: React.ReactNode;
}> = ({ onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    className="font-semibold rounded-lg transition-colors hover:bg-gray-50"
    style={{
      padding: '0.75rem 1.5rem',
      cursor: 'pointer',
      border: '1px solid #d1d5db',
      background: 'none',
      color: '#111827',
    }}
  >
    {children}
  </button>
);

export default function GiftCardConfirmedPage() {
  return (
    <Suspense fallback={null}>
      <GiftCardConfirmedContent />
    </Suspense>
  );
}
