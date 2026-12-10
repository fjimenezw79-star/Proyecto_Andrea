# Etapa 8 — Alta con foto, clientes frecuentes, promociones automáticas, meta del día y temas de temporada

Proyecto dirigido por el I.S.C FRANCISCO JAVIER JIMENEZ WITRAGO. Versión resultante: **1.2.0**.

## Intención

El dueño aprobó el prototipo `https://claude.ai/artifact/RQCKzBEnK4CQD3iGwkv3Vz` y pidió las cuatro piezas que se le recomendaron para diferenciar a Modas Andrea (mochilas, termos, útiles, relojes; venta en mostrador y tienda en línea a nivel estatal):

1. **Alta de producto con foto**: dar de alta más rápido.
2. **Clientes frecuentes con puntos y WhatsApp**: que el cliente vuelva.
3. **Promociones automáticas**: descuentos de temporada sin que el vendedor haga cuentas.
4. **Anillos de meta del día y temas de temporada**: lo visual que distingue al sistema.

Éxito = el dueño puede dar de alta un producto desde una foto en menos de un minuto, sus clientes acumulan y canjean puntos, las promociones de regreso a clases se aplican solas (también sin señal), el vendedor ve su avance del día y el sistema cambia de tono en las temporadas.

## Decisiones del dueño (textuales en espíritu)

- **Puntos**: el sistema sugiere la equivalencia, pero el dueño la puede **cambiar a mano**.
- **Alta con foto**: debe poder llenarse **a mano**; la IA es opcional porque cada consulta cuesta.
- **WhatsApp de cumpleaños**: opción **A** — lista diaria con botón que abre WhatsApp con el mensaje escrito (gratis). La API de WhatsApp Business (opción B, de pago) queda para después; el mensaje se guarda como plantilla editable para facilitar ese paso.
- Aprobó todo lo del prototipo (anillos con celebración, temas de temporada con adornos, tarjeta de cliente con niveles, carrito con promociones).

## Metas

- Alta con foto en el asistente existente de "Nuevo producto", con sugerencias **gratis** (locales) y botón **opcional** "Llenar con IA".
- Clientes: cumpleaños, niveles, canje de puntos al cobrar, equivalencias configurables, "Cumpleaños de hoy" en el Panel con botón de WhatsApp.
- Promociones con fechas que se aplican solas en Vender, con y sin señal, con el mismo resultado en tablet y servidor; reporte de cuánto vendió cada promoción.
- Meta del día con tres anillos (venta, piezas, clientes) visibles en Panel y en Vender, con celebración al cumplirla.
- Temas de temporada automáticos por fecha (o elegidos a mano) en el sistema y en la tienda en línea.

## No-metas

- Envío automático de WhatsApp (API de Meta) — se hará en otra etapa si el dueño lo pide.
- Factura electrónica, guías de envío, terminal de cobro, catálogo de Facebook (sugeridos, no pedidos).
- Promociones combinables complejas (cupones por código, "compra X lleva Y de otro producto", por cliente específico).
- Que la IA guarde el producto sola: siempre lo confirma una persona.

## Anti-metas (sería un fracaso aunque "funcione")

- Que una venta sin señal sea **rechazada** al sincronizar por culpa de una promoción o del canje de puntos.
- Que el vendedor use una promoción o los puntos para saltarse su límite de descuento manual.
- Que el alta con foto gaste consultas de IA sin que la persona lo pida.
- Que el vendedor vea utilidades o costos a través de los anillos o reportes nuevos.
- Que el tema de temporada rompa el contraste AA o haga lenta la pantalla Vender (regla de la etapa 7: Vender no usa vidrio pesado).

## Restricciones

- Stack existente: Flask + SQLAlchemy + Alembic (SQLite WAL), React 19 + TS + Vite + Tailwind 4, Motion, TanStack Query; Vitest, Playwright, pytest. Sin dependencias nuevas salvo que sean imprescindibles.
- Trabajo sin señal: catálogo, clientes y ajustes viven en IndexedDB (`web/src/offline/cache.ts`); las ventas se encolan y se suben después; `event_time()` da la hora real de la venta.
- Precios en centavos enteros; los descuentos porcentuales se redondean hacia abajo al centavo (ver "Reglas de cálculo").
- Español de México en toda la interfaz; diseño liquid glass (Perla azul / Noche azul) de la etapa 7.
- Los costos y utilidades solo los ve el administrador.
- El manual y el LEEME se actualizan con capturas nuevas; el crédito del autor sigue en cada página del PDF.

