/**
 * What the customer may legitimately paste into the gift card field.
 *
 * The backend accepts three things interchangeably — the printed code, the
 * card's link, or the raw token behind it — so the field cannot simply demand
 * `GC-XXXX-XXXX`. A customer who arrives from their card's own page pastes a
 * link; one reading the email types the code.
 */
export type GiftCardCodeKind = 'code' | 'link' | 'token' | 'invalid';

/** Eight code characters, however the customer spaced or cased them. */
const CODE_BODY = /^GC([A-Z0-9]{8})$/;

/**
 * Tidies the typed code into the shape the backend prints, and classifies
 * what was given.
 *
 * Only a typed *code* is format-checked here. Rejecting it locally saves a
 * round trip that counts against the per-IP attempt limit (10/minute), which
 * a customer fumbling a code would otherwise burn through.
 */
export const normalizeGiftCardCode = (
  raw: string,
): { value: string; kind: GiftCardCodeKind } => {
  const trimmed = raw.trim();
  if (!trimmed) return { value: '', kind: 'invalid' };

  // A pasted link goes through untouched: its token is case-sensitive.
  if (/^https?:\/\//i.test(trimmed)) return { value: trimmed, kind: 'link' };

  const squashed = trimmed.replace(/[\s-]/g, '').toUpperCase();
  const body = squashed.match(CODE_BODY)?.[1];
  if (body) {
    return {
      value: `GC-${body.slice(0, 4)}-${body.slice(4)}`,
      kind: 'code',
    };
  }

  // Not a code and not a link: most likely a bare token, which is long and
  // case-sensitive, so it is passed on as typed for the backend to judge.
  if (trimmed.length >= 16 && !/\s/.test(trimmed)) {
    return { value: trimmed, kind: 'token' };
  }

  return { value: trimmed, kind: 'invalid' };
};

/** Whether the field holds something worth sending. */
export const isSendableGiftCardCode = (raw: string): boolean =>
  normalizeGiftCardCode(raw).kind !== 'invalid';
