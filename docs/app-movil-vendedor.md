# App móvil para vendedores — especificación de endpoints

Documento para implementar una app móvil de **uso interno del personal de
tienda**. No es la web pública: usa los endpoints de staff, que exigen token y
rol.

Verificado contra el Swagger en vivo de `api.moneroget.com` el **20/11/2026**.
Fuente de verdad: `GET /api/docs` (y `GET /api/docs-json` para el JSON).

---

## 1. Para qué sirve la app

Un cliente entra a la tienda y pregunta: *"esta polera, ¿la tienen en azul?"* o
*"¿tienen la M?"*. Hoy el vendedor no tiene cómo responder sin ir a buscar.

La app responde tres preguntas, en este orden:

1. **¿Qué prenda es?** → buscador (por nombre, color, talla, SKU o escaneando
   un código).
2. **¿Qué tengo de esta prenda?** → todos los colores y tallas, con stock.
3. **¿Dónde está lo que no tengo acá?** → stock de esa talla/color **en las
   otras sucursales**, separando piso y depósito.

El punto 3 es el que justifica la app, y el backend ya lo soporta: hay un
endpoint hecho exactamente para eso.

---

## 2. Convenciones base

- **Prefijo global**: todas las rutas van bajo `/api`.
  Ej: `POST /api/auth/login`.
- **Auth**: header `Authorization: Bearer <token>` en todo lo que no diga
  "público".
- **Validación estricta**: el backend usa `whitelist: true` +
  `forbidNonWhitelisted: true`. **Si mandás un campo que el DTO no declara, la
  request entera falla con `400`.** No mandes campos "por las dudas".
- **Paginación**: los endpoints paginados responden
  `{ data: T[], meta: { total, page, lastPage, limit, offset, hasNextPage, hasPreviousPage } }`,
  y se piden con `?limit=10&page=1&search=texto`.
- **Errores**: formato Nest estándar `{ statusCode, message, error }`. El campo
  `message` trae el texto útil, muchas veces en español y listo para mostrar.

---

## 3. Autenticación y roles

### Login

```
POST /auth/login          (público)
{ "email": "...", "password": "..." }

→ 200 {
    "email": "...",
    "name": "...",
    "rol": "admin" | "supervisor" | "manager" | "cashier",
    "branch": { ... },     // la sucursal fija del usuario (manager/cashier)
    "token": "<jwt>"
  }
```

### ⚠️ Sesión única — esto va a morder

Cada login genera un `sessionId` nuevo y lo graba en el usuario. **Un login
posterior desde otro dispositivo invalida el token anterior de inmediato.** El
JWT viejo sigue siendo válido criptográficamente, pero el backend compara el
`sessionId` en cada request y lo rechaza.

Consecuencias para la app:

- Si el vendedor entra desde la web del panel, **la app se desloguea**.
- Hay que manejar el `401` en **todas** las llamadas: limpiar el token local y
  mandar al login. No hay refresh token — es iniciar sesión de nuevo.
- No cierres sesión ante cualquier error: **solo ante `401`**. Un corte de red
  o un `500` no deben sacar al vendedor de la app en medio de una venta.

### Cómo se resuelve la sucursal (`@GetBranchId()`)

| Rol | Sucursal |
|---|---|
| `manager`, `cashier` | **fija**, la del usuario. Mandar `?branchId=` no sirve: se ignora o da error |
| `admin`, `supervisor` | **ninguna fija**: tienen que mandar `?branchId=` en los endpoints que lo piden, o responden `403` |

La app tiene que leer `rol` del login y decidir: si es admin/supervisor,
mostrar un selector de sucursal al entrar y pasar ese `branchId` en todas las
consultas.

**La excepción importante**: `GET /variants/branch-stock/...` **no** fuerza la
sucursal del usuario. Un `cashier` puede consultar el stock de cualquier
tienda. Eso es justamente lo que hace posible esta app.

---

## 4. Pantalla por pantalla

### 4.1 Buscador

```
GET /variants/products?search=polera&branchId=4&page=1&limit=10
                                                (A, S, M, C)
```

Devuelve **productos** paginados, cada uno con **todos** sus colores y, dentro
de cada color, todas sus tallas con stock.

