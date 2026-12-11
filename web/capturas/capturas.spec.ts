/* Capturas del manual (docs/img). Uso: `npm run capturas` y luego `.venv/bin/python -m scripts.capturas_webp` desde la raíz.
 * Cada captura es una prueba aparte: si una falla, las demás siguen. Datos: el catálogo de prueba del servidor temporal. */
import { expect, test, type Browser, type Page } from "@playwright/test";
import path from "node:path";
import { login, readyOffline } from "../e2e/helpers";

const IMG = path.join(import.meta.dirname, "..", "..", "docs", "img");
const FOTOS = path.join(import.meta.dirname, "..", "..", "datos_prueba", "fotos");
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(IMG, `${name}.png`) });
const settle = (page: Page, ms = 900) => page.waitForTimeout(ms);

/** Llama a la API desde la página con la sesión y el token CSRF. */
async function call(page: Page, method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  return page.evaluate(async ({ method, url, body, headers }) => {
    const token = (await (await fetch("/api/auth/csrf")).json()).token;
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json", "X-CSRFToken": token, ...headers }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json().catch(() => null) };
  }, { method, url, body, headers });
}
async function variantOf(page: Page, code: string) {
  const r = await call(page, "GET", `/api/products?q=${code}`);
  return r.json.products[0].variants[0] as { id: number; price_cents: number };
}
async function phone(browser: Browser, scale = 1.5) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: scale, isMobile: true, hasTouch: true, locale: "es-MX", baseURL: "http://127.0.0.1:5055" });
  await ctx.route("https://wa.me/**", (r) => r.fulfill({ contentType: "text/html", body: "<p>WhatsApp</p>" }));
  return { ctx, page: await ctx.newPage() };
}

test.describe.configure({ timeout: 180_000 });

// Las capturas del manual van en el azul de siempre: se apaga el tema de temporada (en diciembre sería Navidad).
// Solo "45-temporada" enciende uno a propósito para mostrarlo, y al terminar lo vuelve a apagar.
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage({ baseURL: "http://127.0.0.1:5055" });
  await login(page);
  expect((await call(page, "PUT", "/api/settings", { season_mode: "off" })).status).toBe(200);
  await page.close();
});

test("01 entrar", async ({ page }) => {
  await page.goto("/entrar");
  await settle(page);
  await shot(page, "01-entrar");
});

