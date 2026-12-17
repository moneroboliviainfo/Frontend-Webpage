'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import './GiftCardHeroButton.css';

/** The artwork is 1536 × 1024 (3:2); these keep that ratio exactly. */
const WIDTH = 300;
const HEIGHT = 200;

const artwork = (sizes: string) => (
  <Image
    src="/logos/botongifcard1.png"
    alt="Compra tus gift cards"
    width={WIDTH}
    height={HEIGHT}
    // No `priority`: whatever sits behind it is the real first paint, and
    // this would only compete for the same early bandwidth.
    className="gift-card-hero-button__image"
    sizes={sizes}
  />
);

/**
 * Shortcut to the gift card shop, floating over the top-right of the hero.
 *
 * Placed over the slider rather than in the navbar on purpose: the navbar
 * already carries a "GIFT CARDS" link, and this is the loud version for
 * visitors who never read a nav bar.
 *
 * The artwork is a **transparent** PNG, so this draws no background, border,
 * radius or shadow of its own — every one of those paints the rectangle of
 * the image's box instead of the shape of the logo.
 *
 * `z-30` is deliberate: the slider paints at `z-10` and the navbar at `z-50`,
 * so the button sits above the photos and still slides under the nav instead
 * of fighting it.
 */
const GiftCardHeroButton: React.FC = () => (
  <Link
    href="/w/gift-cards"
    aria-label="Compra tus gift cards"
    // Width in Tailwind, not inline: it needs breakpoints, and the phone
    // version has to stay small enough not to bury the slide behind it.
    className="gift-card-hero-button absolute w-[180px] sm:w-[240px] lg:w-[300px]"
    style={{
      // Clears the navbar, which is fixed and overlays the hero. `--nav-height`
      // is measured by the navbar itself; the fallback covers the first paint.
      top: 'calc(var(--nav-height, 60px) + 2.5rem)',
      right: '1rem',
      zIndex: 30,
      lineHeight: 0,
    }}
  >
    {artwork('(max-width: 640px) 180px, (max-width: 1024px) 240px, 300px')}
  </Link>
);

/**
 * The same artwork as a sign rather than a shortcut, for the gift card page
 * itself.
 *
 * Deliberately **not** a link: it sits on the very page it would lead to, and
 * a control that does nothing is worse than a picture. So no anchor, no
 * button, no hover — `aria-hidden` keeps it out of the reading order too,
 * since the heading beneath already says where the visitor is. It keeps the
 * float, which is what makes it recognisably the same element.
 */
export const GiftCardHeroSign: React.FC = () => (
  <div
    aria-hidden="true"
    className="gift-card-hero-button gift-card-hero-button--sign"
  >
    {artwork('(max-width: 640px) 200px, (max-width: 1024px) 260px, 320px')}
  </div>
);

export default GiftCardHeroButton;