Existe un hermano, `GET /variants`, que pagina **por color** en vez de por
producto (un producto con 4 colores ocupa 4 lugares). Para un buscador de
vendedor conviene `/variants/products`: el cliente pregunta por una prenda, no
por un color.

| | `GET /variants` | `GET /variants/products` |
|---|---|---|
| Cada item | un color de un producto | un producto con todos sus colores |
| `search` busca en | producto, color, talla, SKU | producto, **subcategoría, categoría**, color, talla, SKU |
| Uso pensado | POS | inventario por producto ← **usar este** |

#### 🎯 Escaneo de código — ya está soportado

Los dos buscadores aceptan el formato especial **`<qr>id</qr>`** en `search`.
Si la app escanea el código de una etiqueta y manda `search=<qr>1234</qr>`:

- `/variants/products` devuelve el **producto completo** (todos sus colores y
  tallas), y hay que **resaltar la variante escaneada**.
- `/variants` devuelve solo ese color y solo esa variante.

Esto es ideal para el flujo real: el vendedor escanea la prenda que el cliente
tiene en la mano y la app le muestra de una qué más hay de ese modelo.

### 4.2 Detalle del producto

Con la respuesta del buscador ya tenés colores y tallas. Si necesitás una
variante suelta:

```
GET /variants/:id?branchId=      (A, S, M, C)  → detalle con stock
GET /variants/stock/:id?branchId= (A, S, M, C) → solo el número vendible
```

**Las tallas ya vienen ordenadas** por el backend: `XXS, XS, S, M, L, XL, XXL,
XXXL`, después las numéricas (`36, 38, 40…`), y cualquier otra al final. No las
reordenes en la app.

Cada variante trae `sku`, único, con formato
`{CÓDIGO PRODUCTO}-{COLOR}-{TALLA}` (ej. `PAN1-AZUM-36`).

### 4.3 ⭐ Stock en las otras sucursales — el corazón de la app

```
GET /variants/branch-stock/:variantId?branchId=          (A, S, M, C)
GET /variants/branch-stock/product-color/:id?branchId=   (A, S, M, C)
```

- El primero: **una talla concreta** en todas las tiendas.
- El segundo: **todas las tallas de un color** en todas las tiendas. Para la
  pantalla "¿qué hay de esta polera azul?", este es el que querés: una sola
  llamada trae la matriz completa talla × sucursal.
- `?branchId=` es **opcional**: sin él, trae todas las tiendas; con él, solo
  esa (array de un elemento, o `[]` si no es una tienda activa).

Devuelve **una fila por tienda activa, incluida la propia**, con:

| Campo | Qué es |
|---|---|
| `salesFloor` | en el piso de venta |
| `warehouse` | en el **depósito de esa tienda** (la trastienda) |
| `reserved` | apartado por ventas en curso en el piso |
| `heldForRequests` | apartado por pedidos de otras tiendas |
| `availableToRequest` | lo que **se le puede pedir** a esa tienda ← el número accionable |
| `inTransit` | en camino hacia esa tienda |
| `pendingReplenishment` | esa tienda ya pidió reposición a la bodega y no la atendieron |

El doc del backend lo dice explícito: *"Es lo que usa el POS para buscar en
otras sucursales"*. O sea que está probado en producción.

**Para el vendedor, el número que importa es `availableToRequest`.** Los otros
son contexto; ese es el que determina si puede prometerle algo al cliente.

---

## 5. Las bodegas — leé esto con cuidado

"Bodega" significa dos cosas distintas en este sistema, y confundirlas lleva a
prometer stock que no existe:

### a) El depósito de cada tienda → **sí**, viene en `branch-stock`

Es la trastienda de la sucursal. Viene en el campo `warehouse` de cada fila.
La web vende de piso + depósito; el POS vende **solo del piso**. Por eso la web
puede mostrar más stock que el sistema de la tienda: no es un bug.

### b) La bodega principal (almacén central) → **no** viene en `branch-stock`

El endpoint devuelve *"una fila por tienda activa, **sin la bodega**"*.

Para verla hay que pedirla aparte, en el campo **`centralWarehouseStock`** de
`GET /variants/:id` o `GET /variants?branchId=`. Con `?branchId=X`,
`centralWarehouseStock` sigue mostrando la bodega principal (cuánto queda por
despachar) — **no lo sumes al stock de X**.

