'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import NavBar from '@/components/nav/NavBar';
import Footer from '@/components/Footer';
import GoogleLoginButton from '@/components/GoogleLoginButton';
import GiftCardQRModal from '@/components/GiftCardQRModal';
import GiftCardCardPaymentModal from '@/components/GiftCardCardPaymentModal';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { selectClient } from '@/store/clientSlice';
import {
  selectBranchStatus,
  selectCanSellOnline,
  selectSelectedBranch,
} from '@/store/branchSlice';
import {
  isGuestEmail,
  isSessionExpired,
  requestGuestToken,
} from '@/shared/auth/guestSession';
import { completeLoginWithToken } from '@/services/sessionService';
import { AuthStorage } from '@/shared/storage/authStorage';
import { buildCybersourceBilling } from '@/utils/cybersourcePayment';
import {
  getGiftCardConfig,
  buyGiftCard,
  generateGiftCardQR,
  cancelGiftCard,
  isFreeAmountType,
  type GiftCardConfig,
  type GiftCard,
  type GiftCardType,
} from '@/services/giftCardService';
import { formatBs } from '@/shared/lib/formatCurrency';
import { normalizePhone } from '@/utils/phoneNumber';
import { BOLIVIA_STATE_CODES } from '@/constants/cybersource';
import {
  TIPOS_DOCUMENTO_IDENTIDAD,
  CODIGO_CI,
  aceptaComplemento,
  etiquetaNumeroDocumento,
} from '@/constants/tiposDocumentoIdentidad';
import GiftCardCatalog from './GiftCardCatalog';
import './GiftCardPage.css';
import GiftCardChosenSummary from './GiftCardChosenSummary';
import {
  GiftCardBackdrop,
  GiftCardCountdownStrip,
} from './GiftCardCountdownCover';
// Only the commented campaign screen below used this; its default export is
// still there, so restoring it is adding `GiftCardCountdownCover,` back.
// import GiftCardCountdownCover from './GiftCardCountdownCover';
import { useNow } from '@/hooks/useNow';
import { campaignPhaseAt } from '@/shared/config/giftCardCampaign';

/** Backend caps, enforced here so a long note is not a round trip to a 400. */
const MAX_RECIPIENT_NAME = 60;
const MAX_SENDER_NAME = 60;
const MAX_MESSAGE = 150;

const DEPARTAMENTOS = Object.keys(BOLIVIA_STATE_CODES).filter(
  (d) => d !== 'El Beni', // duplicate of "Beni" in the state-code table
);

type PaymentMethod = 'qr' | 'card_online';

interface FormState {
  /** Empty string = nothing picked yet; the backend requires a type. */
  typeId: string;
  /** Only meaningful for a free-amount type. */
  amount: string;
  paymentMethod: PaymentMethod;
  ci: string;
  /** SIAT code of the document in `ci`. 1 = CI, 5 = NIT, … */
  codigoTipoDocumentoIdentidad: number;
  /**
   * `null` means the customer has not touched it, so the account's own value
   * is shown instead. An empty string is a deliberate clearing and stays
   * empty — which is why this is not just `''`.
   */
  name: string | null;
  email: string | null;
  phone: string;
  complemento: string;
  // Optional personalisation: printed on the card image and in the email.
  recipientName: string;
  senderName: string;
  message: string;
  // Only collected for card: Cybersource needs a full billing address, the
  // same as the order checkout, even though the gift card itself does not.
  departamento: string;
  ciudad: string;
  direccion: string;
  codigoPostal: string;
}

const INITIAL_FORM: FormState = {
  typeId: '',
  amount: '',
  paymentMethod: 'qr',
  ci: '',
  codigoTipoDocumentoIdentidad: CODIGO_CI,
  name: null,
  email: null,
  phone: '',
  complemento: '',
  recipientName: '',
  senderName: '',
  message: '',
  departamento: 'Chuquisaca',
  ciudad: '',
  direccion: '',
  codigoPostal: '',
};

/**
 * Buys a gift card to use later in any physical store.
 *
 * Deliberately simpler than the order checkout: no address, no shipment, no
 * reprice. The one place complexity creeps back in is a card payment, which
 * signs with Cybersource and needs the same full billing shape the order
 * checkout collects — so those fields only appear once "Tarjeta" is chosen.
 */
