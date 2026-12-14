import {
  createOrder,
  generateQR,
  checkForWomenItems,
  updateOrderPayment,
} from './orderService';
import { normalizeGiftCardCode } from './giftCardCode';
import { getCart } from '@/shared/storage/cartStorage';
import { FEATURE_FLAGS } from '@/shared/config/features';
import { buildCybersourceBilling } from './cybersourcePayment';
import { type CybersourceBilling } from '@/services/cybersourceService';
import {
  parseInsufficientStockVariantIds,
  isInsufficientStockMessage,
} from './insufficientStock';
import { isSessionExpired } from '@/shared/auth/guestSession';
import type { Shipment, FedexService } from '@/store/checkoutSlice';

/**
 * The checkout form fields this flow needs. Declared structurally rather than
 * imported, because the desktop page and the mobile sheet each carry their own
 * (overlapping) form shape.
 */
export interface ConfirmOrderFormData {
  name: string;
  email: string;
  phone: string;
  countryCode: string;
  departamento: string;
  cityProvince: string;
  detailedAddress: string;
  city: string;
  streetNumber: string;
  postalCode: string;
  billingCI?: string;
  billingName?: string;
  billingComplemento?: string;
}

export interface ConfirmOrderInput {
  branchStatus: 'idle' | 'loading' | 'ready' | 'error';
  branchId: number | null;
  addressId: number | null;
  cartToken: string | null;
  fedexShippingToken: string | null;
  formData: ConfirmOrderFormData;
  paymentMethod: 'qr' | 'card';
  selectedShipment: Shipment | null;
  selectedFedexService: FedexService | null;
  selectedCountry: string;
  /** A real account, not the shared guest placeholder. */
  isLoggedIn: boolean;
  /**
   * A gift card the customer wants put towards this order: the printed code,
   * the card's link, or its token. Empty or absent keeps the old flow exactly
   * as it was, with no extra call.
   */
  giftCardCode?: string;
}

/** What a gift card covered, for the payment screens to show. */
export interface AppliedGiftCard {
  /** How much of the order the card paid. */
  applied: string;
  /** The part of `applied` that was the store's bonus. Display only. */
  bonus: string;
  /** What is left for the customer to pay by QR or card. */
  remaining: string;
}

/**
 * What the caller has to render. Every branch is a distinct screen, so the
 * union forces both call sites to handle all of them — which is exactly how
 * the second call site stopped being forgotten.
 */
export type ConfirmOrderResult =
  /** A precondition failed; nothing was sent to the backend. */
  | { status: 'blocked'; message: string }
  /**
   * Order created; collect the card and submit to Cybersource.
   *
   * No amount: the backend derives it from `order.cardPaid` — the total with
   * shipping, less any gift card — and the frontend never sends one, which is
   * what stops a tampered total from being charged.
   */
  | {
      status: 'card';
      orderId: number;
      billing: CybersourceBilling;
      giftCard?: AppliedGiftCard;
    }
  /** Order created; show the QR and poll for payment. */
  | {
      status: 'qr';
      orderId: number;
      qr: string;
      gloss: string;
      giftCard?: AppliedGiftCard;
    }
  /**
   * A gift card covered the whole order, so it is already `paid` — no QR, no
   * card. Only reachable without shipping: the gift card cannot pay delivery,
   * so an order with a shipment always leaves at least that to collect.
   */
  | { status: 'paid'; orderId: number; giftCard: AppliedGiftCard }
  /**
   * The order exists, but the gift card was refused. Deliberately **not** an
   * `error`: nothing is wrong with the order, and quietly charging the full
   * amount after the customer expected a discount would be worse than saying
   * so. The caller offers a retry or a "continue without it", both of which
   * can still use `orderId`.
   */
  | { status: 'gift-card-rejected'; orderId: number; message: string }
  /** Stock ran out between the reprice and this call. */
  | { status: 'out-of-stock'; variantIds: number[] }
  /**
   * The session was rejected (`401`). Nothing was created. For a guest this
   * means the token is dead and so is the address made with it, so recovery is
   * a new session plus a new address — not a retry.
   */
  | { status: 'session-expired' }
  | { status: 'error'; message: string };

interface PreparePaymentInput {
  orderId: number;
  paymentMethod: 'qr' | 'card';
  /** `null` skips the payment step entirely; see `forcePaymentStep`. */
  giftCardCode: string | null;
  /**
   * Call the payment step even without a gift card — used when *removing* one
   * from an order that already has it applied. On a fresh order with no card
   * it stays off, so that path makes no extra call at all.
   */
  forcePaymentStep?: boolean;
  billing: () => CybersourceBilling;
}

