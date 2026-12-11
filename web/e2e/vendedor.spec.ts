import { expect, test } from "@playwright/test";
import { apiCall, login } from "./helpers";

test("reporte por vendedor: tabla y detalle", async ({ page }) => {
  await login(page);
  const v = await (await page.request.get("/api/variants/lookup?code=MA000013")).json();
  const r = await apiCall(page, "POST", "/api/sales", { items: [{ variant_id: v.variant.id, qty: 1 }], payments: [{ method: "card", amount_cents: v.variant.price_cents }] });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  await page.goto("/reportes");
  const table = page.getByTestId("by-seller");
  await expect(table.getByRole("columnheader", { name: "Devoluciones" })).toBeVisible();
  await table.getByRole("button", { name: "Administrador" }).click();
  const dlg = page.getByRole("dialog", { name: "Administrador" });
  await expect(dlg.getByRole("heading", { name: /^Ventas \(\d+\)/ })).toBeVisible();
  await expect(dlg.getByRole("heading", { name: /^Devoluciones \(\d+\)/ })).toBeVisible();
});
