# Pedido al backend — consultar una gift card antes de usarla

Para el equipo de backend. Lo pide la **web** (storefront), no el POS.

---

## El problema

Hoy, en el checkout web, el cliente escribe el código de su gift card y
**no pasa nada hasta que confirma el pedido**. En ese momento, de una sola
vez, se crea la orden, se aplica la tarjeta y se abre el QR.

Es decir: **el cliente no puede saber cuánto tiene su gift card sin
comprometerla**. Tiene que confirmar una compra real para enterarse del saldo.

Lo que queremos es lo normal en cualquier tienda: escribo el código, pulso
"Consultar", veo *"Esta gift card tiene Bs 300 disponibles"*, y recién
después decido y pago.

## Por qué no se puede hoy

Revisamos los endpoints de gift cards. Hay cuatro formas de llegar al saldo y
ninguna sirve para un cliente con solo el código en la mano:

| Endpoint | Roles | Por qué no sirve |
|---|---|---|
| `POST /gift-cards/lookup` | A, S, M, C | **Es exactamente lo que necesitamos** ("buscar por código: saldo y estado"), pero es de personal |
| `GET /web-page/gift-cards/:id` | customer / guest | Solo las tarjetas **que esa cuenta compró**, y por `id` |
| `GET /web-page/gift-cards/view/:token` | público | Necesita el **token del enlace**, que quien recibe el código escrito no tiene |
| `PUT /web-page/orders/:id/payment` | customer / guest | Sí devuelve lo aplicado, pero **exige una orden ya creada** y la aplica |

El `PUT` no sirve como consulta porque crear la orden antes de tiempo reserva
stock durante 10 minutos y bloquea el retroceso en el checkout.

---

## Lo que pedimos

Un endpoint de **solo lectura** que devuelva el saldo a partir del código,
para cliente o invitado.

```
POST /web-page/gift-cards/consultar          (customer / guest)
{ "code": "GC-7K3P-9QXM" }
```

`code` debería aceptar lo mismo que ya acepta `giftCard.code` en
`PUT /web-page/orders/:id/payment`: el código con o sin guiones ni espacios,
en mayúsculas o minúsculas, el enlace de la tarjeta pegado, o su token.

### Respuesta

```jsonc
{
  "valid": true,
  "code": "GC-7K3P-9QXM",     // normalizado, para mostrarlo bien escrito
  "available": "300.00",       // lo único que de verdad necesitamos
  "expiresAt": "2027-06-01T04:00:00.000Z",  // null = no vence
  "typeName": "Select"         // opcional, para decir "tu gift card Select"
}
```

**No queremos** en esta respuesta: el `id`, el correo, el celular, quién la
compró, los consumos, ni la factura. Solo lo que hace falta para mostrarle al
cliente qué puede gastar. Cuanto menos devuelva, menos sirve si alguien la
usa para otra cosa.

### Errores

Los mismos que ya usa el paso de pago, para que el front no invente textos:

| Respuesta | Cuándo |
|---|---|
| `400 Código de gift card inválido` | no existe, sin pagar, anulada o descartada — **el mismo mensaje para los cuatro casos**, igual que hoy |
| `409 La gift card está vencida` | |
| `409 La gift card no tiene saldo` | |
| `429 Demasiados intentos: espera un momento y vuelve a intentarlo` | |

---

## Seguridad

Esto es lo que más nos importa que revisen, porque **una gift card es al
portador**: quien sepa el código puede gastarla.

**El límite de intentos tiene que ser el mismo o más estricto que el del paso
de pago** — hoy 10 por minuto y 60 por hora por IP. Sin eso, este endpoint es
un oráculo para probar códigos a ciegas.

Para dimensionarlo: el código son 8 caracteres de un alfabeto de 31 (sin
`0`/`O` ni `1`/`I`/`L`), o sea unas 852.000 millones de combinaciones. Con 60
intentos por hora y por IP eso es inalcanzable por fuerza bruta desde una IP,
pero **conviene que lo confirmen ustedes**, que ven el tráfico real y saben si
el límite se aplica por IP, por sesión o por ambas.

Dos cosas más que pedimos a propósito:

- **El mensaje de error genérico.** Que "no existe" y "existe pero está
  anulada" respondan igual, como ya hace el paso de pago. Si se distinguen, el
  endpoint confirma qué códigos son reales.
- **Que no devuelva datos de la persona.** Ni correo, ni celular, ni nombre
  del comprador. Consultar un saldo no debería exponer a nadie.

---

## Lo que haríamos en la web

```
1. El cliente escribe el código en el resumen del pedido
2. Pulsa "Consultar"            → POST /web-page/gift-cards/consultar
3. Ve: "Gift card Select — Bs 300 disponibles"
       "Se descontarán Bs 300 de tus prendas. Quedarán Bs 180 por pagar."
4. Elige QR o tarjeta y confirma
5. Se crea la orden              → POST /web-page/orders/online
6. Se aplica la gift card        → PUT /web-page/orders/:id/payment
7. Paga lo que queda
```

Los pasos 5, 6 y 7 ya están hechos y no cambian. Lo único nuevo es el 2.

**Un detalle del cálculo**: la gift card no paga el envío, así que lo que
realmente se descuenta es `min(available, subtotal de prendas)`, no el saldo
completo. Eso lo podemos calcular nosotros con el `available` que nos
devuelvan — no hace falta que lo haga el endpoint. Solo lo decimos para que
quede claro que el número que mostramos no siempre es el saldo entero.

---

## Alternativa, si prefieren no abrir un endpoint nuevo

Nos vale igual **abrir `POST /gift-cards/lookup` a tokens de cliente e
invitado**, con una respuesta recortada para ellos (solo `available`,
`expiresAt`, `typeName`) y el límite de intentos aplicado. Es el mismo
trabajo visto de otra forma; elijan lo que les resulte más limpio.

Lo que **no** nos sirve es dejarlo como está: hoy la única manera de que un
cliente sepa cuánto tiene su gift card es comprometer una compra.
