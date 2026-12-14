import { API_URL } from '@/shared/config/env';
import { apiFetch } from '@/shared/api/client';
import { getCart } from '@/shared/storage/cartStorage';
import { FEATURE_FLAGS } from '@/shared/config/features';
import type { CartItem } from '@/types/cart';
import type { ClientOrder } from '@/store/clientSlice';

interface CreateOrderRequest {
  items: string; // cart token
  // Branch the sale is taken from: stock is reserved there and the SIAT
  // invoice is issued by it. Must be the same one used to reprice/quote.
  branchId: number;
  name: string;
  phone: string;
  shipment?: number;
  address: number;
  // When using prepaid FedEx, send the selected service type
  selectedServiceType?: string;
  // Payment type: 'qr' or 'card_online'
  payment_type?: 'qr' | 'card_online';
  // Optional fields
  email?: string;
  billing?: {
    ci?: string;
    name?: string;
    phone?: string;
    email?: string;
    complemento?: string;
    codigoTipoDocumentoIdentidad?: number;
  };
}

interface CreateOrderResponse {
  id: number;
  // Add other fields as needed
}

interface GenerateQRResponse {
  qr: string; // base64 image string
  gloss?: string; // optional gloss field
}

/**
 * Self-service cancel of the customer's own order.
 *
 * Only works while the order is still `PENDING`: once paid the customer
 * cannot undo it alone and the backend answers `404` — the same `404` it
 * gives for an order that expired or belongs to someone else, deliberately,
 * so nothing leaks about which orders exist.
 *
 * The cancelled order then **disappears**: it stops coming back in `orders[]`
 * and its detail answers `404`. That is why the caller has to use this
 * response to show the result — re-reading it is not an option.
 */
export const cancelOrder = (orderId: number): Promise<ClientOrder> =>
  apiFetch<ClientOrder>(`web-page/customers/cancel/order/${orderId}`, {
    method: 'POST',
    auth: true,
    errorMessage: 'No pudimos cancelar el pedido',
  });

export interface UpdateOrderPaymentRequest {
  method: 'qr' | 'card_online';
  /**
   * Omitting this **removes** any gift card already applied: each call
   * replaces the whole payment rather than adding to it.
   *
   * `code` takes the code itself, the card's link, or its token — so a
   * customer arriving from their card's page never has to type anything.
   */
  giftCard?: { code: string; amount?: number };
}

export interface UpdateOrderPaymentResponse {
  id: number;
  status: string;
  /** Unchanged by the gift card: the invoice still goes out for the total. */
  totalPrice: string;
  shipment_price: string;
  giftCardApplied: string;
  /** The part of `giftCardApplied` that was bonus, for display only. */
  giftCardBonus: string;
  /** What is left to collect by each means; only one is ever non-zero. */
  qrPaid: string;
  cardPaid: string;
  payment_type: string;
  paymentMethods: string[];
  expiresAt: string;
  nextStep: 'qr' | 'card' | 'done';
  /**
   * QR codes this call voided at the bank because the amount changed. Stop
   * showing them — they will not be paid.
   */
  voidedQrIds: number[];
}

/**
 * Applies or removes a gift card and picks how the rest gets paid.
 *
 * **Only while the order is still on QR.** Choosing `card_online` is
 * one-way — Cybersource cannot un-sign a charge — so afterwards this answers
 * `409`. That is why the code has to be asked for *before* the customer moves
 * to card, and why an order created straight as `card_online` can never use a
 * gift card at all.
 */
export const updateOrderPayment = (
  orderId: number,
  body: UpdateOrderPaymentRequest,
): Promise<UpdateOrderPaymentResponse> =>
  apiFetch<UpdateOrderPaymentResponse>(`web-page/orders/${orderId}/payment`, {
    method: 'PUT',
    body,
    auth: true,
    errorMessage: 'No pudimos actualizar el pago',
  });

export const createOrder = (
  orderData: CreateOrderRequest,
): Promise<CreateOrderResponse> =>
  apiFetch<CreateOrderResponse>('web-page/orders/online', {
    method: 'POST',
    body: orderData,
    auth: true,
    errorMessage: 'No pudimos crear la orden',
  });

/**
 * Check if cart contains any women's clothing items
 * Fetches product details for each cart item to determine gender
 */
export const checkForWomenItems = async (
  cartItems: CartItem[],
): Promise<boolean> => {
  try {
    // Fetch product details for each cart item to check gender
    const genderChecks = await Promise.all(
      cartItems.map(async (item) => {
        try {
          const response = await fetch(
            `${API_URL}web-page/products/${item.productId}`,
          );
          if (!response.ok) return false;

          const product = await response.json();
          const gender = product?.subcategory?.category?.gender;

          // Return true if product is female/women
          return gender === 'female';
        } catch (error) {
          console.error('Error checking product gender:', error);
          return false;
        }
      }),
    );

    // Return true if any item is women's clothing
    return genderChecks.some((isWomen) => isWomen);
  } catch (error) {
    console.error('Error checking for women items:', error);
    return false;
  }
};

export const generateQR = async (
  orderId: number,
): Promise<GenerateQRResponse> => {
  if (!orderId) {
    throw new Error('orderId is required to generate QR');
  }
  // Check if women's section is disabled and cart contains women's items
  if (!FEATURE_FLAGS.WOMEN_ENABLED) {
    const cart = getCart();
    const hasWomenItems = await checkForWomenItems(cart.items);

    if (hasWomenItems) {
      throw new Error(
        'La generación de código QR está temporalmente deshabilitada para prendas de categoría mujeres.',
      );
    }
  }

  return apiFetch<GenerateQRResponse>('payments/generate-qr', {
    method: 'POST',
    body: { orderId },
    auth: true,
    errorMessage: 'No pudimos generar el QR',
  });
};