## Enfoques considerados (promociones)

1. **Reglas iguales en tablet y servidor (elegido).** Las promociones viven en el servidor, se copian a la tablet con el catálogo. Una función pura de cálculo existe en Python y en TypeScript con las mismas pruebas de tabla. La tablet muestra el descuento; el servidor **recalcula** con la hora del evento y guarda la promoción por renglón.
2. Tablet calcula y servidor solo valida: rechazaría ventas sin señal con promociones desactualizadas (choca con la anti-meta 1).
3. Promociones solo con internet: sin señal se cobraría a precio completo.

El dueño dijo "empieza" tras la recomendación del enfoque 1; queda como decisión tomada con su visto bueno implícito.

## Diseño

### 1. Alta de producto con foto

- En el paso 1 ("Datos") del asistente `NewProductWizard`, arriba, un bloque **"Empezar con una foto"** (cámara o galería). La foto tomada queda como **primera foto** del producto (paso 3 ya la trae).
- Al tomarla, **sin costo**, con el índice visual local que ya existe (`web/src/vision`): se buscan los 5 productos más parecidos. Se sugiere:
  - **Departamento**: el más común entre los parecidos (si la similitud supera un umbral).
  - **Rango de precio**: mínimo y máximo de los parecidos, y precio sugerido = mediana. Se muestra como chips que se tocan para aplicar ("Usar $389").
  - Si no hay índice listo o nada se parece, no se sugiere nada y no se muestra error.
- Botón **"Llenar con IA"** (✦), visible solo si la IA está configurada, activada para alta (`ai_product_fill`, ajuste nuevo, por defecto encendido cuando hay clave) y con consultas disponibles. Muestra "Usa 1 de tus N consultas del mes". Al tocarlo:
  - `POST /api/vision/ai/product` con la foto (mismo saneado de imagen que la búsqueda) y la lista de departamentos y de los parecidos con su precio.
  - Claude devuelve JSON: `name` (≤120), `category_id` (de la lista o null), `description` (≤400), `price_cents` sugerido (o null), `attrs` sugeridos opcionales (p. ej. color). El servidor valida/recorta todo; nada se guarda.
  - Cuenta en `AiQuery` con el mismo límite mensual que la búsqueda (reservar lugar antes de llamar, igual que hoy).
  - Los campos llenados por IA se marcan con borde de acento y "✦ Sugerido por IA" hasta que la persona los edite. **Todo sigue editable** y el guardado es el de siempre.
- Sin internet o sin clave: el botón no aparece; las sugerencias locales sí funcionan.
- Campo nuevo de producto: **`description`** (texto, ≤400, opcional) — se muestra en la ficha y en la tienda en línea si existe. (Si el modelo ya lo tiene, se reutiliza.)

### 2. Clientes frecuentes

**Datos nuevos en `Client`**: `birthday` (fecha opcional; se guarda día y mes, año opcional — almacenar `birth_month`, `birth_day` enteros nullables), `marketing_ok` (bool, por defecto true; si el cliente no quiere mensajes, no aparece en la lista de cumpleaños).

**Ajustes nuevos** (Configuración → "Clientes frecuentes"):
- `points_per_pesos`: pesos de compra por cada punto. Sugerido **10** (1 punto por cada $10). Rango 1–1000. Reemplaza al valor fijo de `POINTS_PER_PESOS` del `.env` (que queda como valor inicial).
- `point_value_cents`: valor de un punto en centavos. Sugerido **10** (100 puntos = $10). Rango 1–10000.
- `points_min_redeem`: mínimo de puntos para canjear. Sugerido **100**.
- Botón "Usar valores sugeridos" que restablece los tres.
- Se muestra la equivalencia en palabras: "Por cada $100 de compra el cliente gana 10 puntos, que valen $1.00 (1% de regreso)".
- `loyalty_levels`: niveles **Bronce / Plata / Oro** por compras de los últimos 12 meses (netas de devoluciones). Umbrales sugeridos: Plata desde $3,000, Oro desde $8,000; editables. Los niveles son **reconocimiento visual** (tarjeta, chip en Vender) sin beneficio automático en esta etapa.
- `birthday_message`: plantilla editable con variables `{nombre}`, `{puntos}`, `{negocio}`. Sugerida: "¡Feliz cumpleaños, {nombre}! 🎂 En {negocio} te esperamos con un detalle. Tienes {puntos} puntos para usar en tu próxima compra."