export default function GiftCardsPurchasePage() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const client = useAppSelector(selectClient);
  const branchStatus = useAppSelector(selectBranchStatus);
  const canSellOnline = useAppSelector(selectCanSellOnline);
  const selectedBranch = useAppSelector(selectSelectedBranch);

  const [config, setConfig] = useState<GiftCardConfig | null>(null);
  const [configError, setConfigError] = useState('');
  const [isGuestLoading, setIsGuestLoading] = useState(false);

  /**
   * Two steps: choose a card, then fill in who is buying. Asking for a CI
   * before the customer has decided what they are buying put the cards below
   * the fold and the form above them.
   */
  const [step, setStep] = useState<'choose' | 'form'>('choose');
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [errors, setErrors] = useState<
    Partial<Record<keyof FormState, string>>
  >({});
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [pendingCard, setPendingCard] = useState<GiftCard | null>(null);
  const [qrImageBase64, setQrImageBase64] = useState('');
  const [qrExpiresAt, setQrExpiresAt] = useState('');
  const [showQRModal, setShowQRModal] = useState(false);
  const [showCardModal, setShowCardModal] = useState(false);

  const isGuestUser = isGuestEmail(client?.email);

  /**
   * Name and email, prefilled from the account.
   *
   * Derived rather than copied into state by an effect. The effect version
   * rendered once with empty fields and again with the values a tick later,
   * which is both a visible flicker and what the compiler warns about: a
   * value computable from what we already have does not need to be stored.
   *
   * A guest is skipped on purpose — the guest account carries a shared
   * placeholder email, not the buyer's.
   */
  const accountName = client && !isGuestUser ? (client.name ?? '') : '';
  const accountEmail = client && !isGuestUser ? (client.email ?? '') : '';
  const nameValue = form.name ?? accountName;
  const emailValue = form.email ?? accountEmail;

  // `null` on the server and on the very first client render, which is what
  // keeps hydration matching; the cover then shows with no countdown.
  const now = useNow();
  const phase = campaignPhaseAt(now);

  // Derived rather than stored: the config is the only source of truth for the
  // catalog, and a stored copy would go stale if it reloaded.
  const selectedType: GiftCardType | null =
    config?.types.find((t) => String(t.id) === form.typeId) ?? null;

  /**
   * Switching type clears the amount: carrying a figure typed for one type
   * over to another would silently send a number outside the new type's range,
   * or send one at all to a fixed type (a `400`).
   */
  const handleSelectType = (type: GiftCardType) => {
    // A free-amount type starts at its own minimum rather than empty: an
    // empty box reads as "you must work out a figure", when in fact the
    // minimum is a perfectly good answer and raising it is optional.
    const startingAmount =
      isFreeAmountType(type) && type.minAmount !== null
        ? String(Number(type.minAmount))
        : '';
    setForm((prev) => ({
      ...prev,
      typeId: String(type.id),
      amount: startingAmount,
    }));
    setErrors((prev) => ({ ...prev, typeId: undefined, amount: undefined }));
    setStep('form');
    // The form replaces the catalog, so without this the browser keeps the
    // scroll position it had and the customer lands mid-form.
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /** Back to the catalog, keeping the details already typed. */
  const handleChangeType = () => {
    setStep('choose');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    let mounted = true;
    getGiftCardConfig()
      .then((data) => {
        if (mounted) setConfig(data);
      })
      .catch((err) => {
        console.error('Error loading gift card config:', err);
        if (mounted) {
          setConfigError(
            'No pudimos cargar la información de las gift cards. Intenta de nuevo más tarde.',
          );
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleGuestContinue = async () => {
    setIsGuestLoading(true);
    try {
      AuthStorage.storeRedirectUrl(window.location.href);
      const token = await requestGuestToken();
      await completeLoginWithToken(token, dispatch);
    } catch (err) {
      console.error('Guest login error:', err);
      setConfigError('No pudimos continuar como invitado. Intenta de nuevo.');
    } finally {
      setIsGuestLoading(false);
    }
  };

  const updateField =
    (field: keyof FormState) =>
    (
      e: React.ChangeEvent<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >,
    ) => {
      setForm((prev) => ({ ...prev, [field]: e.target.value }));
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    };

  const validate = (): boolean => {
    const newErrors: Partial<Record<keyof FormState, string>> = {};

    // A fixed type carries its own figure, so `amount` is only validated — and
    // only sent — for a free-amount one.
    if (!selectedType) {
      newErrors.typeId = 'Elige una gift card';
    } else if (isFreeAmountType(selectedType)) {
      const amountNumber = Number(form.amount);
      const min = Number(selectedType.minAmount ?? 0);
      const max =
        selectedType.maxAmount === null ? null : Number(selectedType.maxAmount);

      if (!form.amount || Number.isNaN(amountNumber) || amountNumber <= 0) {
        newErrors.amount = 'Ingresa un monto válido';
      } else if (min > 0 && amountNumber < min) {
        newErrors.amount = `El monto mínimo es ${formatBs(min, 2)}`;
      } else if (max !== null && amountNumber > max) {
        newErrors.amount = `El monto máximo es ${formatBs(max, 2)}`;
      }
    }

    if (!form.ci.trim()) {
      newErrors.ci = `El ${etiquetaNumeroDocumento(
        form.codigoTipoDocumentoIdentidad,
      )} es obligatorio`;
    }
    if (!nameValue.trim()) newErrors.name = 'El nombre es obligatorio';

    if (isGuestUser && !emailValue.trim()) {
      newErrors.email = 'El correo es obligatorio para recibir el código';
    } else if (
      emailValue.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue.trim())
    ) {
      newErrors.email = 'Correo inválido';
    }

    // Required by the backend since 2026-12-15: the store sends the card over
    // WhatsApp to this number, and a missing or malformed one is a plain 400.
    const phone = normalizePhone(form.phone);
    if (!phone.ok) {
      newErrors.phone =
        phone.problem === 'empty'
          ? 'El celular es obligatorio'
          : phone.problem === 'not-mobile'
            ? 'Un celular boliviano tiene 8 dígitos y empieza con 6 o 7'
            : 'Revisa el número. Si es de otro país, escríbelo con el + y su código';
    }

    if (form.paymentMethod === 'card_online') {
      if (!form.ciudad.trim()) newErrors.ciudad = 'La ciudad es obligatoria';
      if (!form.direccion.trim())
        newErrors.direccion = 'La dirección es obligatoria';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const buildBilling = () => ({
    ci: form.ci.trim(),
    name: nameValue.trim(),
    codigoTipoDocumentoIdentidad: form.codigoTipoDocumentoIdentidad,
    email: emailValue.trim() || undefined,
    phone: form.phone.trim() || undefined,
    complemento: form.complemento.trim() || undefined,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    if (!selectedType) return;
    // Re-narrowed rather than trusted from `validate`: the union only yields a
    // value on the `ok` branch, and that is the point of it.
    const phone = normalizePhone(form.phone);
    if (!phone.ok) return;
    if (!selectedBranch) {
      setSubmitError(
        'No pudimos identificar la tienda. Recarga la página e intenta de nuevo.',
      );
      return;
    }

    setSubmitError('');
    setIsSubmitting(true);

    try {
      const giftCard = await buyGiftCard({
        typeId: selectedType.id,
        // Omitted entirely for a fixed type: sending it there is a 400.
        ...(isFreeAmountType(selectedType)
          ? { amount: Number(form.amount) }
          : {}),
        branchId: selectedBranch.id,
        payment_type: form.paymentMethod,
        billing: buildBilling(),
        email: emailValue.trim() || undefined,
        // Normalised, not raw: the backend stores `59170012345` and rejects
        // anything it cannot read that way.
        phone: phone.value,
        recipientName: form.recipientName.trim() || undefined,
        senderName: form.senderName.trim() || undefined,
        message: form.message.trim() || undefined,
      });

      setPendingCard(giftCard);

      if (form.paymentMethod === 'qr') {
        const qr = await generateGiftCardQR(giftCard.id);
        setQrImageBase64(qr.qr);
        setQrExpiresAt(qr.qrExpiresAt);
        setShowQRModal(true);
      } else {
        setShowCardModal(true);
      }
    } catch (error) {
      if (isSessionExpired(error)) {
        setSubmitError(
          isGuestUser
            ? 'Tu sesión de invitado expiró. Elige "Continuar sin iniciar sesión" de nuevo para seguir.'
            : 'Tu sesión expiró. Vuelve a iniciar sesión para continuar.',
        );
        if (!isGuestUser) AuthStorage.clearToken();
        return;
      }
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'No pudimos iniciar la compra. Intenta de nuevo.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQRPaid = (giftCard: GiftCard) => {
    setShowQRModal(false);
    router.push(`/w/gift-cards/confirmed?giftCardId=${giftCard.id}`);
  };

  /**
   * Backing out of a payment that never happened.
   *
   * The unpaid card is discarded rather than left behind: it would otherwise
   * sit in "Mis gift cards" forever as a `pending_payment` nobody can use.
   * Safe to do silently — the backend answers `409` and keeps the card active
   * if a payment did land in the meantime, so this can never throw away money.
   */
  const handleAbandonPayment = async () => {
    const card = pendingCard;
    setShowQRModal(false);
    setShowCardModal(false);
    setPendingCard(null);
    if (!card) return;

    try {
      await cancelGiftCard(card.id);
    } catch (err) {
      // A 409 here means it was paid after all; "Mis gift cards" will show it.
      console.error('Could not discard the unpaid gift card:', err);
    }
  };

  // ---- Campaign window ----

  /*
   * Guard for the commented campaign screen below — restore it with that.
   *
   * It is what kept someone who already started from being thrown out when
   * the window shut: the clock ticks every second, so without it a customer
   * holding the QR at 23:59:59 had the page replaced by "la venta terminó"
   * at 00:00:00, the modal unmounted and the payment lost mid-flight. The
   * backend takes the opposite view and says so — a gift card created inside
   * the season "se puede seguir pagando después de que termine […]: la venta
   * empezó a tiempo" (doc 18 §10.2).
   *
  const purchaseInProgress =
    pendingCard !== null || showQRModal || showCardModal || step === 'form';
  */

  /*
   * THE CHRISTMAS CAMPAIGN SCREEN — commented out, kept for reuse.
   *
   * This took over the whole page outside the campaign window: the banner
   * with the countdown before it opened, and "La venta de gift cards de
   * Navidad terminó" once it closed. With it off, the page always shows the
   * normal catalogue and the backend alone decides what is on sale, through
   * `giftCardsEnabled` and each type's own `saleStartDate`/`saleEndDate`.
   *
   * To bring it back: uncomment this block. The dates live in
   * shared/config/giftCardCampaign.ts and the banner in
   * GiftCardCountdownCover.tsx — both untouched, along with `phase`,
   * `purchaseInProgress` and the countdown strip below, which fall back to
   * showing nothing when there is no live campaign.
   *
   * Note `purchaseInProgress`: it is what kept a customer holding a QR at
   * 23:59:59 from having the page swapped out from under them at 00:00:00,
   * which the backend explicitly allows ("se puede seguir pagando después de
   * que termine", doc 18 §10.2). Any future campaign gate needs that guard.
   *
  if (phase !== 'open' && !purchaseInProgress) {
    return (
      <div
        className="gift-card-page bg-white"
        style={{ paddingTop: 'var(--nav-height, 60px)' }}
      >
        <NavBar dynamicTransparent={false} />
        <GiftCardCountdownCover phase={phase} now={now} />
        <Footer />
      </div>
    );
  }
  */

  // ---- Loading / blocked states ----

  if (branchStatus === 'idle' || branchStatus === 'loading') {
    return (
      <div className="gift-card-page bg-white">
        <NavBar dynamicTransparent={false} />
        <div
          className="flex items-center justify-center"
          style={{ minHeight: '60vh', color: '#6b7280' }}
        >
          Cargando...
        </div>
      </div>
    );
  }

  if (!canSellOnline) {
    return (
      <div className="gift-card-page bg-white">
        <NavBar dynamicTransparent={false} />
        <div
          className="flex items-center justify-center text-center"
          style={{ minHeight: '60vh', padding: '1.5rem' }}
        >
          <p style={{ color: '#6b7280', maxWidth: '28rem' }}>
            No pudimos conectar con la tienda para vender gift cards en este
            momento. Recarga la página e intenta de nuevo.
          </p>
        </div>
        <Footer />
      </div>
    );
  }

  if (configError) {
    return (
      <div className="gift-card-page bg-white">
        <NavBar dynamicTransparent={false} />
        <div
          className="flex items-center justify-center text-center"
          style={{ minHeight: '60vh', padding: '1.5rem' }}
        >
          <p style={{ color: '#6b7280', maxWidth: '28rem' }}>{configError}</p>
        </div>
        <Footer />
      </div>
    );
  }

  if (!config) {
    return (
      <div className="gift-card-page bg-white">
        <NavBar dynamicTransparent={false} />
        <div
          className="flex items-center justify-center"
          style={{ minHeight: '60vh', color: '#6b7280' }}
        >
          Cargando...
        </div>
      </div>
    );
  }

  // Enabled but with nothing to sell: the admin has not published a type for
  // the web yet. Hitting the form would only produce a 400 on `typeId`.
  if (!config.enabled || config.types.length === 0) {
    return (
      <div className="gift-card-page bg-white">
        <NavBar dynamicTransparent={false} />
        <div
          className="flex items-center justify-center text-center"
          style={{ minHeight: '60vh', padding: '1.5rem' }}
        >
          <div style={{ maxWidth: '28rem' }}>
            <h1
              className="font-bold text-gray-900"
              style={{ fontSize: '1.5rem', marginBottom: '0.75rem' }}
            >
              Gift cards no disponibles
            </h1>
            <p style={{ color: '#6b7280' }}>
              La venta de gift cards está temporalmente desactivada. Vuelve
              pronto.
            </p>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  // A guest `client` set by a previous checkout can still buy — only a
  // completely signed-out visitor needs this screen.
  if (!client) {
    return (
      <div className="gift-card-page bg-white">
        <NavBar dynamicTransparent={false} />
        <div
          className="flex flex-col items-center justify-center text-center"
          style={{ minHeight: '60vh', padding: '1.5rem', gap: '1rem' }}
        >
          <h1
            className="font-bold text-gray-900"
            style={{ fontSize: '1.5rem' }}
          >
            Comprar una gift card
          </h1>
          <p style={{ color: '#6b7280', maxWidth: '26rem' }}>
            Necesitas iniciar sesión para comprar una gift card
          </p>
          <GoogleLoginButton />
          <button
            type="button"
            onClick={handleGuestContinue}
            disabled={isGuestLoading}
            style={{
              background: 'none',
              border: 'none',
              color: '#2563eb',
              cursor: 'pointer',
              fontSize: '0.875rem',
              textDecoration: 'underline',
            }}
          >
            {isGuestLoading ? 'Cargando...' : 'Continuar sin iniciar sesión'}
          </button>
          {configError && (
            <p style={{ color: '#dc2626', fontSize: '0.875rem' }}>
              {configError}
            </p>
          )}
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div
      className="gift-card-page bg-white"
      style={{ paddingTop: 'var(--nav-height, 60px)' }}
    >
      <NavBar dynamicTransparent={false} />

      {/* Buying is open, so the art becomes the page's backdrop under a white
          veil and the gift cards sit on top of it. */}
      <GiftCardBackdrop />

      <div
        className="gift-card-page__content flex flex-col items-center"
        style={{ padding: '2rem 1rem' }}
      >
        {/* Above the card, not inside it: a dark strip sitting within the
            white panel read as an error banner. */}
        <GiftCardCountdownStrip phase={phase} now={now} />

        {/* Only reachable through `purchaseInProgress`: the window closed
            while this customer was still in it. Saying so beats letting them
            wonder why the countdown vanished. */}
        {phase !== 'open' && (
          <div className="gift-card-late-notice">
            La venta de gift cards de Navidad terminó, pero puedes completar
            esta compra.
          </div>
        )}

        {/* Step one: the whole range, on screen, before anything is asked. */}
        {step === 'choose' && (
          <GiftCardCatalog
            types={config.types}
            onBuy={handleSelectType}
            validityMonths={config.validityMonths}
          />
        )}

        {step === 'form' && (
          <form
            onSubmit={handleSubmit}
            className="gift-card-form"
            style={{ maxWidth: '48rem', width: '100%' }}
          >
            <h1
              className="font-bold text-gray-900"
              style={{ fontSize: '1.75rem', marginBottom: '1rem' }}
            >
              Completa tu compra
            </h1>

            {selectedType && (
              <GiftCardChosenSummary
                type={selectedType}
                onChange={handleChangeType}
                amount={form.amount}
                onAmountChange={(value) => {
                  setForm((prev) => ({ ...prev, amount: value }));
                  setErrors((prev) => ({ ...prev, amount: undefined }));
                }}
                amountError={errors.amount}
              />
            )}

            <div className="gift-card-form__grid">
              <div className="gift-card-form__main">
                {/* Optional, and kept visually quieter than the required fields: a
              buyer treating it as a gift fills these, everyone else skips
              past. The backend prints them on the card image and the email. */}
                <div style={{ marginBottom: '1.25rem' }}>
                  <p
                    style={{
                      fontSize: '0.875rem',
                      fontWeight: 600,
                      marginBottom: '0.125rem',
                    }}
                  >
                    ¿Es un regalo? (opcional)
                  </p>
                  <p
                    style={{
                      fontSize: '0.8rem',
                      color: '#6b7280',
                      marginBottom: '0.625rem',
                    }}
                  >
                    Se imprime en la tarjeta y en el correo.
                  </p>

                  <div
                    className="gift-card-form__pair"
                    style={{
                      marginBottom: '0.75rem',
                    }}
                  >
                    <div>
                      <label
                        style={{
                          display: 'block',
                          fontSize: '0.875rem',
                          fontWeight: 600,
                          marginBottom: '0.375rem',
                        }}
                      >
                        Para
                      </label>
                      <input
                        type="text"
                        value={form.recipientName}
                        onChange={updateField('recipientName')}
                        maxLength={MAX_RECIPIENT_NAME}
                        placeholder="María"
                        style={{
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          borderRadius: '0.5rem',
                          border: '1px solid #d1d5db',
                        }}
                      />
                    </div>
                    <div>
                      <label
                        style={{
                          display: 'block',
                          fontSize: '0.875rem',
                          fontWeight: 600,
                          marginBottom: '0.375rem',
                        }}
                      >
                        De parte de
                      </label>
                      <input
                        type="text"
                        value={form.senderName}
                        onChange={updateField('senderName')}
                        maxLength={MAX_SENDER_NAME}
                        placeholder="Juan"
                        style={{
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          borderRadius: '0.5rem',
                          border: '1px solid #d1d5db',
                        }}
                      />
                    </div>
                  </div>

                  <label
                    style={{
                      display: 'block',
                      fontSize: '0.875rem',
                      fontWeight: 600,
                      marginBottom: '0.375rem',
                    }}
                  >
                    Dedicale algunas palabras
                  </label>
                  <textarea
                    value={form.message}
                    onChange={updateField('message')}
                    maxLength={MAX_MESSAGE}
                    rows={3}
                    placeholder="Ej.: ¡Feliz Navidad, María! Que lo disfrutes mucho."
                    style={{
                      width: '100%',
                      padding: '0.625rem 0.75rem',
                      borderRadius: '0.5rem',
                      border: '1px solid #d1d5db',
                      resize: 'vertical',
                      fontFamily: 'inherit',
                    }}
                  />
                  <p
                    style={{
                      fontSize: '0.75rem',
                      color: '#9ca3af',
                      textAlign: 'right',
                      marginTop: '0.25rem',
                    }}
                  >
                    {form.message.length}/{MAX_MESSAGE}
                  </p>
                </div>

                <div style={{ marginBottom: '1.25rem' }}>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '0.875rem',
                      fontWeight: 600,
                      marginBottom: '0.375rem',
                    }}
                  >
                    Forma de pago
                  </label>
                  <div className="flex" style={{ gap: '0.75rem' }}>
                    {(['qr', 'card_online'] as PaymentMethod[]).map(
                      (method) => (
                        <button
                          key={method}
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              paymentMethod: method,
                            }))
                          }
                          style={{
                            flex: 1,
                            padding: '0.625rem',
                            borderRadius: '0.5rem',
                            border:
                              form.paymentMethod === method
                                ? '2px solid #111827'
                                : '1px solid #d1d5db',
                            background:
                              form.paymentMethod === method
                                ? '#111827'
                                : '#fff',
                            color:
                              form.paymentMethod === method
                                ? '#fff'
                                : '#111827',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          {method === 'qr' ? 'QR' : 'Tarjeta'}
                        </button>
                      ),
                    )}
                  </div>
                </div>

                <h2
                  className="font-semibold text-gray-900"
                  style={{
                    fontSize: '1rem',
                    marginTop: '0.5rem',
                    marginBottom: '0.25rem',
                  }}
                >
                  Datos de facturación
                </h2>
                <p
                  style={{
                    color: '#6b7280',
                    fontSize: '0.8125rem',
                    marginBottom: '0.75rem',
                  }}
                >
                  Con estos datos se emite la factura de tu gift card.
                </p>

                <div
                  className="gift-card-form__pair"
                  style={{ marginBottom: '0.75rem' }}
                >
                  <div>
                    <label
                      htmlFor="gift-card-doc-type"
                      style={{
                        display: 'block',
                        fontSize: '0.875rem',
                        fontWeight: 600,
                        marginBottom: '0.375rem',
                      }}
                    >
                      Tipo de documento
                    </label>
                    <select
                      id="gift-card-doc-type"
                      value={form.codigoTipoDocumentoIdentidad}
                      onChange={(e) => {
                        const codigo = Number(e.target.value);
                        setForm((prev) => ({
                          ...prev,
                          codigoTipoDocumentoIdentidad: codigo,
                          // The complement belongs to a CI and nothing else,
                          // so it is dropped rather than quietly sent with a
                          // passport.
                          complemento: aceptaComplemento(codigo)
                            ? prev.complemento
                            : '',
                        }));
                        setErrors((prev) => ({ ...prev, ci: undefined }));
                      }}
                      style={{
                        width: '100%',
                        padding: '0.625rem 0.75rem',
                        borderRadius: '0.5rem',
                        border: '1px solid #d1d5db',
                        background: '#fff',
                      }}
                    >
                      {TIPOS_DOCUMENTO_IDENTIDAD.map((tipo) => (
                        <option key={tipo.codigo} value={tipo.codigo}>
                          {tipo.sigla} - {tipo.nombre}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="gift-card-doc-number"
                      style={{
                        display: 'block',
                        fontSize: '0.875rem',
                        fontWeight: 600,
                        marginBottom: '0.375rem',
                      }}
                    >
                      Número de{' '}
                      {etiquetaNumeroDocumento(
                        form.codigoTipoDocumentoIdentidad,
                      )}
                    </label>
                    <input
                      id="gift-card-doc-number"
                      type="text"
                      value={form.ci}
                      onChange={updateField('ci')}
                      style={{
                        width: '100%',
                        padding: '0.625rem 0.75rem',
                        borderRadius: '0.5rem',
                        border: `1px solid ${errors.ci ? '#dc2626' : '#d1d5db'}`,
                      }}
                    />
                    {errors.ci && (
                      <p
                        style={{
                          color: '#dc2626',
                          fontSize: '0.8rem',
                          marginTop: '0.25rem',
                        }}
                      >
                        {errors.ci}
                      </p>
                    )}
                  </div>
                </div>

                {/* Right beside the document it belongs to, and only for a
                    CI - the SIN has no complement for any other type. */}
                {aceptaComplemento(form.codigoTipoDocumentoIdentidad) && (
                  <div style={{ marginBottom: '0.75rem' }}>
                    <label
                      htmlFor="gift-card-complemento"
                      style={{
                        display: 'block',
                        fontSize: '0.875rem',
                        fontWeight: 600,
                        marginBottom: '0.375rem',
                      }}
                    >
                      Complemento (opcional)
                    </label>
                    <input
                      id="gift-card-complemento"
                      type="text"
                      value={form.complemento}
                      onChange={updateField('complemento')}
                      placeholder="Solo si tu CI lo tiene"
                      style={{
                        width: '100%',
                        padding: '0.625rem 0.75rem',
                        borderRadius: '0.5rem',
                        border: '1px solid #d1d5db',
                      }}
                    />
                  </div>
                )}

                <div style={{ marginBottom: '0.75rem' }}>
                  <label
                    htmlFor="gift-card-billing-name"
                    style={{
                      display: 'block',
                      fontSize: '0.875rem',
                      fontWeight: 600,
                      marginBottom: '0.375rem',
                    }}
                  >
                    Nombre completo / Razón social
                  </label>
                  <input
                    id="gift-card-billing-name"
                    type="text"
                    value={nameValue}
                    onChange={updateField('name')}
                    style={{
                      width: '100%',
                      padding: '0.625rem 0.75rem',
                      borderRadius: '0.5rem',
                      border: `1px solid ${errors.name ? '#dc2626' : '#d1d5db'}`,
                    }}
                  />
                  {errors.name && (
                    <p
                      style={{
                        color: '#dc2626',
                        fontSize: '0.8rem',
                        marginTop: '0.25rem',
                      }}
                    >
                      {errors.name}
                    </p>
                  )}
                </div>

                <div style={{ marginBottom: '0.75rem' }}>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '0.875rem',
                      fontWeight: 600,
                      marginBottom: '0.375rem',
                    }}
                  >
                    Correo{' '}
                    {form.recipientName.trim()
                      ? '(a dónde enviamos la tarjeta)'
                      : isGuestUser
                        ? '(recibirás la tarjeta aquí)'
                        : ''}
                  </label>
                  <input
                    type="email"
                    value={emailValue}
                    onChange={updateField('email')}
                    style={{
                      width: '100%',
                      padding: '0.625rem 0.75rem',
                      borderRadius: '0.5rem',
                      border: `1px solid ${errors.email ? '#dc2626' : '#d1d5db'}`,
                    }}
                  />
                  {errors.email && (
                    <p
                      style={{
                        color: '#dc2626',
                        fontSize: '0.8rem',
                        marginTop: '0.25rem',
                      }}
                    >
                      {errors.email}
                    </p>
                  )}
                </div>

                <div
                  style={{
                    marginBottom:
                      form.paymentMethod === 'card_online'
                        ? '0.75rem'
                        : '1.5rem',
                  }}
                >
                  <div>
                    <label
                      style={{
                        display: 'block',
                        fontSize: '0.875rem',
                        fontWeight: 600,
                        marginBottom: '0.375rem',
                      }}
                    >
                      Celular
                    </label>
                    {/* The `+591` sits outside the input rather than inside its
                  value: typing over a prefix is the classic way these fields
                  get mangled. A number from another country is still accepted
                  — written with its own `+` — which is why the hint says so. */}
                    <div
                      className="flex items-center"
                      style={{
                        borderRadius: '0.5rem',
                        border: `1px solid ${errors.phone ? '#dc2626' : '#d1d5db'}`,
                        overflow: 'hidden',
                      }}
                    >
                      {/* Hidden once the customer starts with a `+`: two country
                    codes on screen at once is worse than none. */}
                      {!form.phone.trim().startsWith('+') && (
                        <span
                          aria-hidden="true"
                          style={{
                            padding: '0.625rem 0 0.625rem 0.75rem',
                            color: '#6b7280',
                            fontSize: '0.875rem',
                          }}
                        >
                          +591
                        </span>
                      )}
                      <input
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        value={form.phone}
                        onChange={updateField('phone')}
                        placeholder="70012345"
                        aria-label="Celular"
                        style={{
                          flex: 1,
                          padding: '0.625rem 0.75rem',
                          border: 'none',
                          outline: 'none',
                          background: 'transparent',
                        }}
                      />
                    </div>
                    {errors.phone ? (
                      <p
                        style={{
                          color: '#dc2626',
                          fontSize: '0.8rem',
                          marginTop: '0.25rem',
                        }}
                      >
                        {errors.phone}
                      </p>
                    ) : (
                      <p
                        style={{
                          color: '#6b7280',
                          fontSize: '0.8rem',
                          marginTop: '0.25rem',
                        }}
                      >
                        ¿De otro país? Escríbelo con el + y su código.
                      </p>
                    )}
                  </div>
                </div>

                {form.paymentMethod === 'card_online' && (
                  <div
                    style={{
                      padding: '1rem',
                      backgroundColor: '#f9fafb',
                      borderRadius: '0.5rem',
                      marginBottom: '1.5rem',
                    }}
                  >
                    <p
                      style={{
                        fontSize: '0.8rem',
                        color: '#6b7280',
                        marginBottom: '0.75rem',
                      }}
                    >
                      El pago con tarjeta necesita tu dirección de facturación.
                    </p>
                    <div style={{ marginBottom: '0.75rem' }}>
                      <label
                        style={{
                          display: 'block',
                          fontSize: '0.875rem',
                          fontWeight: 600,
                          marginBottom: '0.375rem',
                        }}
                      >
                        Departamento
                      </label>
                      <select
                        value={form.departamento}
                        onChange={updateField('departamento')}
                        style={{
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          borderRadius: '0.5rem',
                          border: '1px solid #d1d5db',
                          background: '#fff',
                        }}
                      >
                        {DEPARTAMENTOS.map((dep) => (
                          <option key={dep} value={dep}>
                            {dep}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div
                      className="gift-card-form__pair"
                      style={{
                        marginBottom: '0.75rem',
                      }}
                    >
                      <div>
                        <label
                          style={{
                            display: 'block',
                            fontSize: '0.875rem',
                            fontWeight: 600,
                            marginBottom: '0.375rem',
                          }}
                        >
                          Ciudad
                        </label>
                        <input
                          type="text"
                          value={form.ciudad}
                          onChange={updateField('ciudad')}
                          style={{
                            width: '100%',
                            padding: '0.625rem 0.75rem',
                            borderRadius: '0.5rem',
                            border: `1px solid ${
                              errors.ciudad ? '#dc2626' : '#d1d5db'
                            }`,
                          }}
                        />
                        {errors.ciudad && (
                          <p
                            style={{
                              color: '#dc2626',
                              fontSize: '0.8rem',
                              marginTop: '0.25rem',
                            }}
                          >
                            {errors.ciudad}
                          </p>
                        )}
                      </div>
                      <div>
                        <label
                          style={{
                            display: 'block',
                            fontSize: '0.875rem',
                            fontWeight: 600,
                            marginBottom: '0.375rem',
                          }}
                        >
                          Código postal (opcional)
                        </label>
                        <input
                          type="text"
                          value={form.codigoPostal}
                          onChange={updateField('codigoPostal')}
                          style={{
                            width: '100%',
                            padding: '0.625rem 0.75rem',
                            borderRadius: '0.5rem',
                            border: '1px solid #d1d5db',
                          }}
                        />
                      </div>
                    </div>
                    <div>
                      <label
                        style={{
                          display: 'block',
                          fontSize: '0.875rem',
                          fontWeight: 600,
                          marginBottom: '0.375rem',
                        }}
                      >
                        Dirección
                      </label>
                      <input
                        type="text"
                        value={form.direccion}
                        onChange={updateField('direccion')}
                        style={{
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          borderRadius: '0.5rem',
                          border: `1px solid ${
                            errors.direccion ? '#dc2626' : '#d1d5db'
                          }`,
                        }}
                      />
                      {errors.direccion && (
                        <p
                          style={{
                            color: '#dc2626',
                            fontSize: '0.8rem',
                            marginTop: '0.25rem',
                          }}
                        >
                          {errors.direccion}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {submitError && (
                  <p
                    style={{
                      color: '#dc2626',
                      fontSize: '0.875rem',
                      marginBottom: '1rem',
                    }}
                  >
                    {submitError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="bg-black text-white font-semibold rounded-lg hover:bg-gray-800 transition-colors"
                  style={{
                    width: '100%',
                    padding: '0.875rem',
                    cursor: isSubmitting ? 'default' : 'pointer',
                    opacity: isSubmitting ? 0.7 : 1,
                  }}
                >
                  {isSubmitting ? 'Procesando...' : 'Continuar'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      <div className="gift-card-page__content">
        <Footer />
      </div>

      {pendingCard && (
        <GiftCardQRModal
          isOpen={showQRModal}
          onClose={handleAbandonPayment}
          qrImageBase64={qrImageBase64}
          giftCardId={pendingCard.id}
          qrExpiresAt={qrExpiresAt}
          onPaid={handleQRPaid}
        />
      )}

      {pendingCard && (
        <GiftCardCardPaymentModal
          isOpen={showCardModal}
          giftCard={pendingCard}
          billing={buildCybersourceBilling({
            name: nameValue,
            email: emailValue,
            selectedCountry: 'Bolivia',
            detailedAddress: form.direccion,
            cityProvince: form.ciudad,
            departamento: form.departamento,
            city: form.ciudad,
            streetNumber: form.direccion,
            postalCode: form.codigoPostal,
            isLoggedIn: !!client && !isGuestUser,
          })}
          onCancel={handleAbandonPayment}
        />
      )}
    </div>
  );
}
