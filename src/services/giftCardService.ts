import { apiFetch } from '@/shared/api/client';

/**
 * One entry of the catalog the admin configures. Every sale — in store or on
 * the web — has to pick one; there is no free-form amount any more.
 *
 * Two shapes hide behind these fields: a **fixed** type carries `fixedAmount`
 * and the buyer sends no amount at all, while a **free** type carries
 * `minAmount` (and optionally `maxAmount`) and the buyer names the figure.
 * Sending an amount for a fixed type is a `400`, so read the shape with
 * `isFreeAmountType` rather than guessing.
 */
export interface GiftCardType {
  id: number;
  name: string;
  description: string | null;
  /** Set on a fixed type; `null` on a free-amount one. */
  fixedAmount: string | null;
  /** Set on a free-amount type: the floor the buyer has to reach. */
  minAmount: string | null;
  /** `null` on a free-amount type means no ceiling. */
  maxAmount: string | null;
  /** A fixed bonus in Bs, or `null` when the bonus is a range (or absent). */
  bonusAmount: string | null;
  /** Range bonus: drawn when the card is paid for, never before. */
  bonusMin: string | null;
  bonusMax: string | null;
  soldOut: boolean;
  /**
   * `on_sale` = can be bought today. `scheduled` (since 2026-12-17) = active,
   * but its season starts on `saleStartDate`: shown to announce it, with the
   * buy button disabled — buying it early is a `409 … se vende desde el …`.
   * Ended and switched-off types never come in the config.
   */
  saleStatus: 'on_sale' | 'scheduled';
  /** First day this type is on sale (`YYYY-MM-DD`), or `null` = no start. */
  saleStartDate: string | null;
  /**
   * Last day this type is on sale (`YYYY-MM-DD`), or `null` when it is
   * permanent. For telling the customer a season is ending.
   */
  saleEndDate: string | null;
  /** The artwork shown while choosing. `null` = no cover uploaded yet. */
  coverImageUrl: string | null;
}

/** A free-amount type is exactly one without a fixed figure. */
export const isFreeAmountType = (type: GiftCardType): boolean =>
  type.fixedAmount === null;

/**
 * Whether this type carries a bonus, said without naming a figure.
 *
 * The amounts are deliberately withheld while choosing: a range bonus is not
 * drawn until the card is paid for, and the store would rather the whole
 * thing stay a surprise. The real number is revealed once it exists — on the
 * confirmation screen and in "mis gift cards".
 *
 * (The backend doc suggests showing the range here; keeping it hidden is a
 * decision of the shop, not an oversight.)
 */
export const describeTypeBonus = (type: GiftCardType): string | null => {
  const hasBonus =
    Number(type.bonusAmount ?? 0) > 0 ||
    (Number(type.bonusMin ?? 0) > 0 && Number(type.bonusMax ?? 0) > 0);

  return hasBonus ? '+ Sorpresa' : null;
};

/**
 * The bonus span across the whole catalogue, for the shop's headline.
 *
 * Computed from the published types rather than written into the copy, so it
 * stays true when the admin retunes a bonus — a hardcoded "50 hasta 500"
 * would quietly become a lie the first time one changes.
 *
 * Types without a bonus are skipped, which is why the wording around this
 * says what the cards *can* carry and never promises one on every card.
 */
export const describeBonusRange = (
  types: GiftCardType[],
): { min: number; max: number } | null => {
  const lows: number[] = [];
  const highs: number[] = [];

  for (const type of types) {
    const fixed = Number(type.bonusAmount ?? 0);
    if (fixed > 0) {
      lows.push(fixed);
      highs.push(fixed);
      continue;
    }
    const min = Number(type.bonusMin ?? 0);
    const max = Number(type.bonusMax ?? 0);
    if (min > 0 && max > 0) {
      lows.push(min);
      highs.push(max);
    }
  }

  if (lows.length === 0) return null;
  return { min: Math.min(...lows), max: Math.max(...highs) };
};