**Canje al cobrar**:
- Con cliente elegido en Vender, en el cobro aparece **"Usar puntos"** si tiene al menos el mínimo. Elige cuántos (por defecto los máximos que no excedan el total). El valor se aplica como **descuento de puntos** del ticket, separado del descuento manual.
- Servidor: `points_redeemed` (int) en el payload y en `Sale`; valida que el cliente tenga los puntos **al momento de aplicar** (`UPDATE … WHERE points >= n`, como el saldo a favor). Descuento de puntos = `points_redeemed × point_value_cents` (con el valor vigente a la hora del evento — se guarda en la venta `points_value_cents` para auditoría).
- Sin señal: la tablet descuenta del cliente en caché. Si al sincronizar el cliente ya no tiene suficientes puntos (canjeó en otro dispositivo), la venta **no se rechaza**: se canjean los que tenga y la diferencia queda registrada como descuento con nota "Puntos insuficientes al sincronizar" y alerta en la bitácora (anti-meta 1).
- Los puntos ganados se calculan sobre el **total pagado después** de todos los descuentos.
- El descuento por puntos **no cuenta** en el límite de descuento del vendedor.
- Devoluciones: si se devuelve una venta que canjeó puntos, se regresan los puntos proporcionales y se quitan los ganados (extender la lógica actual de `returns.py`).
- Cancelación de venta: regresa los puntos canjeados y quita los ganados.
- Ticket impreso: muestra "Puntos usados", "Puntos ganados" y "Tus puntos: N".

**Cumpleaños de hoy** (Panel, admin y vendedor):
- Tarjeta con los clientes que cumplen hoy (y "esta semana" plegado). Cada uno con botón **"Felicitar por WhatsApp"** que abre `https://wa.me/52XXXXXXXXXX?text=…` con la plantilla llenada. Al tocar se registra `last_birthday_greet` (año) para marcar "Felicitado ✓" y no repetir.
- Clientes sin teléfono válido aparecen con aviso "Sin WhatsApp".

**Ficha del cliente**: tarjeta de lealtad (nivel, puntos, equivale a $X, barra al siguiente nivel), últimas compras, cumpleaños, casilla "Acepta mensajes".

### 3. Promociones automáticas

**Modelo `Promotion`**: `id`, `name` (≤80), `kind` (`percent` | `two_for_one`), `percent` (1–90, solo `percent`), `scope` (`all` | `category` | `product`), `category_id`/`product_id` según alcance, `starts_on`, `ends_on` (fechas inclusivas), `weekdays` (máscara de 7 bits; por defecto todos), `active` (interruptor manual), `created_at`.

**Reglas de cálculo (función pura, idéntica en Python y TS, misma tabla de pruebas)**:
- Entrada: renglones (variant_id, product_id, category_id, precio unitario, cantidad), lista de promociones, fecha local del evento.
- Una promoción aplica si `active`, la fecha está en `[starts_on, ends_on]` y el día de la semana está en `weekdays`, y el renglón cae en su alcance.
- **Una sola promoción por renglón**: si varias aplican, gana la que da **más descuento** a ese renglón; empate → la de id menor.
- `percent`: descuento = `floor(precio × cantidad × pct / 100)` en centavos.
- `two_for_one`: por renglón, cada 2 piezas una es gratis: descuento = `floor(cantidad / 2) × precio`. (El 2x1 entre productos distintos del mismo departamento queda fuera de alcance.)
- El descuento de promoción se guarda en `SaleItem.promo_discount_cents` y `SaleItem.promotion_id`, separado del descuento manual de renglón.
- Orden: promoción → descuento manual de renglón (sobre lo que queda) → descuento general → puntos. El total nunca baja de 0.
- **Límite del vendedor**: se calcula sobre el subtotal **después** de promociones y considera solo descuentos manuales.

