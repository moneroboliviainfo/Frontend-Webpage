import { apiFetch } from '@/shared/api/client';

/**
 * Public switch for the whole purchase flow. `enabled: false` means the
 * backend answers every sell/QR/card call with `409`, so the page hides the
 * form instead of letting the customer hit that wall.
 */
export interface GiftCardConfig {
  enabled: boolean;
  minAmount: string;
  validityMonths: number | null;
}

export const getGiftCardConfig = (): Promise<GiftCardConfig> =>
  apiFetch<GiftCardConfig>('web-page/gift-cards/config');

export interface GiftCardBilling {
  ci: string;
  name: string;
  codigoTipoDocumentoIdentidad: number;
  email?: string;
  phone?: string;
  complemento?: string;
}

/**
 * The customer's own view of a gift card: never the staff shape. `code` is
 * `null` until it is `active` — a `pending_payment` or `cancelled` one never
 * had a code worth anything.
 */
export interface GiftCard {
  id: number;
  code: string | null;
  amount: string;
  status: 'pending_payment' | 'active' | 'voided' | 'cancelled';
  paymentType: string;
  createdAt: string;
  activatedAt: string | null;
  expiresAt: string | null;
  used: string;
  balance: string;
  expired: boolean;
  available: string;
  qrExpiresAt: string | null;
  paymentExpired: boolean | null;
  canCancel: boolean;
  cancelledAt: string | null;
  branch: { id: number; name: string };
  email: string | null;
}

export interface BuyGiftCardInput {
  amount: number;
  // Must be a branch that sells online (the one already selected sitewide) —
  // the backend answers 400 otherwise, and it is where the invoice comes from.
  branchId: number;
  payment_type: 'qr' | 'card_online';
  billing: GiftCardBilling;
  // Where the code is emailed. Required for a guest; a logged-in customer
  // defaults to their account email on the backend.
  email?: string;
}

export const buyGiftCard = (input: BuyGiftCardInput): Promise<GiftCard> =>
  apiFetch<GiftCard>('web-page/gift-cards', {
    method: 'POST',
    body: input,
    auth: true,
    errorMessage: 'No pudimos iniciar la compra de la gift card',
  });

export interface GiftCardListResponse {
  data: GiftCard[];
  meta: {
    total: number;
    page: number;
    lastPage: number;
    limit: number;
    offset: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

export const listGiftCards = (
  page = 1,
  limit = 10,
): Promise<GiftCardListResponse> =>
  apiFetch<GiftCardListResponse>(
    `web-page/gift-cards?page=${page}&limit=${limit}`,
    { auth: true },
  );

export const getGiftCard = (id: number): Promise<GiftCard> =>
  apiFetch<GiftCard>(`web-page/gift-cards/${id}`, { auth: true });

/**
 * Drops a `pending_payment` gift card the customer decided not to pay for.
 * Mirrors the in-store rule: if a payment already landed, this answers `409`
 * and the card stays active with that payment — never call this as a way to
 * "undo" a purchase.
 */
export const cancelGiftCard = (id: number): Promise<GiftCard> =>
  apiFetch<GiftCard>(`web-page/gift-cards/${id}/cancel`, {
    method: 'POST',
    auth: true,
    errorMessage: 'No pudimos descartar la gift card',
  });

export interface GiftCardQRResponse {
  qr: string; // base64 image, same shape as the order QR
  gloss?: string;
  giftCardId: number;
  qrExpiresAt: string;
}

export const generateGiftCardQR = (
  id: number,
  gloss?: string,
): Promise<GiftCardQRResponse> =>
  apiFetch<GiftCardQRResponse>(`payments/generate-qr/web-gift-card/${id}`, {
    method: 'POST',
    body: gloss ? { gloss } : {},
    auth: true,
    errorMessage: 'No pudimos generar el QR',
  });

export interface GiftCardCheckoutParamsInput {
  giftCardId: number;
  deviceFingerprintId: string;
  billing: import('./cybersourceService').CybersourceBilling;
  cardFirst4?: string;
}

/** Same signed-fields shape as the order checkout, for the same hidden form. */
export const getGiftCardCheckoutParams = (
  input: GiftCardCheckoutParamsInput,
): Promise<Record<string, string>> =>
  apiFetch<Record<string, string>>('payments/card/gift-card/checkout-params', {
    method: 'POST',
    body: input,
    auth: true,
    errorMessage: 'No pudimos preparar el pago',
  });
