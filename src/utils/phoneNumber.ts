/**
 * Phone numbers the way the gift card backend wants them: digits only, with
 * the country code and no `+` (`59170012345`).
 *
 * The rules are the backend's, repeated here so a typo is caught before the
 * request instead of coming back as a bare `400`:
 *
 * | Se escribe                    | Se guarda      |
 * |-------------------------------|----------------|
 * | `70012345`, `700-12-345`      | `59170012345`  |
 * | `+591 70012345`, `59170012345`| `59170012345`  |
 * | `+54 9 11 1234-5678`          | `5491112345678`|
 *
 * A Bolivian number has to be 8 digits starting with 6 or 7. Another country
 * is only accepted **with the `+`** — without it there is no way to tell
 * `59170012345` apart from some other country's eleven digits.
 */

const BOLIVIA_CODE = '591';
/** Mobile lines in Bolivia start with 6 or 7. */
const BOLIVIAN_MOBILE = /^[67]\d{7}$/;

export type PhoneProblem =
  | 'empty'
  /** Eight digits that do not start with 6 or 7. */
  | 'not-mobile'
  /** Neither a Bolivian mobile nor an international number with its `+`. */
  | 'unrecognised';

export type PhoneResult =
  { ok: true; value: string } | { ok: false; problem: PhoneProblem };

/**
 * Validates and normalises what the customer typed.
 *
 * Returns the stored form (digits, country code, no `+`) or why it was
 * rejected — the caller turns that into wording, since the gift card form and
 * the checkout would word it differently.
 */
export const normalizePhone = (raw: string): PhoneResult => {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, problem: 'empty' };

  const isInternational = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');

  if (!digits) return { ok: false, problem: 'empty' };

  // An explicit `+` means the customer named their own country code; it is
  // taken as given, because this app has no business guessing at the dialling
  // plans of every country.
  if (isInternational) {
    return digits.length >= 8
      ? { ok: true, value: digits }
      : { ok: false, problem: 'unrecognised' };
  }

  // Already carries 591: accept it as long as the line itself is a mobile.
  if (digits.length === 11 && digits.startsWith(BOLIVIA_CODE)) {
    const local = digits.slice(BOLIVIA_CODE.length);
    return BOLIVIAN_MOBILE.test(local)
      ? { ok: true, value: digits }
      : { ok: false, problem: 'not-mobile' };
  }

  if (digits.length === 8) {
    return BOLIVIAN_MOBILE.test(digits)
      ? { ok: true, value: `${BOLIVIA_CODE}${digits}` }
      : { ok: false, problem: 'not-mobile' };
  }

  return { ok: false, problem: 'unrecognised' };
};

/** Whether the field holds something the backend would accept. */
export const isValidPhone = (raw: string): boolean => normalizePhone(raw).ok;

/**
 * Turns a stored number back into something readable — `+591 7001 2345` for a
 * Bolivian line, `+54 9111234 5678` otherwise.
 *
 * Only grouping, no reformatting: a number from another country could be cut
 * anywhere, so the digits are left alone apart from a single split.
 */
export const formatPhone = (stored: string | null | undefined): string => {
  if (!stored) return '';
  const digits = stored.replace(/\D/g, '');
  if (!digits) return '';

  if (digits.length === 11 && digits.startsWith(BOLIVIA_CODE)) {
    const local = digits.slice(BOLIVIA_CODE.length);
    return `+${BOLIVIA_CODE} ${local.slice(0, 4)} ${local.slice(4)}`;
  }

  return `+${digits.slice(0, digits.length - 4)} ${digits.slice(-4)}`;
};