**Servidor** (decisión del diseñador tras la revisión del constructor: *la venta vale lo que el cliente pagó*):
- La tablet manda por renglón `promotion_id` y `promo_discount_cents` que calculó.
- **Venta en línea (con señal)**: el servidor recalcula con la hora del evento. Si no coincide con lo que mandó la tablet, responde 409 "Las promociones cambiaron; revisa el total" con los renglones corregidos; la tablet actualiza el carrito y la persona cobra de nuevo. Nada se guarda.
- **Venta encolada sin señal** (al sincronizar): el servidor recalcula; si no coincide, **respeta lo que cobró la tablet** (valida solo que cada descuento sea ≥ 0, ≤ precio × cantidad y que la promoción exista o haya existido), guarda la venta con esos montos y crea una alerta en la bitácora "Promoción distinta al sincronizar (diferencia $X)". `Sale.total_cents` siempre es lo cobrado; los pagos cuadran; no hay ajuste automático al cliente.
- El límite de descuento del vendedor se mide contra el subtotal **después de las promociones que usó la venta** (las de la tablet en ventas encoladas), así un recálculo nunca vuelve inválida una venta sin señal.

**Tablet**: las promociones activas y futuras (hasta 60 días) viajan con el catálogo (`/api/catalog` o endpoint propio) y se guardan en IndexedDB. El carrito muestra cada promoción aplicada en verde bajo el renglón ("Regreso a clases −15%") y "Ahorra $X" en el total.

**Pantallas**:
- Configuración → **Promociones** (solo admin): lista con interruptor, fechas, alcance; crear/editar en diálogo; estado "Activa hoy", "Programada", "Terminó".
- Reportes: tabla "Promociones" del periodo: piezas, ventas netas y descuento total por promoción.
- Tienda en línea: el precio con promoción vigente se muestra tachado con el nuevo precio y la etiqueta de la promoción. El pedido en línea **congela la promoción al recibirse** (`intake` guarda `promotion_id` y descuento por renglón con la hora del pedido); al cobrarlo días después se respeta ese precio aunque la promoción haya terminado o cambiado (es lo que el cliente vio). (Decisión del diseñador.)
- **Devoluciones de piezas en promoción** (decisión del dueño): hoy solo el administrador registra devoluciones. Cada promoción tiene la casilla **"No se aceptan devoluciones"** (por defecto marcada en 2x1, desmarcada en porcentaje). Si una pieza vendida con esa promoción se intenta devolver, el sistema muestra "Esta pieza se vendió en 2x1 y no tiene devolución"; el administrador puede **autorizarla de todos modos** marcando "Autorizo la devolución" (queda en la bitácora). Si se devuelve, se regresa **la parte proporcional de lo pagado** (en 2x1 de 2 piezas a $389 = $389 pagados, al devolver 1 se regresan $194.50), con la lógica actual que reparte los descuentos por pieza. La parte pagada con puntos se regresa como puntos.
- Apartados: **no** aplican promociones en esta etapa (se cobra precio de lista), para no cambiar el total de un apartado ya acordado. (Decisión del diseñador.)

### 4. Meta del día (anillos)

- **Una sola meta para toda la tienda** (decisión del dueño): lo que vende cada vendedor, más los pedidos en línea cobrados y las liquidaciones de apartados, suma a la misma meta. Ventas netas = ventas pagadas del día − devoluciones del día.
- Ajustes: `goal_sales_cents` (sugerido $6,000), `goal_pieces` (25), `goal_clients` (12 tickets). Meta distinta por día de la semana — **fuera de alcance**.
- Endpoint `GET /api/dashboard/goal` (cualquier usuario): ventas netas de hoy, piezas netas, tickets de hoy y las metas. **Sin costos ni utilidades.**
- En Vender, al tocar los anillos, cada vendedor ve además **"Tu aporte hoy: $X en N ventas"** (solo lo suyo).
- Componente `GoalRings` (SVG, tres anillos concéntricos con el acento, acento 2 y verde): en el Panel (grande, junto a los indicadores) y en Vender (mini, en la cabecera del carrito, tocable para ver detalle).
- Al cruzar el 100% de la venta por primera vez en el día en ese dispositivo: confeti breve (≤1.8 s, desactivado con reduce-motion) y aviso "¡Meta del día cumplida!". Se recuerda en `localStorage` por fecha para no repetir.
- Sin señal: suma las ventas locales pendientes del día al último dato del servidor.
- Si las tres metas son 0, no se muestran los anillos.

### 4b. Ventas y devoluciones por vendedor (pedido del dueño)

