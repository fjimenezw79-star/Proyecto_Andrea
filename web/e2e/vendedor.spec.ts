import { expect, test } from "@playwright/test";
import { apiCall, login } from "./helpers";

test("reporte por vendedor: tabla y detalle", async ({ page }) => {
  await login(page);
  // un producto con piezas (las pruebas comparten la base y algunas agotan existencias)
  const list = (await (await page.request.get("/api/products")).json()).products as { variants: { id: number; stock: number; price_cents: number }[] }[];
  const v = list.flatMap((p) => p.variants).find((x) => x.stock > 0)!;
  const r = await apiCall(page, "POST", "/api/sales", { items: [{ variant_id: v.id, qty: 1 }], payments: [{ method: "card", amount_cents: v.price_cents }] });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  await page.goto("/reportes");
  const table = page.getByTestId("by-seller");
  await expect(table.getByRole("columnheader", { name: "Devoluciones" })).toBeVisible();
  await table.getByRole("button", { name: "Administrador" }).click();
  const dlg = page.getByRole("dialog", { name: "Administrador" });
  await expect(dlg.getByRole("heading", { name: /^Ventas \(\d+\)/ })).toBeVisible();
  await expect(dlg.getByRole("heading", { name: /^Devoluciones \(\d+\)/ })).toBeVisible();
});