/** What the card costs, as one line of text. */
export const describeTypePrice = (type: GiftCardType): string => {
  if (type.fixedAmount !== null)
    return `Bs. ${Number(type.fixedAmount).toFixed(2)}`;
  if (type.minAmount !== null)
    return `Desde Bs. ${Number(type.minAmount).toFixed(2)}`;
  return 'Monto a elegir';
};

/**
 * "Disponible hasta el 31 de diciembre" for a seasonal type, or `null` when
 * it is permanent.
 *
 * `saleEndDate` is a plain `YYYY-MM-DD` day in Bolivia, so it is taken apart
 * rather than passed to `new Date()` — parsed as a date-only string it lands
 * at UTC midnight, which in Bolivia (UTC−4) is the *previous* evening, and
 * the label would name the wrong day.
 */
export const describeTypeSaleEnd = (type: GiftCardType): string | null => {
  const label = formatSaleDay(type.saleEndDate);
  return label ? `Disponible hasta el ${label}` : null;
};

/** Whether this type is announced but not on sale yet. */
export const isTypeScheduled = (type: GiftCardType): boolean =>
  type.saleStatus === 'scheduled';

/**
 * "Disponible desde el 26 de diciembre" for a `scheduled` type, or `null`
 * when it is already on sale (or the backend sent no start day).
 */
export const describeTypeSaleStart = (type: GiftCardType): string | null => {
  if (!isTypeScheduled(type)) return null;
  const label = formatSaleDay(type.saleStartDate);
  return label ? `Disponible desde el ${label}` : 'Disponible próximamente';
};

/** A Bolivian `YYYY-MM-DD` day as "26 de diciembre" (see above). */
function formatSaleDay(day: string | null | undefined): string | null {
  if (!day) return null;
  const [y, m, d] = day.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d).toLocaleDateString('es-BO', {
    day: 'numeric',
    month: 'long',
  });
}

/**
 * Public switch for the whole purchase flow. `enabled: false` means the
 * backend answers every sell/QR/card call with `409`, so the page hides the
 * form instead of letting the customer hit that wall.
 *
 * `minAmount` used to live here and is gone since 2026-12-09: each type now
 * carries its own figure.
 */