- Reportes (solo administrador, que es quien tiene acceso a esa parte) → sección **"Por vendedor"** ampliada para el periodo elegido: por cada vendedor, ventas (número y monto), devoluciones de sus ventas (número y monto), ventas netas, piezas y ticket promedio. Las ventas en línea aparecen como "Tienda en línea".
- Al tocar un vendedor se abre su detalle: lista de sus ventas (folio, hora, total, promociones, puntos) y de las devoluciones de sus ventas (folio, motivo, quién la autorizó, monto), con enlace a cada venta.
- Sin costos ni utilidades en el detalle por vendedor (el administrador ya las ve en los indicadores generales).
- El vendedor no ve el reporte de otros; solo su aporte del día en los anillos.

### 5. Temas de temporada

- Temporadas fijas con fechas por defecto (editables en Configuración → Apariencia):
  - **Azul de siempre** (resto del año)
  - **Regreso a clases**: 1 al 31 de agosto — naranja/amarillo
  - **Día de Muertos**: 28 de octubre al 2 de noviembre — magenta/cempasúchil
  - **Navidad**: 1 al 31 de diciembre — rojo/verde
- Ajuste `season_mode`: `auto` (por fecha, por defecto) | `off` (siempre azul) | una temporada fija.
- Implementación: `data-season` en `<html>` que redefine solo `--wine`, `--wine-ink`, `--accent2`, `--chart`, `--halo`, `--halo2` y el degradado de fondo, en claro y oscuro. Los valores deben pasar AA (la prueba axe corre en claro y oscuro con una temporada activa).
- Adornos que caen (emoji discretos) **solo** en Panel y pantalla de entrada, no en Vender; máximo 14; apagados con reduce-motion y con ajuste `season_decor` (encendido por defecto).
- Tienda en línea: el mismo `data-season` en `tienda.css`, decidido al generar la página (servidor) para que también aplique en Cloudflare Pages.

## Datos y migración

Una migración Alembic nueva: columnas en `clients` (`birth_month`, `birth_day`, `birth_year` nullables, `marketing_ok`, `last_birthday_greet`), `sales` (`points_redeemed`, `points_discount_cents`, `points_value_cents`), `sale_items` (`promo_discount_cents`, `promotion_id`), `products` (`description` si no existe), tabla `promotions`, y llaves de ajustes nuevas con sus valores sugeridos. Todas con valores por defecto para que las ventas y clientes existentes sigan igual.

## Pruebas que deben existir

- Tabla compartida de casos de promoción (JSON en `tests/fixtures/promos_cases.json`) que corren **pytest y Vitest** sobre su función respectiva: porcentaje, 2x1 con cantidades 1/2/3, empates, fuera de fechas, día de la semana, alcance por producto/departamento, redondeo.
- Venta sin señal con promoción vencida al sincronizar → aceptada con el cálculo de la hora del evento.
- Canje de puntos: suficiente, insuficiente en línea (rechazo claro), insuficiente al sincronizar (aceptada + alerta), devolución y cancelación regresan puntos.
- Límite del vendedor no cuenta promociones ni puntos.
- Alta con foto: sugerencia local de departamento/precio con índice simulado; botón IA oculto sin clave; respuesta IA validada (categoría inexistente → null, textos recortados); cuenta en el límite mensual.
- Cumpleaños de hoy: incluye 29 de febrero en años no bisiestos → se felicita el 28; excluye `marketing_ok = false`; enlace wa.me con texto codificado.
- Anillos: endpoint sin costos para vendedor; suma de todos los vendedores y la tienda en línea menos devoluciones; "tu aporte" solo del usuario; celebración solo una vez por día.
- Por vendedor: ventas y devoluciones atribuidas al vendedor de la venta original; el vendedor recibe 403 en el reporte.
- Devolución de pieza con "No se aceptan devoluciones": rechazada sin autorización; aceptada con autorización y registrada en bitácora; reembolso proporcional (2x1 de 2 → mitad).
- Temporadas: selección por fecha en los bordes (31 jul/1 ago, 2/3 nov); axe AA en claro y oscuro con temporada activa.
- e2e: alta con foto (manual con sugerencia local), venta con promoción y canje de puntos, felicitar desde el Panel, anillos que suben tras una venta.

## Lo que queda al constructor

Nombres exactos de componentes y endpoints, ubicación de los ajustes en las pestañas de Configuración, el prompt de Claude para el alta, umbral de similitud para sugerir departamento, y el detalle visual siguiendo el prototipo y la etapa 7.
