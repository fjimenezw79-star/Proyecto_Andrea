import { expect, test } from "@playwright/test";
import { apiCall, login } from "./helpers";

// Promoción solo sobre un producto que no usan las demás pruebas, y se pausa al final.
test("promoción: el admin la crea, Vender la aplica y Reportes la muestra", async ({ page }) => {
  await login(page);
  await page.goto("/promociones");
  await page.getByRole("button", { name: "Nueva promoción" }).click();
  const dlg = page.getByRole("dialog", { name: "Nueva promoción" });
  await dlg.getByLabel("Nombre").fill("Botellas de temporada");
  await dlg.getByLabel("Descuento (%)").fill("15");
  await dlg.getByLabel("Aplica en").selectOption("product");
  await dlg.getByRole("textbox", { name: "Producto" }).fill("asa morada");
  await dlg.getByRole("button", { name: "Botella con asa morada" }).click();
  await dlg.getByRole("button", { name: "Guardar" }).click();
  const list = page.getByRole("list", { name: "Promociones" });
  await expect(list).toContainText("Botellas de temporada");
  await expect(list).toContainText("Activa hoy");

  try {
    // la tablet recibe la promoción con el catálogo
    await page.goto("/vender");
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.getByRole("button", { name: /^Agregar Botella con asa morada/ }).click();
    const cart = page.getByRole("region", { name: "Carrito" });
    await expect(cart.getByTestId("promo-line")).toContainText("Botellas de temporada −15% · −$31.50", { timeout: 15_000 });
    await expect(cart.getByTestId("savings")).toContainText("$31.50");
    await page.getByRole("button", { name: /^Cobrar \$178\.50/ }).click();
    const pay = page.getByRole("dialog", { name: "Cobrar" });
    await pay.getByRole("tab", { name: "Tarjeta" }).click();
    await pay.getByRole("button", { name: "Confirmar cobro" }).click();
    await expect(pay.getByRole("heading", { name: /Venta #\d+/ })).toBeVisible();
    await pay.getByRole("button", { name: "Nueva venta" }).click();

    await page.goto("/reportes");
    await expect(page.getByTestId("by-promotion")).toContainText("Botellas de temporada");
    await expect(page.getByTestId("by-promotion")).toContainText("$31.50");
  } finally {
    const r = await page.request.get("/api/promotions");
    for (const p of (await r.json()).promotions) expect((await apiCall(page, "PATCH", `/api/promotions/${p.id}`, { active: false })).status).toBe(200);
  }
});
