import type { Metadata } from 'next';
import GiftCardViewClient from './GiftCardViewClient';

/**
 * Never indexed, and deliberately so: the token in this URL is **to the
 * bearer** — it is worth exactly as much as the gift card code. A crawler
 * that indexed one would publish the card's money to anyone who searched.
 */
export const metadata: Metadata = {
  title: 'Tu gift card',
  robots: { index: false, follow: false, nocache: true },
};

export default function GiftCardViewPage() {
  return <GiftCardViewClient />;
}