Si la app quiere mostrar "y en bodega central hay N", son dos llamadas:
`branch-stock` para las tiendas + `/variants/:id` para la central.

### c) Campos que NO son stock disponible

No los sumes al mostrar "disponible":

- `heldInWarehouse`: del depósito, lo apartado por QR sin pagar y ventas web en
  curso.
- `pendingDispatchWarehouse` / `pendingDispatchSalesFloor`: pedidos de otras
  tiendas que esta debe despachar. Ya descontados, pero **físicamente todavía
  en el local** — un vendedor que los vea en la estantería va a creer que
  puede venderlos.
- `pendingShipmentWarehouse` / `pendingShipmentSalesFloor`: ventas web pagadas
  sin enviar.

Regla general del backend: **`availableStock` ya viene neto**. No asumas que es
"todo lo que hay físicamente".

---

## 6. Referencia de endpoints (verificada)

Todos exigen `Authorization: Bearer <token>`, salvo donde dice público.
Roles: **A**=admin, **S**=supervisor, **M**=manager, **C**=cashier.

| Método | Ruta | Roles | Query params |
|---|---|---|---|
| POST | `/auth/login` | público | — |
| GET | `/variants/products` | A S M C | `branchId`, `search`, `page`, `limit` |
| GET | `/variants` | A S M C | `branchId`, `search`, `page`, `limit` |
| GET | `/variants/:id` | A S M C | `branchId` |
| GET | `/variants/stock/:id` | A S M C | `branchId` |
| GET | `/variants/branch-stock/:variantId` | A S M C | `branchId` (opcional) |
| GET | `/variants/branch-stock/product-color/:id` | A S M C | `branchId` (opcional) |
| GET | `/variants/:id/movements` | A S M C | `branchId`, `page`, `limit` |
| GET | `/branches` | token | `type` |
| GET | `/colors` | token | — |
| GET | `/sizes` | token | — |
| GET | `/categories` | token | — |
| GET | `/subcategories` | token | — |
| GET | `/products` | token | `search`, `page`, `limit`, `days`, `discounts` |
| GET | `/searchs/advanced` | **público** | `search`, `page`, `limit` |

### Si además querés el dashboard

| GET | `/variants/dashboard/bestsellers` | A S M | `branchId` |
| GET | `/variants/dashboard/lowStock` | A S M | `branchId` |

`lowStock` es sobre el **total** (depósito + piso), no solo el piso.

---

## 7. Lo que NO existe (no lo busques)

- **No hay endpoint público de stock por sucursal.** `branch-stock` es de staff.
  Esta app puede usarlo; la web pública no.
- **No hay "reservar para un cliente" desde la app.** Apartar una prenda para
  alguien es un *pedido entre sucursales*
  (`POST /branch-transfers/...`), un flujo aparte con sus propias reglas de
  cobro y plazos.
- **No hay búsqueda por foto ni por código de barras EAN.** El escaneo que
  existe es el formato interno `<qr>id</qr>`.
- **No hay websockets ni push.** El stock se consulta a demanda; si querés que
  se sienta vivo, refrescá al volver a la pantalla.

---

## 8. Recomendaciones de implementación

1. **Guardá `rol` y `branch` del login**, no solo el token. La app se comporta
   distinto para manager/cashier (sucursal fija) que para admin/supervisor
   (tienen que elegir).
2. **Centralizá el cliente HTTP** con el manejo del `401` en un solo lugar. Con
   sesión única, el token puede morir en cualquier momento y hay que
   reaccionar igual en toda la app.
3. **El buscador con debounce** (~300 ms) y paginación por scroll. `limit=10`
   es el default; para móvil, 20 va bien.
4. **Pantalla estrella**: resultado del escaneo → producto completo → matriz
   talla × sucursal con `availableToRequest`. Si lográs eso en dos toques, la
   app ya justifica existir.
5. **Mostrá siempre de qué sucursal es cada número.** El error más caro de esta
   app sería que el vendedor prometa una prenda que está en la otra tienda.
6. **Confirmá los shapes en Swagger antes de integrar.** Los documentos del
   backend son un mapa, no la fuente de verdad: ya hubo casos de rutas
   documentadas como no desplegadas que sí lo estaban, y al revés.