export interface GiftCardConfig {
  enabled: boolean;
  validityMonths: number | null;
  /** The types offered on the web, already in the order they should show. */
  types: GiftCardType[];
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
 * The customer's own view of a gift card: never the staff shape — staff always
 * get the code masked and no link at all.
 *
 * `code` is `null` until it is `active`: a `pending_payment` or `cancelled`
 * one never had a code worth anything.
 */
export interface GiftCard {
  id: number;
  code: string | null;
  /** What was charged. For what the card is worth, read `value`. */
  amount: string;
  /**
   * What the card is actually worth: `amount` + `bonusAmount`. This is the
   * figure to show as its value — the balance comes out of here, not `amount`.
   */
  value: string;
  /**
   * The bonus the store threw in. `"0.00"` means either no bonus or a range
   * that has not been drawn yet (the card is still unpaid) — tell the two
   * apart with `bonusMin`/`bonusMax`.
   */
  bonusAmount: string;
  /** The range the bonus will be drawn from. Equal values = a fixed bonus. */
  bonusMin: string | null;
  bonusMax: string | null;
  typeName: string | null;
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
  /**
   * Normalised by the backend (`59170012345`). `null` only on cards sold
   * before it became required on 2026-12-15.
   */
  phone: string | null;
  /** Who it is for, who it is from, and the note. `null` when not filled in. */
  recipientName: string | null;
  senderName: string | null;
  message: string | null;
  /**
   * The card's own public page, `{FRONTEND_URL}/w/gift-cards/v/<token>`, and
   * what its QR points at. Only present once `active`; `null` on cards issued
   * before links existed.
   *
   * **Bearer**: this link is worth the same as the code, so it only ever goes
   * to the owner.
   */
  shareUrl: string | null;
  /** The whole card image (1600 × 1224), for downloading and sharing. */
  imageUrl: string | null;
  /** The two halves, to lay out with a gap that takes the page's colour. */
  imageCoverUrl: string | null;
  imageInfoUrl: string | null;
}

export interface BuyGiftCardInput {
  /** A type from `config.types`. Required since 2026-12-09. */
  typeId: number;
  /**
   * Only for a free-amount type. Sending it for a fixed one is a `400`, so
   * leave it out unless `isFreeAmountType` says otherwise.
   */
  amount?: number;
  // Must be a branch that sells online (the one already selected sitewide) —
  // the backend answers 400 otherwise, and it is where the invoice comes from.
  branchId: number;
  payment_type: 'qr' | 'card_online';
  billing: GiftCardBilling;
  // Where the card is emailed. Required for a guest; a logged-in customer
  // defaults to their account email on the backend.
  email?: string;
  /**
   * **Required since 2026-12-15** — without it the sale answers `400`. Send it
   * normalised (`normalizePhone`): the store uses it to send the card over
   * WhatsApp.
   */
  phone: string;
  /** Optional personalisation, printed on the card image and in the email. */
  recipientName?: string;
  senderName?: string;
  message?: string;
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
 * What the public card page shows. A deliberately narrower shape than
 * `GiftCard`: no ids, no branch, nothing about the purchase — whoever holds
 * the link is not necessarily the buyer.
 */
export interface GiftCardPublicView {
  /** Full while `active`; masked (`GC-****-9QXM`) once voided. */
  code: string;
  imageUrl: string | null;
  imageCoverUrl: string | null;
  imageInfoUrl: string | null;
  status: 'active' | 'voided';
  typeName: string | null;
  /** What it is worth, charged + bonus. Show this one. */
  value: string;
  amount: string;
  bonusAmount: string;
  recipientName: string | null;
  senderName: string | null;
  message: string | null;
  activatedAt: string | null;
  /** Midnight it stops being valid — show the day *before* this. */
  expiresAt: string | null;
  expired: boolean;
  /** Spendable today; `0` once expired or voided. */
  available: string;
}

/**
 * The card's public page, for whoever was given the link. No login: the card
 * is to the bearer, and the recipient of a gift has no account here.
 *
 * `404` covers a token that does not exist, was never paid for, or was
 * discarded — all the same answer on purpose, so nothing leaks.
 */
export const getGiftCardByToken = (
  token: string,
): Promise<GiftCardPublicView> =>
  apiFetch<GiftCardPublicView>(
    `web-page/gift-cards/view/${encodeURIComponent(token)}`,
    { errorMessage: 'No pudimos cargar esta gift card' },
  );

/**
 * What a gift card is worth, read without spending it.
 *
 * `code` comes back `null` when the customer pasted the card's link or token
 * instead of typing the code — there is nothing to echo back in that case.
 */
export interface GiftCardLookup {
  valid: true;
  code: string | null;
  /** Spendable today, bonus included. */
  available: string;
  expiresAt: string | null;
  typeName: string | null;
}

/**
 * Checks a gift card's balance before it is used (doc 18 §4.2).
 *
 * **An estimate, not a reservation.** Nothing is held: another purchase with
 * the same code can spend it in between, and prices can move. The binding
 * figure is the one `updateOrderPayment` returns when the card is actually
 * applied — show that one at the payment step.
 *
 * **Costs an attempt.** The per-IP limit (10/minute, 60/hour) is *shared*
 * with the payment step, so every needless lookup is one the customer may
 * not have left when they try to pay. Call it on an explicit action, never
 * while they type.
 */
export const lookupGiftCard = (code: string): Promise<GiftCardLookup> =>
  apiFetch<GiftCardLookup>('web-page/gift-cards/lookup', {
    method: 'POST',
    body: { code },
    auth: true,
    errorMessage: 'No pudimos consultar la gift card',
  });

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
