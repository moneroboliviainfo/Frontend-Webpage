'use client';

import React from 'react';
import { FiExternalLink } from 'react-icons/fi';
import { FaWhatsapp } from 'react-icons/fa6';

interface GiftCardShareActionsProps {
  /** The card's own page. `null` on cards issued before links existed. */
  shareUrl: string | null;
  /** Shown in the WhatsApp text so the receiver knows what they got. */
  recipientName?: string | null;
  senderName?: string | null;
  /** Hidden when the card cannot be opened (unpaid, voided). */
  hidden?: boolean;
  compact?: boolean;
  /**
   * Off on the card's own page, where "Ver tarjeta" would link to the page
   * the visitor is already reading.
   */
  showOpenLink?: boolean;
}

/**
 * The WhatsApp text, built here rather than on the backend: the link is all
 * that matters and WhatsApp prepends nothing of its own.
 *
 * No `wa.me/<number>`: the sender picks the contact in WhatsApp, because the
 * site never knows the receiver's phone.
 */
const buildWhatsappHref = (
  shareUrl: string,
  recipientName?: string | null,
  senderName?: string | null,
): string => {
  const greeting = recipientName?.trim()
    ? `¡Hola ${recipientName.trim()}! `
    : '';
  const from = senderName?.trim() ? `${senderName.trim()} te` : 'Te';
  const text = `${greeting}${from} regaló una Gift Card Monero. Ábrela acá: ${shareUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
};

/**
 * "Open the card" and "share it on WhatsApp", the two things an owner does
 * with a gift card they bought.
 *
 * Web only, and only for the owner: the link is **to the bearer** — it is
 * worth exactly as much as the code — which is why the staff side never
 * receives it at all.
 */
const GiftCardShareActions: React.FC<GiftCardShareActionsProps> = ({
  shareUrl,
  recipientName,
  senderName,
  hidden = false,
  compact = false,
  showOpenLink = true,
}) => {
  if (hidden || !shareUrl) return null;

  const fontSize = compact ? '12px' : '0.875rem';

  return (
    <div
      className="flex items-center"
      style={{ gap: compact ? '12px' : '1rem', marginTop: compact ? '6px' : 0 }}
    >
      {showOpenLink && (
        <a
          href={shareUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center"
          style={{
            gap: '4px',
            fontSize,
            color: 'var(--color-primary)',
            fontWeight: 500,
            textDecoration: 'underline',
          }}
        >
          <FiExternalLink size={compact ? 12 : 16} />
          Ver tarjeta
        </a>
      )}
      <a
        href={buildWhatsappHref(shareUrl, recipientName, senderName)}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center"
        style={{
          gap: '4px',
          fontSize,
          color: '#25D366',
          fontWeight: 500,
          textDecoration: 'underline',
        }}
      >
        <FaWhatsapp size={compact ? 13 : 17} />
        Compartir
      </a>
    </div>
  );
};

export default GiftCardShareActions;
