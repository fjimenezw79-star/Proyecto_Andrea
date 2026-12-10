# Diseño Liquid Glass Azul · Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (ejecución directa elegida por el dueño). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Pasar todo el sistema (app, panel y tienda en línea) al estilo liquid glass azul aprobado, con panel moderno y carrusel "Pila 3D" más profundo y suave.

**Architecture:** Los colores viven en variables CSS (`web/src/styles.css` y `server/store/static/tienda.css`); se reemplazan por Perla azul (claro) y Noche azul (oscuro, con `prefers-color-scheme`) y se agregan utilidades `.glass`, `.glass-light`, `.halo`. El carrusel usa desplazamiento nativo con *scroll-snap* y una función pura que convierte la distancia al centro en transformación 3D. El panel recibe series nuevas de `/api/dashboard`.

**Tech Stack:** React 19 + Tailwind 4 + Motion; Flask; JS sin dependencias en la tienda; Vitest, pytest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-10-diseno-liquid-glass-design.md` · prototipo aprobado https://claude.ai/artifact/KBwhsR3kugjwTm2ijT2ME2

## Global Constraints
- Perla azul: fondo `#F3F7FF→#DCE7FF` con luces `#8FC5FF`, `#CDBDFF`, `#FFD6C9`, `#A0F0FF`; tinta `#0A1A3F`; texto secundario `#4D5E84`; acento `#2A64F6`; acento 2 `#5AA9FF`.
- Noche azul: fondo `#030817→#0B2463`; tinta `#EEF4FF`; secundario `#A9BBDD`; acento `#4D8DFF`; acento 2 `#62E6FF`.
- Tres efectos: vidrio (fondo translúcido + reflejo diagonal + borde iridiscente), resplandor interior (sombra interior), halo exterior solo en lo importante (botón principal, elemento activo, indicadores, total a cobrar).
- Vender usa `.glass-light` (desenfoque 12 px); el resto `.glass` (24 px).
- Pila 3D: profundidad 260 px por nivel, giro 10°, desfase 44 px a la derecha y 22 px arriba por nivel, máximo 3 niveles visibles; navegación con flechas, miniaturas y teclado en 700 ms con curva `easeOutCubic`; entrada al abrir en 1.1 s desde 900 px de profundidad.
- `prefers-reduced-motion`: sin 3D ni animación de entrada.
- Contraste AA del texto en ambos tonos (lo vigila la prueba de accesibilidad existente).

## Review Focus
1. Producto con **una sola foto**: el carrusel no muestra flechas, puntos ni contador. → prueba en Task 4.
2. **Modo oscuro** del dispositivo: Noche azul legible (contraste AA). → prueba a11y de Task 1 corre también con `colorScheme: "dark"`.
3. **Tablets económicas**: Vender no usa desenfoque fuerte. → Task 2 revisa que `PosPage` no use `.glass` sino `.glass-light`.
4. **Sin ventas**: el panel nuevo muestra ceros y gráficas planas sin errores. → prueba en Task 3.
5. **Impresión** de tickets y etiquetas sigue en blanco y negro (el fondo de vidrio no se imprime). → Task 1 conserva el bloque `@media print`.

---

### Task 1: Colores y utilidades de vidrio
**Files:** Modify `web/src/styles.css`; Modify `web/e2e/zz_a11y.spec.ts`.
**Produces:** clases `.glass`, `.glass-light`, `.halo`; variables existentes (`--paper`, `--surface`, `--ink`, `--muted`, `--line`, `--wine` = acento, `--wine-ink`, `--ok`, `--danger`, `--chart`) con valores Perla/Noche; nuevas `--accent2`, `--halo`, `--halo2`, `--prism`, `--bg-image`.
- [ ] Agregar a `zz_a11y.spec.ts` el recorrido con `colorScheme: "dark"` (mismas páginas) → FAIL o PASS según contraste.
- [ ] Reemplazar valores y agregar utilidades; `body` con `background-color` + `background-image: var(--bg-image)` fijo.
- [ ] `npm run build && npx playwright test zz_a11y --trace off` → PASS.
- [ ] Commit `feat: colores Perla azul y Noche azul con vidrio, resplandor y halo`.