/**
 * Turns a created order into the next screen: applies the gift card when there
 * is one, then hands back the QR, the card form, or a finished purchase.
 *
 * Shared by the first attempt and by a retry after a refused code, so both go
 * through the same `nextStep` reading and the same QR generation.
 */
async function preparePayment({
  orderId,
  paymentMethod,
  giftCardCode,
  forcePaymentStep = false,
  billing,
}: PreparePaymentInput): Promise<ConfirmOrderResult> {
  const needsPaymentStep = giftCardCode !== null || forcePaymentStep;

  // Without a gift card nothing changes: no second call, and the order was
  // already created with the method the customer picked.
  if (!needsPaymentStep) {
    if (paymentMethod === 'card') {
      return { status: 'card', orderId, billing: billing() };
    }
    const qrResponse = await generateQR(orderId);
    return {
      status: 'qr',
      orderId,
      qr: qrResponse.qr,
      gloss: qrResponse.gloss || '',
    };
  }

  // The order already exists and is safe from here on. A refused code must
  // not read as a failed purchase, so this failure is reported on its own.
  let payment;
  try {
    payment = await updateOrderPayment(orderId, {
      method: paymentMethod === 'card' ? 'card_online' : 'qr',
      // Omitted on purpose when removing: the endpoint reads its absence as
      // "no gift card on this order".
      ...(giftCardCode === null ? {} : { giftCard: { code: giftCardCode } }),
    });
  } catch (paymentError) {
    console.error('Error applying the gift card:', paymentError);
    if (isSessionExpired(paymentError)) return { status: 'session-expired' };
    return {
      status: 'gift-card-rejected',
      orderId,
      message:
        paymentError instanceof Error && paymentError.message
          ? paymentError.message
          : 'No pudimos aplicar la gift card.',
    };
  }

  const applied: AppliedGiftCard = {
    applied: payment.giftCardApplied,
    bonus: payment.giftCardBonus,
    remaining: payment.nextStep === 'card' ? payment.cardPaid : payment.qrPaid,
  };
  // Nothing to report when the card was removed rather than applied.
  const giftCard = Number(payment.giftCardApplied) > 0 ? applied : undefined;

  // `done` means the gift card covered everything and the order is already
  // paid — the invoice and confirmation email go out on their own.
  if (payment.nextStep === 'done') {
    return { status: 'paid', orderId, giftCard: applied };
  }

  if (payment.nextStep === 'card') {
    return { status: 'card', orderId, billing: billing(), giftCard };
  }

  const qrResponse = await generateQR(orderId);
  return {
    status: 'qr',
    orderId,
    qr: qrResponse.qr,
    gloss: qrResponse.gloss || '',
    giftCard,
  };
}

export interface ResumeOrderPaymentInput {
  orderId: number;
  paymentMethod: 'qr' | 'card';
  /** Empty or absent **removes** the gift card and pays the full amount. */
  giftCardCode?: string;
  formData: ConfirmOrderFormData;
  selectedCountry: string;
  isLoggedIn: boolean;
}

/**
 * Retries the payment step on an order that already exists.
 *
 * The reason this exists: after a refused gift card the order is created and
 * holding stock. Sending the customer back through `confirmOrder` would
 * create a *second* order reserving the same garments again, so a retry — with
 * a corrected code, or with none at all — has to act on the order in hand.
 * Repeating the call is exactly what the endpoint is built for: each one
 * replaces the whole payment.
 */
export async function resumeOrderPayment(
  input: ResumeOrderPaymentInput,
): Promise<ConfirmOrderResult> {
  const {
    orderId,
    paymentMethod,
    giftCardCode,
    formData,
    selectedCountry,
    isLoggedIn,
  } = input;

  const giftCard = giftCardCode?.trim()
    ? normalizeGiftCardCode(giftCardCode)
    : null;

  if (giftCard?.kind === 'invalid') {
    return {
      status: 'blocked',
      message:
        'El código de la gift card no es válido. Revisa que esté completo (GC-XXXX-XXXX).',
    };
  }

  try {
    return await preparePayment({
      orderId,
      paymentMethod,
      giftCardCode: giftCard?.value ?? null,
      // Always runs: this path exists to change a payment that is already set.
      forcePaymentStep: true,
      billing: () =>
        buildCybersourceBilling({
          name: formData.name,
          email: formData.email,
          selectedCountry,
          detailedAddress: formData.detailedAddress,
          cityProvince: formData.cityProvince,
          departamento: formData.departamento,
          city: formData.city,
          streetNumber: formData.streetNumber,
          postalCode: formData.postalCode,
          isLoggedIn,
        }),
    });
  } catch (error) {
    console.error('Error resuming the order payment:', error);
    if (isSessionExpired(error)) return { status: 'session-expired' };
    return {
      status: 'error',
      message:
        error instanceof Error && error.message
          ? error.message
          : 'No pudimos continuar con el pago. Intenta de nuevo.',
    };
  }
}

