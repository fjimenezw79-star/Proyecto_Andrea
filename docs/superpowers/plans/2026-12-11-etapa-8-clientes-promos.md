# Etapa 8 — Clientes, promociones, meta y temporadas · Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Alta de producto con foto (sugerencias locales + IA opcional), clientes frecuentes con canje de puntos y cumpleaños por WhatsApp, promociones automáticas que funcionan sin señal, meta del día con anillos, reporte por vendedor y temas de temporada — versión 1.2.0.

**Architecture:** Una función pura de promociones idéntica en Python (`server/services/promos.py`) y TypeScript (`web/src/lib/promos.ts`) que corren la misma tabla de casos JSON. Las promociones viajan con el catálogo a IndexedDB. El servidor recalcula; en ventas en vivo exige coincidencia (409), en ventas encoladas respeta lo cobrado y deja alerta. Los ajustes nuevos viven en la tabla `settings` existente (`DEFAULTS`/`RANGES` en `server/blueprints/settings.py`).

**Tech Stack:** Flask, SQLAlchemy, Alembic, SQLite · React 19, TS, Tailwind 4, Motion, TanStack Query · pytest, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-11-etapa-8-clientes-promos-design.md`

## Global Constraints

- Dinero siempre en centavos enteros; descuentos porcentuales `floor`.
- Valores sugeridos: `points_per_pesos` 10, `point_value_cents` 10, `points_min_redeem` 100, niveles Plata $3,000 / Oro $8,000 (12 meses), meta $6,000 / 25 piezas / 12 clientes.
- Temporadas por defecto: Regreso a clases 08-01→08-31, Día de Muertos 10-28→11-02, Navidad 12-01→12-31.
- Nunca rechazar una venta encolada (`is_offline()`) por promociones o puntos; dejar alerta.
- El vendedor no ve costos/utilidades ni reportes de otros vendedores.
- La IA solo se llama cuando la persona toca "Llenar con IA"; cuenta en `AiQuery` con el límite mensual existente.
- Vender no usa `.glass` pesado; adornos de temporada nunca en Vender; todo con `prefers-reduced-motion`.
- Interfaz en español de México; diseño liquid glass de la etapa 7; contraste AA en claro y oscuro.
- `APP_VERSION = "1.2.0"`; manual y LEEME actualizados; crédito del autor en cada página del PDF.

## Review Focus

1. Venta encolada cuyo cliente ya gastó sus puntos en otro dispositivo → aceptada, se canjean los disponibles, alerta. (Task 5 prueba `test_offline_points_shortfall_accepted`.)
2. Promoción que terminó a medianoche y venta sin señal hecha a las 23:59 que sube al día siguiente → se respeta. (Task 3 `test_queued_sale_keeps_tablet_promo`.)
3. Cliente nacido 29 de febrero en año no bisiesto → aparece el 28. (Task 6 `test_birthday_feb29_non_leap`.)
4. Teléfono con espacios/guiones o sin teléfono → enlace wa.me con 52 + 10 dígitos, o aviso "Sin WhatsApp". (Task 6 `waLink` test.)
5. Respuesta de la IA con categoría inexistente, textos largos o precio negativo → se limpia sin error. (Task 10 `test_ai_product_sanitizes`.)

---

### Task 1: Esquema y función pura de promociones

**Files:**
- Create: `server/migrations/versions/0006_clientes_promos.py`, `server/services/promos.py`, `web/src/lib/promos.ts`, `web/src/lib/promos.test.ts`, `tests/fixtures/promos_cases.json`, `tests/test_promos_calc.py`
- Modify: `server/models.py`

**Interfaces:**
- Produces (models): `Promotion(id, name, kind: 'percent'|'two_for_one', percent:int|None, scope:'all'|'category'|'product', category_id, product_id, starts_on: date, ends_on: date, weekdays:int (bit0=lunes … bit6=domingo, default 127), active: bool, no_returns: bool, created_at)`; `Client.birth_day/birth_month/birth_year:int|None`, `Client.marketing_ok: bool=True`, `Client.last_birthday_greet:int|None`; `Sale.points_redeemed:int=0`, `Sale.points_discount_cents:int=0`, `Sale.points_value_cents:int=0`; `SaleItem.promotion_id:int|None`, `SaleItem.promo_discount_cents:int=0`; `OnlineOrder` lines get `promotion_id`/`promo_discount_cents` (wherever order lines are stored — JSON or table).
- Produces (Python): `promo_dict(p) -> dict` y `apply_promos(lines: list[dict], promos: list[dict], day: date) -> list[dict]` — `lines` = `{key, product_id, category_id, price_cents, qty}`; returns per line `{key, promotion_id|None, promo_discount_cents}`.
- Produces (TS): `applyPromos(lines: PromoLine[], promos: PromoRule[], day: string /*YYYY-MM-DD local*/): PromoHit[]` and `activeOn(p: PromoRule, day: string): boolean` with the same shapes (camelCase in TS: `productId, categoryId, priceCents, qty`; `promotionId, promoDiscountCents`).

- [ ] **Step 1: Write `tests/fixtures/promos_cases.json`** — an array of `{name, day, promos, lines, expect}` covering: percent 15% on category (price 38900 qty 1 → 5835); 2x1 qty 1/2/3 (0 / 1×price / 1×price); two promos on same line → larger wins, tie → lower id; outside dates; weekday mask excluding the day (2026-08-01 is sábado); scope product vs other product; `active:false`; ends_on inclusive.
- [ ] **Step 2: Write `tests/test_promos_calc.py` (parametrized over the JSON) and `web/src/lib/promos.test.ts` (loops the same JSON via `import cases from "../../../tests/fixtures/promos_cases.json"`)**; run both → FAIL (missing modules).
- [ ] **Step 3: Implement models + migration 0006** (all columns above with server defaults so existing rows stay valid; settings rows are created lazily by `DEFAULTS`). Implement `apply_promos` and `applyPromos`.
- [ ] **Step 4: Run** `.venv/bin/pytest -q tests/test_promos_calc.py` and `cd web && npx vitest run src/lib/promos.test.ts` → PASS; `.venv/bin/pytest -q tests/test_migrations*.py` (or full suite) PASS.
- [ ] **Step 5: Commit** `feat: promociones — esquema y cálculo compartido`.

### Task 2: Administrar promociones y llevarlas a la tablet

**Files:**
- Create: `server/blueprints/promotions.py`, `web/src/admin/PromotionsPage.tsx`, `tests/test_promotions_api.py`
- Modify: `server/blueprints/__init__.py` (register), `server/blueprints/catalog.py` (`snapshot` adds `promotions`), `web/src/offline/cache.ts` (`Catalog.promotions`), `web/src/shell/nav.ts` + router (Configuración → Promociones, admin), `web/src/lib/api types`.

**Interfaces:**
- Consumes: `Promotion`, `promo_dict` (Task 1).
- Produces: `GET /api/promotions` (admin: all; any user: `?current=1` → active and starting within 60 days), `POST /api/promotions`, `PATCH /api/promotions/<id>`; snapshot `promotions: PromoRule[]`; TS hook `usePromotions(): PromoRule[]` (from snapshot cache, works offline).

- [ ] **Step 1: Tests** `test_admin_creates_percent_promo`, `test_two_for_one_defaults_no_returns_true`, `test_seller_cannot_create`, `test_validation` (percent 1–90, ends_on ≥ starts_on, scope needs id), `test_snapshot_includes_current_promos`. Run → FAIL.
- [ ] **Step 2: Implement endpoints** (audit names `promotions.create/update` in `offline.py` label map: "Creó promoción"/"Editó promoción").
- [ ] **Step 3: PromotionsPage** — list with switch, state chip ("Activa hoy"/"Programada"/"Terminó"), dialog with name, tipo, %, alcance (todo/departamento/producto con buscador), fechas, días de la semana, casilla "No se aceptan devoluciones".
- [ ] **Step 4: Run** pytest file + `npx tsc --noEmit` → PASS. **Commit** `feat: pantalla de promociones`.

### Task 3: Promociones en ventas, tienda en línea y reportes

**Files:**
- Modify: `server/services/sales.py` (`price_lines`, `create_sale`, `sale_dict`), `web/src/lib/cart.ts` (`totals`, `salePayload`), `web/src/pos/CartPanel.tsx`, `server/services/online_orders.py` (`intake` freeze, `charge` uses frozen), `server/store/*` (tachado), `server/services/reports.py` (`summary()["by_promotion"]`), `web/src/admin/ReportsPage.tsx`, ticket print component.
- Test: `tests/test_sales_promos.py`, `web/src/lib/cart.test.ts`, `web/e2e/promociones.spec.ts`

**Interfaces:**
- Consumes: `apply_promos`/`applyPromos`, `usePromotions`.
- Produces: sale payload item fields `promotion_id`, `promo_discount_cents`; `totals(cart, promos, day)` returns `{subtotal, promo, discount, points, total, pieces, hits}`; server 409 body `{ok:false, code:"promos_changed", lines:[{variant_id, promotion_id, promo_discount_cents}]}`; `summary()["by_promotion"] = [{promotion_id, name, pieces, net_cents, discount_cents}]`.

- [ ] **Step 1: Tests** —
  - `test_live_sale_applies_promo` (15% mochila: total 33065 for 38900).
  - `test_live_sale_promo_mismatch_409` (client sends 0 promo while promo active → 409 `promos_changed`, nothing saved).
  - `test_queued_sale_keeps_tablet_promo` (X-Offline, client_time yesterday 23:59 with promo ended → saved with tablet's discount; `StockAlert`/audit alert "Promoción distinta al sincronizar" only when differs).
  - `test_seller_limit_ignores_promo` (promo 50% + seller manual 10% of post-promo subtotal → allowed).
  - `test_online_order_freezes_promo` (intake during promo, promo deactivated, charge → same total).
  - `test_report_by_promotion`.
  - Vitest: `totals` applies promo; manual discount applies after promo.
  Run → FAIL.
- [ ] **Step 2: Implement server.** Order: promo → manual line → general → points. Validation for queued: each `promo_discount_cents` in `[0, price*qty]`, `promotion_id` exists in table (any state).
- [ ] **Step 3: Implement client.** Cart lines show green "Regreso a clases −15%" under the line and "Ahorra $X"; on 409 replace hits and toast "Las promociones cambiaron; revisa el total". Ticket shows promo lines.
- [ ] **Step 4: Store** — product/tiles show crossed price + promo label using the same Python function (server-rendered + `tienda.js` data).
- [ ] **Step 5: e2e** `promociones.spec.ts`: admin crea 15% en Mochilas hoy → Vender muestra descuento → cobra → Reportes muestra la promoción. Run pytest, vitest, this e2e → PASS. **Commit** `feat: promociones automáticas en ventas, tienda y reportes`.

### Task 4: Devoluciones de piezas en promoción

**Files:** Modify `server/services/returns.py`, `web/src/admin/ReturnPanel.tsx`; Test `tests/test_returns_promos.py`.

**Interfaces:** return payload gains `authorize_no_return: bool`; error `NotAllowed` message "Esta pieza se vendió en {promo} y no tiene devolución.".

- [ ] **Step 1: Tests** `test_no_return_promo_blocked`, `test_no_return_promo_authorized_refunds_half` (2x1 de 2 × 38900 → devolver 1 → refund 19450, audit "Autorizó devolución sin devolución"), `test_percent_promo_returns_normally`. Run → FAIL.
- [ ] **Step 2: Implement** — `line_values` uses `price*qty - discount_cents - promo_discount_cents` (proportional); block when `promotion.no_returns` and not authorized.
- [ ] **Step 3: UI** — warning + checkbox "Autorizo la devolución" in ReturnPanel. Run → PASS. **Commit** `feat: devoluciones de piezas en promoción`.

### Task 5: Puntos configurables y canje al cobrar

**Files:**
- Modify: `server/blueprints/settings.py` (DEFAULTS/RANGES: `points_per_pesos` 10 (1–1000), `point_value_cents` 10 (1–10000), `points_min_redeem` 100 (0–100000), `level_silver_cents` 300000, `level_gold_cents` 800000, `birthday_message`), `server/services/sales.py` (`_points` reads setting), `server/services/payments.py` or sales (redeem), `server/services/returns.py` + `cancel_sale` (points back), `server/services/clients.py` (fields, `level`, `client_dict`), `web/src/pos/PaymentSheet.tsx` ("Usar puntos"), `web/src/lib/cart.ts`, `web/src/clients/ClientDetail.tsx` (tarjeta), client form (cumpleaños, acepta mensajes), `web/src/admin/SettingsPage.tsx` (sección "Clientes frecuentes" con "Usar valores sugeridos" y frase de equivalencia), ticket.
- Test: `tests/test_loyalty.py`, `web/src/lib/loyalty.test.ts`

**Interfaces:**
- Produces: `loyalty_settings() -> {points_per_pesos, point_value_cents, points_min_redeem, level_silver_cents, level_gold_cents}`; `client_level(client_id) -> 'Bronce'|'Plata'|'Oro'` (net spent 365 días); sale payload `points_redeemed:int`; `client_dict` adds `level, spent_12m_cents, birth_day, birth_month, birth_year, marketing_ok`; TS `equivalenceText(s) -> string` ("Por cada $100 de compra el cliente gana 10 puntos, que valen $1.00 (1% de regreso)").

- [ ] **Step 1: Tests** — `test_points_follow_settings`, `test_redeem_points_discount` (500 pts × 10¢ = $50 off; points earned on paid total), `test_redeem_below_minimum_rejected_live`, `test_redeem_more_than_balance_rejected_live`, `test_offline_points_shortfall_accepted` (queued redeem 500 with 200 available → redeems 200, discount 2000 + manual-free difference noted, alert), `test_redeem_not_in_seller_limit`, `test_cancel_returns_points`, `test_return_returns_redeemed_points_proportionally`, `test_level_thresholds`, vitest `equivalenceText`. Run → FAIL.
- [ ] **Step 2: Implement server** (atomic `UPDATE clients SET points = points - n WHERE points >= n`; store `points_value_cents` on sale).
- [ ] **Step 3: Implement UI** (PaymentSheet: chip with balance, stepper default max allowed; offline subtracts from cached client; ClientDetail loyalty card like prototype; settings section). Run tests + tsc → PASS. **Commit** `feat: clientes frecuentes — puntos configurables y canje`.

### Task 6: Cumpleaños de hoy con WhatsApp

**Files:** Create `web/src/admin/BirthdaysCard.tsx`, `web/src/lib/whatsapp.ts` (+test); Modify `server/blueprints/clients.py` (`GET /api/clients/birthdays`, `POST /api/clients/<id>/greeted`), `web/src/admin/DashboardPage.tsx`; Test `tests/test_birthdays.py`.

**Interfaces:** `GET /api/clients/birthdays -> {today:[...], week:[...]}` each `{id,name,phone,points,greeted:boolean}` excluding `marketing_ok=false`; TS `waLink(phone: string, text: string): string|null` → `https://wa.me/52XXXXXXXXXX?text=...` or null; `fillTemplate(tpl, {nombre, puntos, negocio})`.

- [ ] **Step 1: Tests** `test_birthday_today_and_week`, `test_birthday_feb29_non_leap`, `test_excludes_marketing_opt_out`, `test_greeted_marks_year`; vitest `waLink` (spaces/guiones → ok; 8 dígitos → null; ya con 52 → no duplica), `fillTemplate`. Run → FAIL.
- [ ] **Step 2: Implement** endpoint + card (Panel, admin y vendedor) with "Felicitar por WhatsApp" (`<a target=_blank>`), "Felicitado ✓", "Sin WhatsApp". Run → PASS. **Commit** `feat: cumpleaños de hoy con WhatsApp`.

### Task 7: Meta del día con anillos

**Files:** Create `web/src/ui/GoalRings.tsx` (+test), `web/src/admin/goal.ts`; Modify settings DEFAULTS (`goal_sales_cents` 600000, `goal_pieces` 25, `goal_clients` 12), `server/blueprints/reports.py` (`GET /api/dashboard/goal`), `DashboardPage.tsx`, `web/src/pos/CartPanel.tsx` (mini anillos + detalle "Tu aporte hoy"); Test `tests/test_goal.py`, `web/e2e/meta.spec.ts`.

**Interfaces:** `GET /api/dashboard/goal -> {sales_cents, pieces, tickets, goal_sales_cents, goal_pieces, goal_clients, mine:{sales_cents, tickets}}` (no cost fields, any logged user); `ringProgress(value, goal) -> number` (0..1, goal 0 → 0); `shouldCelebrate(dateKey, pct, storage) -> boolean` (once per local date).

- [ ] **Step 1: Tests** `test_goal_sums_all_sellers_and_online_minus_returns`, `test_goal_mine_only_own`, `test_goal_has_no_cost_fields`; vitest `ringProgress`, `shouldCelebrate` once per day; e2e: venta → anillo de venta sube. Run → FAIL.
- [ ] **Step 2: Implement** (offline: add pending local sales of today to last server value). Confetti ≤1.8 s, off with reduced motion; hidden when all goals 0. Run → PASS. **Commit** `feat: meta del día con anillos`.

### Task 8: Ventas y devoluciones por vendedor

**Files:** Modify `server/services/reports.py` (`by_seller` → `[{user_id, name, sales_count, sales_cents, returns_count, returns_cents, net_cents, pieces, avg_ticket_cents}]`, online as "Tienda en línea"), `server/blueprints/reports.py` (`GET /api/reports/seller/<user_id>?start&end` admin), `web/src/admin/ReportsPage.tsx` (tabla + detalle en diálogo); Test `tests/test_reports_seller.py`.

- [ ] **Step 1: Tests** `test_by_seller_counts_returns_against_original_seller`, `test_seller_detail_lists_sales_and_returns` (folio, motivo, autorizó), `test_seller_gets_403`, `test_detail_has_no_costs`. Run → FAIL.
- [ ] **Step 2: Implement** + UI. Run → PASS. **Commit** `feat: reporte por vendedor con devoluciones`.

### Task 9: Temas de temporada

**Files:** Create `web/src/lib/season.ts` (+test), `web/src/ui/SeasonDecor.tsx`; Modify settings DEFAULTS (`season_mode` 'auto' | 'off' | 'clases' | 'muertos' | 'navidad'; `season_decor` true; `season_dates` JSON with the three ranges), `web/src/styles.css` (`:root[data-season=...]` light+dark overrides of `--wine --wine-ink --accent2 --chart --halo --halo2 --bg-image`), `web/src/main.tsx`/App (set `data-season`), Settings "Apariencia", `server/store/static/tienda.css` + template (`data-season` decided server-side), `web/e2e/zz_a11y.spec.ts` (one run with `season=clases`).

**Interfaces:** `seasonFor(day: string, mode, dates) -> ''|'clases'|'muertos'|'navidad'`; Python twin `season_for(day: date, settings) -> str` for the store.

- [ ] **Step 1: Tests** vitest/pytest borders (07-31 → '', 08-01 → clases, 11-02 → muertos, 11-03 → '', mode off → '', mode fixed → that); a11y e2e with season. Run → FAIL.
- [ ] **Step 2: Implement** CSS + decor (max 14 emoji, only Panel and login, not Vender; reduced motion off). Verify AA via axe. **Commit** `feat: temas de temporada`.

### Task 10: Alta de producto con foto

**Files:** Create `web/src/products/PhotoStart.tsx`, `web/src/products/suggest.ts` (+test); Modify `web/src/products/NewProductWizard.tsx`, `server/ai.py` (`build_product_request`, `ask_product`), `server/blueprints/vision.py` (`POST /api/vision/ai/product`), settings DEFAULTS (`ai_product_fill` True); Test `tests/test_ai_product.py`, `web/e2e/alta-foto.spec.ts`.

**Interfaces:**
- `suggestFromMatches(matches: {productId, score}[], products: Product[], minScore=0.6) -> {categoryId|null, minCents, maxCents, priceCents}|null` (category = most common among matches ≥ minScore; price = median of their first-variant prices).
- `POST /api/vision/ai/product {image, similar:[product_id]} -> {name, category_id|null, description, price_cents|null, attrs:{}, used, limit}`; Claude JSON schema with those fields; server trims name ≤120, description ≤400, drops unknown category, price must be 1–10,000,000 cents else null, attrs ≤3 keys ≤40 chars.

- [ ] **Step 1: Tests** `test_ai_product_requires_key` (503), `test_ai_product_counts_quota` (mock `ask_product`), `test_ai_product_sanitizes`, `test_ai_product_respects_setting_off` (403/disabled); vitest `suggestFromMatches` (empty → null, below threshold → null, median); e2e: wizard "Empezar con una foto" with fixture photo → chip "Usar $..." applies price → manual save works (IA button hidden without key). Run → FAIL.
- [ ] **Step 2: Implement server** (reserve `AiQuery` before calling, same as search).
- [ ] **Step 3: Implement UI** — block at top of step "Datos"; photo becomes first photo; chips for category/price; "✦ Llenar con IA — usa 1 de tus N consultas" only when enabled & online; AI-filled fields marked until edited. Run → PASS. **Commit** `feat: alta de producto con foto`.

### Task 11: Versión 1.2.0, manual y capturas

**Files:** `server/config.py` (`APP_VERSION = "1.2.0"`), `docs/manual/manual.html` (nueva sección por cada función; portada 1.2), `LEEME.md`, `web/capturas/capturas.spec.ts` (nuevas capturas: 40-promociones, 41-canje-puntos, 42-cumpleanos, 43-meta, 44-por-vendedor, 45-temporada, 46-alta-foto), `Manual_Modas_Andrea.pdf`, `server/web_dist`.

- [ ] **Step 1:** Update texts; run `npm run capturas`, `python -m scripts.capturas_webp`, regenerate PDF; verify credit on every page with pdftotext.
- [ ] **Step 2:** Full suite: pytest, vitest, Playwright (all PASS). **Commit** `docs: manual 1.2 y capturas de la etapa 8`.