test("02 vender, 03 cobrar, 20 venta y ticket, 06 ventas de hoy", async ({ page }) => {
  await login(page);
  await page.goto("/vender");
  await page.getByRole("button", { name: /^Agregar Termo clásico rojo/ }).click();
  await page.getByRole("button", { name: /^Agregar Princesas Disney/ }).click();
  await settle(page);
  await shot(page, "02-vender");
  await page.getByRole("button", { name: /^Cobrar/ }).click();
  const pay = page.getByRole("dialog", { name: "Cobrar" });
  await pay.getByRole("tab", { name: "Efectivo" }).click();
  await pay.getByLabel("Recibido").fill("1000");
  await settle(page, 500);
  await shot(page, "03-cobrar");
  await pay.getByRole("button", { name: "Confirmar cobro" }).click();
  await expect(pay.getByRole("heading", { name: /Venta #\d+/ })).toBeVisible();
  await settle(page, 700);
  await shot(page, "20-venta-ticket");
  await pay.getByRole("button", { name: "Nueva venta" }).click();
  await page.goto("/ventas");
  await settle(page);
  await shot(page, "06-ventas");
});

test("04 ficha con carrusel Pila 3D", async ({ page }) => {
  await login(page);
  await page.goto("/inventario");
  await page.getByRole("link", { name: /Mario Bros/ }).first().click();
  for (const f of ["p001.webp", "p004.webp"]) {
    await page.locator('input[type="file"]').first().setInputFiles(path.join(FOTOS, f));
    await expect(page.getByText("Foto agregada.").first()).toBeVisible();
    await settle(page, 1200);
  }
  await page.reload();
  await settle(page, 1800);
  await shot(page, "04-ficha");
});

test("05 nuevo producto", async ({ page }) => {
  await login(page);
  await page.goto("/productos/nuevo");
  await page.getByLabel("Nombre del producto").fill("Mochila azul con luces");
  await page.getByLabel("Categoría").selectOption({ label: "Mochilas" });
  await settle(page);
  await shot(page, "05-nuevo-producto");
});

test("07 vender en el celular", async ({ browser }) => {
  const { ctx, page } = await phone(browser, 1);
  await login(page);
  await page.goto("/vender");
  await page.getByRole("button", { name: /^Agregar Labubu/ }).click();
  await settle(page);
  await shot(page, "07-celular");
  await ctx.close();
});

test("08 apartado y 09 caja", async ({ page }) => {
  await login(page);
  const c = await call(page, "POST", "/api/clients", { name: "Lucía Gómez", phone: "4731234567" });
  const v = await variantOf(page, "MA000009");
  const deadline = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  const id = crypto.randomUUID();
  const l = await call(page, "POST", "/api/layaways", { id, client_id: c.json.client.id, items: [{ variant_id: v.id, qty: 1, discount_cents: 0 }], discount_cents: 0, deadline, payments: [{ method: "cash", amount_cents: 15000, received_cents: 15000 }] });
  expect(l.status).toBeLessThan(300);
  await page.goto(`/apartados/${id}`);
  await settle(page);
  await shot(page, "08-apartado");
  await page.goto("/caja");
  await settle(page);
  await shot(page, "09-caja");
});

test("13 venta sin señal, 14 pendientes", async ({ page, context }) => {
  await login(page);
  await readyOffline(page);
  await context.setOffline(true);
  await page.getByRole("button", { name: /^Agregar Cobija tartán/ }).click();
  await page.getByRole("button", { name: /^Cobrar/ }).click();
  const pay = page.getByRole("dialog", { name: "Cobrar" });
  await pay.getByRole("tab", { name: "Tarjeta" }).click();
  await pay.getByRole("button", { name: "Confirmar cobro" }).click();
  await expect(pay.getByText("Venta guardada en este dispositivo")).toBeVisible();
  await settle(page, 700);
  await shot(page, "13-sin-senal");
  await pay.getByRole("button", { name: "Nueva venta" }).click();
  await page.getByRole("button", { name: /1 pendiente/ }).first().click();
  await settle(page, 600);
  await shot(page, "14-pendientes");
  await page.keyboard.press("Escape");
  await context.setOffline(false);
  await expect(page.getByText("Todo enviado.")).toBeVisible({ timeout: 25_000 });
});

test("15 alerta de stock y 16 bitácora", async ({ page }) => {
  await login(page);
  const v = await variantOf(page, "MA000058");
  const d = new Date(Date.now() - 5 * 60_000), p2 = (n: number) => String(n).padStart(2, "0");
  const when = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
  await call(page, "POST", "/api/sales", { id: crypto.randomUUID(), items: [{ variant_id: v.id, qty: 3, discount_cents: 0 }], discount_cents: 0, payments: [{ method: "card", amount_cents: v.price_cents * 3 }] },
    { "X-Client-Uid": `captura-${Date.now()}`, "X-Client-Time": when, "X-Offline": "1" });
  await page.goto("/panel");
  await page.getByRole("region", { name: "Stock negativo por ventas sin señal" }).scrollIntoViewIfNeeded();
  await settle(page, 1500);
  await shot(page, "15-alerta");
  await page.goto("/bitacora");
  await settle(page);
  await shot(page, "16-bitacora");
});

test("17 escanear con la cámara", async ({ page }) => {
  await login(page, "vendedor", "12345");
  await page.goto("/vender");
  await expect(page.getByRole("button", { name: /^Agregar / }).first()).toBeVisible();
  await page.getByRole("button", { name: "Escanear con la cámara" }).click();
  await settle(page, 450);
  await shot(page, "17-escanear");
});

test("18 reconocer por foto", async ({ page }) => {
  // El video simulado muestra la etiqueta MA000015: el lector la encontraría y cerraría la hoja.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("sin cámara", "NotAllowedError"));
  });
  await login(page);
  await page.goto("/configuracion");
  await page.getByRole("button", { name: "Preparar fotos ahora" }).click();
  await expect(page.getByTestId("vision-count")).toHaveText(/\d+ fotos listas · 0 sin preparar/, { timeout: 120_000 });
  await page.route("**/api/vision/ai", (route) => route.fulfill({ json: { ok: true, enabled: true, configured: true, used: 3, limit: 100, model: "claude" } }));
  await page.goto("/vender");
  await page.getByRole("button", { name: "Escanear con la cámara" }).click();
  const sheet = page.getByRole("dialog", { name: "Escanear" });
  await sheet.getByRole("tab", { name: "Por foto" }).click();
  await sheet.getByLabel("Elegir foto del producto").setInputFiles(path.join(FOTOS, "p015.webp"));
  await expect(sheet.getByRole("list", { name: "Productos parecidos" }).getByRole("listitem")).toHaveCount(3, { timeout: 30_000 });
  await settle(page, 700);
  await shot(page, "18-por-foto");
});

test("19 etiquetas", async ({ page }) => {
  await login(page);
  await page.goto("/inventario");
  await page.getByLabel("Buscar en inventario").fill("Termo clásico rojo");
  await page.getByRole("link", { name: /Termo clásico rojo/ }).first().click();
  await page.getByRole("link", { name: "Imprimir etiquetas" }).click();
  await page.getByLabel("Tipo de etiqueta").selectOption("carta-30");
  await settle(page);
  await shot(page, "19-etiquetas");
});

test("21 y 37 configuración (cámara y tienda)", async ({ page }) => {
  await login(page);
  await page.goto("/configuracion");
  await page.getByLabel("WhatsApp del negocio").fill("473 100 2000");
  await page.getByRole("button", { name: "Guardar configuración" }).click();
  await expect(page.getByText("Configuración guardada.")).toBeVisible();
  await page.getByText("Tienda en línea", { exact: true }).first().scrollIntoViewIfNeeded();
  await settle(page);
  await shot(page, "37-config-tienda");
  await page.getByText("Reconocimiento con la cámara", { exact: true }).first().scrollIntoViewIfNeeded();
  await settle(page);
  await shot(page, "21-config-camara");
});

test("30, 32, 33, 34 tienda en línea y 36 pedido", async ({ page, browser }) => {
  const desk = await browser.newPage({ viewport: { width: 1440, height: 900 }, baseURL: "http://127.0.0.1:5055" });
  await desk.goto("/tienda/");
  await settle(desk, 1500);
  await shot(desk, "30-tienda");
  await desk.close();
  const { ctx, page: shop } = await phone(browser);
  await shop.goto("/tienda/");
  await settle(shop, 1500);
  await shot(shop, "32-tienda-cel");
  await shop.getByLabel("Buscar en el catálogo").fill("mario");
  await shop.getByRole("button", { name: /^Mario Bros/ }).click();
  await settle(shop, 1500);
  await shot(shop, "33-producto-cel");
  await shop.getByRole("dialog", { name: "Detalle del producto" }).getByRole("button", { name: "Agregar a la bolsa" }).click();
  await shop.getByRole("button", { name: "Abrir bolsa" }).click();
  const bag = shop.getByRole("dialog", { name: "Bolsa" });
  await bag.getByLabel("Tu nombre").fill("Paola Ramírez");
  await bag.getByLabel("Tu WhatsApp").fill("4739998877");
  await settle(shop, 700);
  await shot(shop, "34-bolsa-cel");
  const popup = shop.waitForEvent("popup");
  await bag.getByRole("button", { name: "Pedir por WhatsApp" }).click();
  await (await popup).close();
  await ctx.close();
  await login(page);
  await page.goto("/pedidos");
  await page.getByRole("button", { name: /^Pedido W-.* de Paola Ramírez/ }).first().click();
  await settle(page, 800);
  await shot(page, "36-pedido");
});

test("10 reportes, 11 panel, 12 conectar, 38 usuarios y 39 restablecer", async ({ page }) => {
  await login(page);
  for (const [url, name] of [["/reportes", "10-reportes"], ["/panel", "11-panel"], ["/conectar", "12-conectar"], ["/usuarios", "38-usuarios"]]) {
    await page.goto(url);
    await settle(page, 1400);
    await shot(page, name);
  }
  await page.getByRole("button", { name: "Restablecer contraseña de vendedor" }).click();
  await settle(page, 600);
  await shot(page, "39-restablecer");
});

test("40 promociones y 41 canje de puntos", async ({ page }) => {
  await login(page);
  const v = await variantOf(page, "MA000013");
  const hoy = new Date().toISOString().slice(0, 10);
  const cli = (await call(page, "POST", "/api/clients", { name: "Paola Ramírez", phone: "4739998877" })).json.client;
  // compra previa (antes de la promoción) para que junte puntos
  const r = await call(page, "POST", "/api/sales", { client_id: cli.id, items: [{ variant_id: v.id, qty: 2 }], payments: [{ method: "card", amount_cents: v.price_cents * 2 }] });
  expect(r.status, JSON.stringify(r.json)).toBe(201);
  const promo = await call(page, "POST", "/api/promotions", { name: "Regreso a clases", kind: "percent", percent: 15, scope: "all", starts_on: hoy, ends_on: hoy, weekdays: 127, active: true, no_returns: false });
  expect(promo.status).toBe(201);
  await page.goto("/promociones");
  await settle(page);
  await shot(page, "40-promociones");
  await page.goto("/vender");
  await page.getByRole("button", { name: /^Cliente/ }).click();
  const dlg = page.getByRole("dialog", { name: "Cliente" });
  await dlg.getByLabel("Buscar cliente").fill("Paola Ramírez");
  await dlg.getByRole("button", { name: /^Paola Ramírez/ }).first().click();
  await page.getByRole("button", { name: /^Agregar Termo clásico rojo/ }).click();
  await page.getByRole("button", { name: /^Cobrar/ }).click();
  const pay = page.getByRole("dialog", { name: "Cobrar" });
  await pay.getByRole("checkbox", { name: /Usar puntos/ }).check();
  await settle(page, 600);
  await shot(page, "41-canje-puntos");
  await call(page, "PATCH", `/api/promotions/${promo.json.promotion.id}`, { active: false });
});

test("42 cumpleaños, 43 meta y 44 por vendedor", async ({ page }) => {
  await login(page);
  const now = new Date();
  await call(page, "POST", "/api/clients", { name: "Marisol Hernández", phone: "473 555 0199", birth_day: now.getDate(), birth_month: now.getMonth() + 1 });
  await page.goto("/clientes");
  await settle(page);
  await shot(page, "42-cumpleanos");
  await page.goto("/panel");
  await page.getByRole("region", { name: "Meta del día" }).scrollIntoViewIfNeeded();
  await settle(page, 1400);
  await shot(page, "43-meta");
  await page.goto("/reportes");
  await page.getByTestId("by-seller").getByRole("button").first().click();
  await settle(page, 900);
  await shot(page, "44-por-vendedor");
});

test("45 temporada", async ({ page }) => {
  await login(page);
  expect((await call(page, "PUT", "/api/settings", { season_mode: "navidad" })).status).toBe(200);
  try {
    await page.goto("/panel");
    await settle(page, 1800);
    await shot(page, "45-temporada");
  } finally {
    await call(page, "PUT", "/api/settings", { season_mode: "off" });
  }
});

test("46 alta con foto", async ({ page }) => {
  await login(page); // las fotos ya quedaron preparadas en la captura 18
  // IA simulada para mostrar el botón (nunca se llama a la API real)
  await page.route("**/api/vision/ai", (route) => route.fulfill({ json: { ok: true, enabled: true, configured: true, used: 3, limit: 100, model: "claude", product_fill: true } }));
  await page.goto("/productos/nuevo");
  const start = page.getByRole("region", { name: "Empezar con una foto" });
  await start.getByLabel("Foto del producto nuevo").setInputFiles(path.join(FOTOS, "p015.webp"));
  await expect(start.getByRole("button", { name: /^Usar \$/ })).toBeVisible({ timeout: 30_000 });
  await settle(page, 700);
  await shot(page, "46-alta-foto");
});