### Task 2: Superficies de vidrio en toda la app
**Files:** Modify `web/src/shell/AppShell.tsx`, `web/src/ui/Dialog.tsx`, `web/src/ui/Button.tsx`, `web/src/ui/Toast.tsx`, `web/src/pos/{CartPanel,ProductGrid,PaymentSheet,PosPage}.tsx`, tarjetas de páginas (`bg-surface` → `glass`).
- [ ] Menú lateral, barra del celular, paleta y diálogos con `.glass`; opción activa con `.halo`; botón principal con halo; Vender con `.glass-light`; "Cobrar" con `.halo`.
- [ ] Toda la suite e2e → PASS (no cambian textos ni roles).
- [ ] Commit `feat: superficies de vidrio en menú, diálogos, botones y punto de venta`.

### Task 3: Panel moderno
**Files:** Modify `server/services/reports.py:dashboard`; Create `web/src/ui/charts/Sparkline.tsx`; Modify `web/src/admin/DashboardPage.tsx`; Test `tests/test_dashboard_trends.py`, `web/src/ui/charts/Sparkline.test.tsx`.
**Produces:** `/api/dashboard` agrega `daily: [{date: "YYYY-MM-DD", net_cents: int}]` (30 días, incluye días en cero), `today_prev_cents` (mismo día de la semana anterior), `month_prev_cents` (mes anterior del día 1 al mismo día), `by_category: [{category, net_cents}]` del mes, `top: [{product_id, name, qty, thumb_url|null}]` (5, últimos 30 días).
- [ ] `test_dashboard_trends`: sin ventas → `len(daily)==30` y todos 0, `top==[]`; con una venta de $350 hoy → `daily[-1].net_cents==35000`, `top[0].qty==1`, `by_category[0].net_cents==35000`.
- [ ] Implementar en `dashboard()` reutilizando `summary()`.
- [ ] `Sparkline({values:number[]})`: SVG de línea + área; con valores todos iguales dibuja línea plana a media altura (prueba).
- [ ] Panel: 4 indicadores con mini gráfica y cambio % (▲/▼, verde/rojo; "—" si el periodo anterior es 0), gráfica de 30 días (`LineChart`), por departamento (`BarList`), lo más vendido con foto, se agota pronto, stock bajo, apartados por vencer, alertas.
- [ ] pytest + vitest + e2e del panel → PASS. Commit `feat: panel moderno con tendencias y gráficas`.

### Task 4: Carrusel Pila 3D en la ficha de producto
**Files:** Create `web/src/ui/Carousel3D.tsx`, `web/src/ui/carousel3d.ts`; Modify `web/src/inventory/ProductDetail.tsx`; Test `web/src/ui/carousel3d.test.ts`, `web/e2e/carrusel.spec.ts`.
**Produces:** `stackTransform(d: number, step: number): {transform: string; opacity: number; zIndex: number}` (d = distancia al centro en fotos); `easeOutCubic(t)`; `<Carousel3D photos={{url, alt}[]} />` con contador "n / total", puntos, flechas ("Foto anterior"/"Foto siguiente"), miniaturas y teclado.
- [ ] Pruebas: `stackTransform(0)` → opacity 1, zIndex máximo, sin profundidad; `stackTransform(1)` → contiene `-260px` de profundidad y opacity < 1; `stackTransform(3)` y `stackTransform(5)` iguales (tope de 3 niveles); d negativo sale hacia la izquierda con opacity decreciente.
- [ ] e2e: producto con 2 fotos → "1 / 2", "Foto siguiente" → "2 / 2"; producto con 1 foto → sin "Foto siguiente".
- [ ] Commit `feat: carrusel Pila 3D en la ficha de producto`.

### Task 5: Tienda en línea en Perla azul con Pila 3D
**Files:** Modify `server/store/static/tienda.css`, `server/store/static/tienda.js`, `server/store/templates/tienda.html`; Test `web/e2e/tienda.spec.ts` (o el archivo e2e de la tienda existente).
- [ ] Variables Perla/Noche y vidrio en barra, tarjetas, hoja de producto, bolsa.
- [ ] Galería de la hoja → carrusel Pila 3D (misma matemática que `stackTransform`, en JS sin dependencias), contador, puntos, flechas, teclado; una sola foto sin controles.
- [ ] e2e de la tienda → PASS. Commit `feat: tienda en línea con vidrio azul y carrusel Pila 3D`.

### Task 6: Compilado, capturas, manual y entrega
- [ ] `npm run build`; pytest, vitest, Playwright completos → PASS.
- [ ] Capturas nuevas en `docs/img/`, manual regenerado (crédito en todas las páginas), LEEME.
- [ ] Revisión independiente, correcciones, PR, ZIP.