/**
 * Creates the online order and prepares its payment.
 *
 * Deliberately knows nothing about React: it returns what happened instead of
 * calling setters, so the desktop page and the mobile sheet share the risky
 * part — the guards, the request payload, the total, and the error parsing —
 * while each keeps its own modals. Before this existed the whole thing was
 * written twice and the two copies had already drifted.
 */
export async function confirmOrder(
  input: ConfirmOrderInput,
): Promise<ConfirmOrderResult> {
  const {
    branchStatus,
    branchId,
    addressId,
    cartToken,
    fedexShippingToken,
    formData,
    paymentMethod,
    selectedShipment,
    selectedFedexService,
    selectedCountry,
    isLoggedIn,
    giftCardCode,
  } = input;

  const giftCard = giftCardCode?.trim()
    ? normalizeGiftCardCode(giftCardCode)
    : null;

  // Every quote and sale is tied to a branch: the backend requires branchId
  // and would answer 400, so stop with something the shopper can act on.
  if (branchStatus === 'idle' || branchStatus === 'loading') {
    return {
      status: 'blocked',
      message: 'Verificando disponibilidad de la tienda. Espera un momento.',
    };
  }
  if (!branchId) {
    return {
      status: 'blocked',
      message:
        'No pudimos conectar con la tienda para confirmar tu pedido. Recarga la página e intenta de nuevo.',
    };
  }
  if (!addressId || (!cartToken && !fedexShippingToken)) {
    return {
      status: 'blocked',
      message:
        'Faltan datos de tu pedido. Recarga la página e intenta de nuevo.',
    };
  }

  // Caught before the order exists: a malformed code would only spend one of
  // the ten attempts per minute the backend allows this IP.
  if (giftCard?.kind === 'invalid') {
    return {
      status: 'blocked',
      message:
        'El código de la gift card no es válido. Revisa que esté completo (GC-XXXX-XXXX).',
    };
  }

  if (!FEATURE_FLAGS.WOMEN_ENABLED) {
    try {
      if (await checkForWomenItems(getCart().items)) {
        return {
          status: 'blocked',
          message:
            'La compra está temporalmente deshabilitada para prendas de categoría mujeres.',
        };
      }
    } catch {
      // A failed gender lookup must not block a legitimate purchase.
    }
  }

  const phone = `${formData.countryCode} ${formData.phone}`;

  try {
    const order = await createOrder({
      // The FedEx token replaces the cart token once a quote exists: it carries
      // the cart inside.
      items: fedexShippingToken || cartToken || '',
      branchId,
      name: formData.name,
      phone,
      email: formData.email,
      // With a gift card the order has to start on QR even when the customer
      // chose card: an order created as `card_online` can never have a gift
      // card applied, because Cybersource cannot un-sign a charge. The switch
      // to card happens in the payment step below, after the card is applied.
      payment_type:
        paymentMethod === 'card' && !giftCard ? 'card_online' : 'qr',
      selectedServiceType: selectedFedexService?.serviceType,
      billing: {
        ci: formData.billingCI,
        name: formData.billingName,
        phone,
        email: formData.email,
        complemento: formData.billingComplemento || undefined,
        codigoTipoDocumentoIdentidad: 1,
      },
      shipment: selectedShipment ? selectedShipment.id : undefined,
      address: addressId,
    });

    return preparePayment({
      orderId: order.id,
      paymentMethod,
      giftCardCode: giftCard?.value ?? null,
      billing: () =>
        buildCybersourceBilling({
          name: formData.name,
          email: formData.email,
          selectedCountry,
          detailedAddress: formData.detailedAddress,
          cityProvince: formData.cityProvince,
          departamento: formData.departamento,
          city: formData.city,
          streetNumber: formData.streetNumber,
          postalCode: formData.postalCode,
          isLoggedIn,
        }),
    });
  } catch (error) {
    console.error('Error creating order or preparing payment:', error);

    // Checked before anything else: a rejected session is not a problem with
    // the order, and retrying with the same token can never work.
    if (isSessionExpired(error)) return { status: 'session-expired' };

    const message = error instanceof Error ? error.message : '';

    // The reprice can pass and this call still fail: another customer may have
    // taken the last unit in between.
    const variantIds = parseInsufficientStockVariantIds(message);
    if (variantIds.length > 0) return { status: 'out-of-stock', variantIds };
    if (isInsufficientStockMessage(message)) {
      return { status: 'out-of-stock', variantIds: [] };
    }

    return {
      status: 'error',
      message: message || 'No se pudo crear la orden. Intenta de nuevo.',
    };
  }
}
