import React, { useEffect, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { useRouter } from 'next/navigation';
import {
  FiChevronDown,
  FiChevronUp,
  FiShoppingCart,
  FiUser,
  FiMapPin,
  FiLogOut,
  FiCreditCard,
} from 'react-icons/fi';

import NavBarDialog from './NavBarDialog';
import GoogleLoginButton from '../GoogleLoginButton';
import {
  selectClient,
  logout,
  updateClientOrder,
  type ClientOrder,
} from '@/store/clientSlice';
import { cancelOrder } from '@/utils/orderService';
import { isGuestEmail } from '@/shared/auth/guestSession';
import { isApiStatus } from '@/shared/api/client';
import { normalizePlaceName } from '@/utils/addressService';
import { resolveOrderStatus } from '@/utils/orderStatus';
import {
  listGiftCards,
  cancelGiftCard,
  type GiftCard,
} from '@/services/giftCardService';
import GiftCardShareActions from '../GiftCardShareActions';
import { formatPhone } from '@/utils/phoneNumber';

const ProfileNavBarDialog: React.FC<{
  open: boolean;
  setOpen: (open: boolean) => void;
}> = ({ open, setOpen }) => {
  const client = useSelector(selectClient);
  const dispatch = useDispatch();
  const router = useRouter();
  const [expandedSection, setExpandedSection] = useState<string | null>(null);
  const [giftCards, setGiftCards] = useState<GiftCard[]>([]);
  const [giftCardsLoading, setGiftCardsLoading] = useState(false);
  const [giftCardsError, setGiftCardsError] = useState(false);
  const [giftCardsFetched, setGiftCardsFetched] = useState(false);
  const [discardingId, setDiscardingId] = useState<number | null>(null);
  const [discardError, setDiscardError] = useState('');
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null);
  const [cancellingId, setCancellingId] = useState<number | null>(null);
  const [cancelError, setCancelError] = useState('');

  const handleOrderClick = (orderId: string) => {
    setOpen(false); // Close the dialog first
    router.push(`/w/checkout/order-confirmed?orderId=${orderId}`);
  };

  const handleBuyGiftCard = () => {
    setOpen(false);
    router.push('/w/gift-cards');
  };

  // Gift cards live outside `customers/me`, so unlike orders/addresses they
  // need their own fetch — done once the account panel is actually open,
  // instead of on every app load for something most visits never look at.
  useEffect(() => {
    if (!open || !client || isGuestEmail(client.email) || giftCardsFetched) {
      return;
    }
    setGiftCardsLoading(true);
    listGiftCards(1, 10)
      .then((res) => setGiftCards(res.data))
      .catch((err) => {
        console.error('Error loading gift cards:', err);
        setGiftCardsError(true);
      })
      .finally(() => {
        setGiftCardsLoading(false);
        setGiftCardsFetched(true);
      });
  }, [open, client, giftCardsFetched]);

  /**
   * "Ya no la quiero" for a gift card that was never paid.
   *
   * Safe by design: the backend voids its QR first and answers `409` if a
   * payment already landed, leaving the card active — so this can never
   * destroy value the customer already paid for. The response is the updated
   * card, which replaces the row in place rather than re-fetching the list.
   */
  const handleDiscardGiftCard = async (id: number) => {
    setDiscardError('');
    setDiscardingId(id);
    try {
      const updated = await cancelGiftCard(id);
      setGiftCards((prev) =>
        prev.map((card) => (card.id === id ? updated : card)),
      );
    } catch (err) {
      console.error('Error discarding gift card:', err);
      setDiscardError(
        err instanceof Error
          ? err.message
          : 'No pudimos descartar la gift card.',
      );
    } finally {
      setDiscardingId(null);
    }
  };

  /**
   * Self-service cancel, only offered while the order is still payable.
   *
   * The response is written straight into the store because the order is
   * unreadable afterwards — `orders[]` drops it and its detail 404s, so
   * re-fetching to confirm is not possible. A `404` here means it stopped
   * being cancellable (paid or expired in the meantime), which is a different
   * message from a real failure.
   */
  const handleCancelOrder = async (id: number) => {
    setCancelError('');
    setCancellingId(id);
    try {
      const cancelled = await cancelOrder(id);
      dispatch(updateClientOrder(cancelled));
      setConfirmCancelId(null);
    } catch (err) {
      console.error('Error cancelling order:', err);
      setCancelError(
        isApiStatus(err, 404)
          ? 'Este pedido ya no se puede cancelar. Si ya lo pagaste, contáctanos.'
          : err instanceof Error
            ? err.message
            : 'No pudimos cancelar el pedido.',
      );
    } finally {
      setCancellingId(null);
    }
  };

  const handleLogout = () => {
    dispatch(logout());
    setOpen(false);
  };

  // Get orders and addresses from authenticated user - with safe fallbacks
  const orders: ClientOrder[] =
    client?.orders && Array.isArray(client.orders) ? client.orders : [];
  const savedAddresses =
    client?.address && Array.isArray(client.address) ? client.address : [];

  // If user is not logged in or is a guest account, show only Google login button
  const isGuest = isGuestEmail(client?.email);
  if (!client || isGuest) {
    return (
      <NavBarDialog open={open} setOpen={setOpen}>
        <div
          className="flex items-center justify-center h-[70vh] bg-white"
          style={{
            padding: '24px',
          }}
        >
          <GoogleLoginButton />
        </div>
      </NavBarDialog>
    );
  }

  // Helper function to get status label
  const getOrderStatusLabel = (status: ClientOrder['status']): string => {
    switch (status) {
      case 'expired':
        return 'Cancelado por falta de pago';
      case 'pending':
        return 'Pendiente de pago';
      case 'paid':
        return 'Pagada - En preparación para envío';
      case 'sent':
        return 'Enviado';
      case 'cancelled':
        return 'Cancelado';
      default:
        return status;
    }
  };

  // Helper function to get status color
  const getOrderStatusColor = (status: ClientOrder['status']): string => {
    switch (status) {
      case 'expired':
        return '#ef4444'; // red
      case 'pending':
        return '#f59e0b'; // amber
      case 'paid':
        return '#3b82f6'; // blue
      case 'sent':
        return '#10b981'; // green
      case 'cancelled':
        return '#6b7280'; // gray
      default:
        return '#6b7280'; // gray
    }
  };

  const toggleSection = (section: string) => {
    setExpandedSection(expandedSection === section ? null : section);
  };

  const ExpandableCard: React.FC<{
    title: string;
    icon: React.ReactNode;
    sectionKey: string;
    children: React.ReactNode;
  }> = ({ title, icon, sectionKey, children }) => {
    const isExpanded = expandedSection === sectionKey;

    return (
      <div className="w-full">
        <button
          className="w-full flex items-center text-left hover:bg-gray-50 transition-colors"
          style={{
            padding: '20px 24px',
            justifyContent: 'space-between',
            cursor: 'pointer',
          }}
          onClick={() => toggleSection(sectionKey)}
        >
          <div className="flex items-center" style={{ gap: '16px' }}>
            <div className="text-black">{icon}</div>
            <span className="text-black font-medium text-base">{title}</span>
          </div>
          <div className="text-gray-400">
            {isExpanded ? (
              <FiChevronUp size={20} />
            ) : (
              <FiChevronDown size={20} />
            )}
          </div>
        </button>
        {isExpanded && (
          <div
            className="bg-gray-50"
            style={{
              paddingLeft: '24px',
              paddingRight: '24px',
              paddingBottom: '20px',
            }}
          >
            {children}
          </div>
        )}
      </div>
    );
  };

  return (
    <NavBarDialog open={open} setOpen={setOpen}>
      <div
        className="flex flex-col h-[70vh] bg-white"
        style={{
          paddingTop: '24px',
        }}
      >
        {/* Header */}
        <div
          className="border-b border-gray-200"
          style={{
            paddingLeft: '24px',
            paddingRight: '24px',
            paddingBottom: '24px',
            marginBottom: '8px',
          }}
        >
          <h1
            className="text-black font-bold"
            style={{
              fontSize: '28px',
              marginBottom: '4px',
            }}
          >
            Hi {client ? client.name : 'Usuario'}
          </h1>
          <p
            className="text-blue-600"
            style={{
              fontSize: '14px',
            }}
          >
            {client ? client.email : 'info@alvaroz.in'}
          </p>
        </div>

        {/* Expandable sections */}
        <div className="flex-1 overflow-y-auto">
          {/* Mis compras */}
          <ExpandableCard
            title="Mis compras"
            icon={<FiShoppingCart size={24} />}
            sectionKey="purchases"
          >
            <div style={{ paddingTop: '16px' }}>
              {orders.length > 0 ? (
                orders.map((order) => {
                  const status = resolveOrderStatus(
                    order.status,
                    order.expiresAt,
                  );
                  // The detail page refuses expired orders and bounces home,
                  // so don't offer a click that goes nowhere.
                  const canOpen = status !== 'expired';
                  // Self-service cancel only exists while the order is still
                  // payable; the backend 404s on anything else.
                  const canCancel = status === 'pending';
                  const isConfirming = confirmCancelId === order.id;
                  return (
                    <div key={order.id} style={{ marginBottom: '16px' }}>
                      <button
                        disabled={!canOpen}
                        className={
                          canOpen
                            ? 'flex items-center w-full text-left hover:bg-gray-100 transition-colors'
                            : 'flex items-center w-full text-left'
                        }
                        style={{
                          gap: '12px',
                          padding: '8px',
                          borderRadius: '4px',
                          border: 'none',
                          background: 'transparent',
                          cursor: canOpen ? 'pointer' : 'default',
                        }}
                        onClick={
                          canOpen
                            ? () => handleOrderClick(order.id.toString())
                            : undefined
                        }
                      >
                        <FiShoppingCart size={18} className="text-gray-400" />
                        <div className="flex-1">
                          <p className="text-black font-medium text-sm">
                            N° de pedido: {order.inherited_id ?? order.id}
                          </p>
                          {order.createdAt && (
                            <p
                              className="text-gray-500"
                              style={{
                                fontSize: '12px',
                                marginTop: '2px',
                              }}
                            >
                              {new Date(order.createdAt).toLocaleDateString(
                                'es-ES',
                              )}
                            </p>
                          )}
                          <p
                            style={{
                              fontSize: '12px',
                              marginTop: '4px',
                              color: getOrderStatusColor(status),
                              fontWeight: '500',
                            }}
                          >
                            {getOrderStatusLabel(status)}
                          </p>
                        </div>
                      </button>

                      {canCancel &&
                        (isConfirming ? (
                          <div
                            style={{ paddingLeft: '38px', marginTop: '4px' }}
                          >
                            <p
                              className="text-gray-600"
                              style={{ fontSize: '12px', marginBottom: '6px' }}
                            >
                              ¿Cancelar este pedido? No se puede deshacer.
                            </p>
                            <div
                              className="flex items-center"
                              style={{ gap: '12px' }}
                            >
                              <button
                                type="button"
                                onClick={() => handleCancelOrder(order.id)}
                                disabled={cancellingId === order.id}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  color: '#dc2626',
                                  cursor: 'pointer',
                                  fontSize: '12px',
                                  padding: 0,
                                  fontWeight: 600,
                                }}
                              >
                                {cancellingId === order.id
                                  ? 'Cancelando...'
                                  : 'Sí, cancelar'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmCancelId(null)}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  color: '#6b7280',
                                  cursor: 'pointer',
                                  fontSize: '12px',
                                  padding: 0,
                                }}
                              >
                                No
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelError('');
                              setConfirmCancelId(order.id);
                            }}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: '#dc2626',
                              cursor: 'pointer',
                              fontSize: '12px',
                              padding: 0,
                              marginLeft: '38px',
                              marginTop: '2px',
                              textDecoration: 'underline',
                            }}
                          >
                            Cancelar pedido
                          </button>
                        ))}
                    </div>
                  );
                })
              ) : (
                <p
                  className="text-gray-500"
                  style={{
                    fontSize: '14px',
                  }}
                >
                  No hay órdenes disponibles
                </p>
              )}
              {cancelError && (
                <p
                  style={{
                    color: '#dc2626',
                    fontSize: '12px',
                    marginTop: '4px',
                  }}
                >
                  {cancelError}
                </p>
              )}
            </div>
          </ExpandableCard>

          {/* Mis gift cards */}
          <ExpandableCard
            title="Mis gift cards"
            icon={<FiCreditCard size={24} />}
            sectionKey="giftcards"
          >
            <div style={{ paddingTop: '16px' }}>
              {giftCardsLoading ? (
                <p className="text-gray-500" style={{ fontSize: '14px' }}>
                  Cargando...
                </p>
              ) : giftCardsError ? (
                <p className="text-gray-500" style={{ fontSize: '14px' }}>
                  No pudimos cargar tus gift cards.
                </p>
              ) : giftCards.length > 0 ? (
                giftCards.map((giftCard) => {
                  const label =
                    giftCard.status === 'active'
                      ? giftCard.expired
                        ? 'Vencida'
                        : 'Activa'
                      : giftCard.status === 'pending_payment'
                        ? 'Pendiente de pago'
                        : giftCard.status === 'voided'
                          ? 'Anulada'
                          : 'Cancelada';
                  const color =
                    giftCard.status === 'active'
                      ? giftCard.expired
                        ? '#6b7280'
                        : '#10b981'
                      : giftCard.status === 'pending_payment'
                        ? '#f59e0b'
                        : '#ef4444';
                  return (
                    <div
                      key={giftCard.id}
                      className="flex items-center"
                      style={{
                        gap: '12px',
                        marginBottom: '16px',
                        padding: '8px',
                      }}
                    >
                      <FiCreditCard size={18} className="text-gray-400" />
                      <div className="flex-1">
                        <p className="text-black font-medium text-sm">
                          {giftCard.code ?? `Gift card #${giftCard.id}`}
                        </p>
                        {giftCard.typeName && (
                          <p
                            className="text-gray-500"
                            style={{ fontSize: '12px', marginTop: '2px' }}
                          >
                            {giftCard.typeName}
                          </p>
                        )}
                        <p
                          className="text-gray-500"
                          style={{ fontSize: '12px', marginTop: '2px' }}
                        >
                          {/* `value`, not `amount`: with a bonus the card is
                              worth more than what was charged, and the balance
                              comes out of `value`. */}
                          Bs. {giftCard.value}
                          {giftCard.status === 'active' &&
                            ` · saldo Bs. ${giftCard.available}`}
                        </p>
                        {Number(giftCard.bonusAmount) > 0 && (
                          <p
                            style={{
                              fontSize: '12px',
                              marginTop: '2px',
                              color: 'var(--color-primary)',
                              fontWeight: 500,
                            }}
                          >
                            Incluye Bs. {giftCard.bonusAmount} de regalo
                          </p>
                        )}
                        <p
                          style={{
                            fontSize: '12px',
                            marginTop: '4px',
                            color,
                            fontWeight: 500,
                          }}
                        >
                          {label}
                        </p>
                        {giftCard.phone && (
                          <p
                            className="text-gray-500"
                            style={{ fontSize: '12px', marginTop: '2px' }}
                          >
                            {/* The number the store uses to send the card over
                                WhatsApp — shown so a wrong one gets noticed. */}
                            Enviada al {formatPhone(giftCard.phone)}
                          </p>
                        )}
                        <GiftCardShareActions
                          shareUrl={giftCard.shareUrl}
                          recipientName={giftCard.recipientName}
                          senderName={giftCard.senderName}
                          // An expired card still opens (it shows as expired),
                          // but there is nothing to pass on any more.
                          hidden={giftCard.status !== 'active'}
                          compact
                        />
                        {giftCard.canCancel && (
                          <button
                            type="button"
                            onClick={() => handleDiscardGiftCard(giftCard.id)}
                            disabled={discardingId === giftCard.id}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: '#dc2626',
                              cursor:
                                discardingId === giftCard.id
                                  ? 'default'
                                  : 'pointer',
                              fontSize: '12px',
                              padding: 0,
                              marginTop: '6px',
                              textDecoration: 'underline',
                            }}
                          >
                            {discardingId === giftCard.id
                              ? 'Descartando...'
                              : 'Descartar'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="text-gray-500" style={{ fontSize: '14px' }}>
                  No tienes gift cards todavía
                </p>
              )}
              {discardError && (
                <p
                  style={{
                    color: '#dc2626',
                    fontSize: '12px',
                    marginBottom: '8px',
                  }}
                >
                  {discardError}
                </p>
              )}
              <button
                type="button"
                onClick={handleBuyGiftCard}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#2563eb',
                  cursor: 'pointer',
                  fontSize: '13px',
                  padding: 0,
                  marginTop: '4px',
                }}
              >
                Comprar una gift card →
              </button>
            </div>
          </ExpandableCard>

          {/* Personal details */}
          <ExpandableCard
            title="Datos personales"
            icon={<FiUser size={24} />}
            sectionKey="personal"
          >
            <div style={{ paddingTop: '16px' }}>
              {client ? (
                <>
                  <div style={{ marginBottom: '12px' }}>
                    <p
                      className="text-gray-600 font-medium"
                      style={{ fontSize: '12px' }}
                    >
                      Nombre
                    </p>
                    <p
                      className="text-black"
                      style={{
                        fontSize: '14px',
                        marginTop: '2px',
                      }}
                    >
                      {client.name}
                    </p>
                  </div>
                  {client.phone && (
                    <div style={{ marginBottom: '12px' }}>
                      <p
                        className="text-gray-600 font-medium"
                        style={{ fontSize: '12px' }}
                      >
                        Teléfono
                      </p>
                      <p
                        className="text-black"
                        style={{
                          fontSize: '14px',
                          marginTop: '2px',
                        }}
                      >
                        {client.phone}
                      </p>
                    </div>
                  )}
                  <div style={{ marginBottom: '12px' }}>
                    <p
                      className="text-gray-600 font-medium"
                      style={{ fontSize: '12px' }}
                    >
                      Email
                    </p>
                    <p
                      className="text-black"
                      style={{
                        fontSize: '14px',
                        marginTop: '2px',
                      }}
                    >
                      {client.email}
                    </p>
                  </div>
                </>
              ) : (
                <p
                  className="text-gray-500"
                  style={{
                    fontSize: '14px',
                  }}
                >
                  No hay datos personales disponibles
                </p>
              )}
            </div>
          </ExpandableCard>

          {/* Saved addresses */}
          <ExpandableCard
            title="Direcciones guardadas"
            icon={<FiMapPin size={24} />}
            sectionKey="addresses"
          >
            <div style={{ paddingTop: '16px' }}>
              {savedAddresses.length > 0 ? (
                savedAddresses.map((address, index) => (
                  <div
                    key={address.id}
                    className="flex items-center"
                    style={{
                      gap: '12px',
                      marginBottom: '16px',
                    }}
                  >
                    <FiMapPin size={18} className="text-gray-400" />
                    <div className="flex-1">
                      <p className="text-black font-medium text-sm">
                        {address.address}
                      </p>
                      <p
                        className="text-gray-500"
                        style={{
                          fontSize: '12px',
                          marginTop: '2px',
                        }}
                      >
                        {address.city}, {address.country}
                      </p>
                      {address.place && (
                        <p
                          className="text-gray-500"
                          style={{
                            fontSize: '12px',
                            marginTop: '2px',
                          }}
                        >
                          {normalizePlaceName(address.place.place)}
                        </p>
                      )}
                      {address.postal_code && (
                        <p
                          className="text-gray-500"
                          style={{
                            fontSize: '12px',
                            marginTop: '2px',
                          }}
                        >
                          CP: {address.postal_code}
                        </p>
                      )}
                      {index === 0 && (
                        <span
                          className="inline-block bg-blue-100 text-blue-800 rounded-full"
                          style={{
                            fontSize: '10px',
                            padding: '2px 8px',
                            marginTop: '4px',
                          }}
                        >
                          Predeterminada
                        </span>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <p
                  className="text-gray-500"
                  style={{
                    fontSize: '14px',
                  }}
                >
                  No hay direcciones guardadas
                </p>
              )}
            </div>
          </ExpandableCard>
        </div>

        {/* Fixed bottom logout button */}
        <div
          className="border-t border-gray-200 bg-white"
          style={{
            padding: '16px 24px',
            position: 'sticky',
            bottom: 0,
          }}
        >
          <button
            className="w-full flex items-center text-left hover:bg-gray-50 transition-colors"
            style={{
              padding: '12px 16px',
              borderRadius: '8px',
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              gap: '12px',
            }}
            onClick={handleLogout}
          >
            <FiLogOut size={20} className="text-gray-600" />
            <span className="text-gray-800 font-medium">Cerrar sesión</span>
          </button>
        </div>
      </div>
    </NavBarDialog>
  );
};

export default ProfileNavBarDialog;
