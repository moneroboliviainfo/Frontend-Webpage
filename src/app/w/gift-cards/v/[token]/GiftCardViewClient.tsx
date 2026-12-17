'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { FiDownload } from 'react-icons/fi';
import { useParams } from 'next/navigation';
import NavBar from '@/components/nav/NavBar';
import GiftCardShareActions from '@/components/GiftCardShareActions';
import { formatBs } from '@/shared/lib/formatCurrency';
import { SITE_URL } from '@/shared/config/metadata';
import {
  getGiftCardByToken,
  type GiftCardPublicView,
} from '@/services/giftCardService';

/**
 * The last day the card still works.
 *
 * `expiresAt` is the midnight it *stops* being valid, so the last usable day
 * is the one before — showing `expiresAt` itself would promise a day that no
 * longer works.
 */
const lastValidDay = (expiresAt: string): string => {
  const date = new Date(expiresAt);
  date.setDate(date.getDate() - 1);
  return date.toLocaleDateString('es-BO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
};

/** The white strip baked into the full image is 24px over 1600. */
const IMAGE_GAP = '1.5%';

/**
 * The gift card's own page, for whoever was handed the link.
 *
 * Public on purpose and with no login: the card is **to the bearer**, and the
 * person receiving a gift has no account here. That also means the page shows
 * the code in full — whoever opened this link can already spend the money, so
 * hiding it would protect nothing and only make the card unusable.
 */
const GiftCardViewClient: React.FC = () => {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? '';

  const [card, setCard] = useState<GiftCardPublicView | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadFailed, setDownloadFailed] = useState(false);

  useEffect(() => {
    if (!token) return;
    let mounted = true;

    getGiftCardByToken(token)
      .then((data) => {
        if (mounted) setCard(data);
      })
      .catch((err) => {
        console.error('Error loading gift card:', err);
        // Every failure reads the same to the visitor: a 404 covers a token
        // that never existed, one never paid for and one discarded, on
        // purpose, so nothing leaks about which cards are real.
        if (mounted) setNotFound(true);
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [token]);

  const handleCopy = async () => {
    if (!card) return;
    try {
      await navigator.clipboard.writeText(card.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // An insecure context or a browser without the API: the code is written
      // right there to select by hand, so there is nothing to recover from.
    }
  };

  /**
   * Saves the card image to the device.
   *
   * Fetched into a blob rather than linked with `download`: the image is
   * served from the API host, and the `download` attribute is ignored on a
   * cross-origin link — the browser would navigate to it instead of saving.
   * The API does send `Access-Control-Allow-Origin` for this site, so the
   * fetch is allowed and the blob URL is same-origin, which makes `download`
   * work.
   *
   * If anything stops that (an old browser, a blocked fetch), the image is
   * opened in a new tab instead, where it can still be saved by hand.
   */
  const handleDownload = async () => {
    if (!card?.imageUrl) return;

    setIsDownloading(true);
    setDownloadFailed(false);
    try {
      const response = await fetch(card.imageUrl);
      if (!response.ok) throw new Error(String(response.status));

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = 'gift-card-monero.jpg';
      document.body.appendChild(link);
      link.click();
      link.remove();
      // Revoked on the next tick: revoking immediately can cancel the save
      // in some browsers before it has read the blob.
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (err) {
      console.error('Could not download the gift card image:', err);
      setDownloadFailed(true);
      window.open(card.imageUrl, '_blank', 'noopener,noreferrer');
    } finally {
      setIsDownloading(false);
    }
  };

  const shell = (children: React.ReactNode) => (
    <div
      className="min-h-screen bg-white"
      style={{ paddingTop: 'var(--nav-height, 60px)' }}
    >
      <NavBar dynamicTransparent={false} />
      <div className="flex justify-center" style={{ padding: '2rem 1rem' }}>
        <div style={{ maxWidth: '32rem', width: '100%' }}>{children}</div>
      </div>
    </div>
  );

  if (isLoading) {
    return shell(
      <p
        className="text-center"
        style={{ color: '#6b7280', padding: '3rem 0' }}
      >
        Cargando tu gift card...
      </p>,
    );
  }

  if (notFound || !card) {
    return shell(
      <div className="text-center" style={{ padding: '3rem 0' }}>
        <h1
          className="font-bold text-gray-900"
          style={{ fontSize: '1.5rem', marginBottom: '0.75rem' }}
        >
          No encontramos esta gift card
        </h1>
        <p style={{ color: '#6b7280' }}>
          El enlace puede estar incompleto o la tarjeta ya no está disponible.
          Si te la regalaron, pídele a quien te la envió que te lo reenvíe.
        </p>
      </div>,
    );
  }

  const isVoided = card.status === 'voided';
  const isSpent = Number(card.available) <= 0;
  const unusable = isVoided || card.expired || isSpent;

  return shell(
    <>
      <h1
        className="font-bold text-gray-900 text-center"
        style={{ fontSize: '1.5rem', marginBottom: '0.25rem' }}
      >
        {card.recipientName?.trim()
          ? `${card.recipientName.trim()}, tienes una gift card`
          : 'Tu gift card Monero'}
      </h1>
      {card.senderName?.trim() && (
        <p
          className="text-center"
          style={{ color: '#6b7280', marginBottom: '1.25rem' }}
        >
          De parte de {card.senderName.trim()}
        </p>
      )}

      {/* The two halves with a gap rather than the single stitched image: the
          space then takes the page's own colour instead of the white strip
          baked into `imageUrl`. The QR is already inside the artwork. */}
      {card.imageCoverUrl && card.imageInfoUrl ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: IMAGE_GAP,
            marginBottom: '1.25rem',
          }}
        >
          {/* Plain <img>: these are served by the API host, which is not in
              the Next image config, and the backend already sized them. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={card.imageCoverUrl}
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
            src={card.imageInfoUrl}
            alt={`Gift card de ${formatBs(card.value, 2)}`}
            style={{
              width: '100%',
              aspectRatio: '8 / 3',
              objectFit: 'cover',
              borderRadius: '0.5rem',
              display: 'block',
            }}
          />
        </div>
      ) : null}

      {card.message?.trim() && (
        <p
          style={{
            whiteSpace: 'pre-line',
            textAlign: 'center',
            fontStyle: 'italic',
            color: '#374151',
            marginBottom: '1.25rem',
          }}
        >
          “{card.message.trim()}”
        </p>
      )}

      <div
        style={{
          border: '1px solid #e5e7eb',
          borderRadius: '0.625rem',
          padding: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        <p
          style={{
            fontSize: '0.8rem',
            color: '#6b7280',
            marginBottom: '0.25rem',
          }}
        >
          Código
        </p>
        <div
          className="flex items-center"
          style={{ gap: '0.75rem', flexWrap: 'wrap' }}
        >
          <span
            style={{
              fontFamily: 'monospace',
              fontSize: '1.25rem',
              fontWeight: 700,
              letterSpacing: '0.05em',
              color: '#111827',
            }}
          >
            {card.code}
          </span>
          {!isVoided && (
            <button
              type="button"
              onClick={handleCopy}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                color: 'var(--color-primary)',
                fontSize: '0.8rem',
                fontWeight: 500,
                cursor: 'pointer',
                textDecoration: 'underline',
              }}
            >
              {copied ? 'Copiado' : 'Copiar'}
            </button>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            gap: '1rem',
            marginTop: '1rem',
            paddingTop: '1rem',
            borderTop: '1px solid #f3f4f6',
          }}
        >
          <div>
            <p style={{ fontSize: '0.8rem', color: '#6b7280' }}>Valor</p>
            <p style={{ fontWeight: 700, color: '#111827' }}>
              {formatBs(card.value, 2)}
            </p>
            {Number(card.bonusAmount) > 0 && (
              <p
                style={{
                  fontSize: '0.75rem',
                  color: 'var(--color-primary)',
                  fontWeight: 500,
                }}
              >
                Incluye {formatBs(card.bonusAmount, 2)} de regalo
              </p>
            )}
          </div>
          <div style={{ textAlign: 'right' }}>
            <p style={{ fontSize: '0.8rem', color: '#6b7280' }}>Disponible</p>
            <p
              style={{
                fontWeight: 700,
                color: unusable ? '#6b7280' : '#10b981',
              }}
            >
              {formatBs(card.available, 2)}
            </p>
          </div>
        </div>

        {card.typeName && (
          <p
            style={{
              fontSize: '0.8rem',
              color: '#6b7280',
              marginTop: '0.75rem',
            }}
          >
            {card.typeName}
          </p>
        )}

        {isVoided ? (
          <p
            style={{
              fontSize: '0.8rem',
              color: '#dc2626',
              marginTop: '0.5rem',
            }}
          >
            Esta gift card fue anulada y ya no se puede usar.
          </p>
        ) : card.expired ? (
          <p
            style={{
              fontSize: '0.8rem',
              color: '#dc2626',
              marginTop: '0.5rem',
            }}
          >
            Esta gift card venció.
          </p>
        ) : card.expiresAt ? (
          <p
            style={{
              fontSize: '0.8rem',
              color: '#6b7280',
              marginTop: '0.5rem',
            }}
          >
            Válida hasta el {lastValidDay(card.expiresAt)}
          </p>
        ) : (
          <p
            style={{
              fontSize: '0.8rem',
              color: '#6b7280',
              marginTop: '0.5rem',
            }}
          >
            Sin fecha de vencimiento
          </p>
        )}
      </div>

      {!unusable && (
        <p
          style={{
            fontSize: '0.875rem',
            color: '#6b7280',
            marginBottom: '1rem',
          }}
        >
          Muestra este código o el QR de la tarjeta en cualquiera de nuestras
          tiendas para usar tu saldo.
        </p>
      )}

      {/* Hands the token straight to the checkout so nothing has to be typed:
          the payment step takes a token wherever it takes a code. */}
      {!unusable && (
        <Link
          href={`/w/checkout?giftCard=${encodeURIComponent(token)}`}
          className="flex items-center justify-center"
          style={{
            width: '100%',
            padding: '0.75rem',
            borderRadius: '0.5rem',
            backgroundColor: 'var(--color-primary)',
            color: 'var(--color-white)',
            fontWeight: 600,
            marginBottom: '1.25rem',
          }}
        >
          Usar en la tienda online
        </Link>
      )}

      <div
        className="flex items-center"
        style={{ gap: '1.25rem', flexWrap: 'wrap' }}
      >
        {card.imageUrl && (
          <button
            type="button"
            onClick={handleDownload}
            disabled={isDownloading}
            className="flex items-center"
            style={{
              gap: '0.375rem',
              fontSize: '0.875rem',
              color: 'var(--color-primary)',
              fontWeight: 500,
              background: 'none',
              border: 'none',
              padding: 0,
              cursor: isDownloading ? 'default' : 'pointer',
              textDecoration: 'underline',
            }}
          >
            <FiDownload size={16} />
            {isDownloading ? 'Descargando...' : 'Descargar imagen'}
          </button>
        )}
        {downloadFailed && (
          <span style={{ fontSize: '0.8rem', color: '#6b7280' }}>
            La abrimos en otra pestaña: mantén pulsada la imagen para guardarla.
          </span>
        )}
        {/* The share link is this very page. Rebuilt from SITE_URL rather
            than read off `window.location`, which renders as `null` on the
            server and a URL on the client — a hydration mismatch. The public
            response does not carry `shareUrl`. */}
        <GiftCardShareActions
          shareUrl={`${SITE_URL}/w/gift-cards/v/${token}`}
          recipientName={card.recipientName}
          senderName={card.senderName}
          hidden={isVoided}
          showOpenLink={false}
        />
      </div>
    </>,
  );
};

export default GiftCardViewClient;
