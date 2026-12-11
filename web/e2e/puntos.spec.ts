import { expect, test } from "@playwright/test";
import { apiCall, login } from "./helpers";

test("canje de puntos al cobrar", async ({ page }) => {
  await login(page);
  // la cliente junta 178 puntos con una compra de $1,780
  const cli = (await apiCall(page, "POST", "/api/clients", { name: "Paola Canje", phone: "4735550101" })).body;
  expect(cli.client, JSON.stringify(cli)).toBeTruthy();
  const v = await (await page.request.get("/api/variants/lookup?code=MA000013")).json();
  expect(v.variant, JSON.stringify(v)).toBeTruthy();
  const r = await apiCall(page, "POST", "/api/sales", { client_id: cli.client.id, items: [{ variant_id: v.variant.id, qty: 2 }], payments: [{ method: "card", amount_cents: 178000 }] });
  expect(r.status, JSON.stringify(r.body)).toBe(201);

  await page.goto("/vender");
  await page.getByRole("button", { name: /^Cliente/ }).click();
  const dlg = page.getByRole("dialog", { name: "Cliente" });
  await dlg.getByLabel("Buscar cliente").fill("Paola Canje");
  await dlg.getByRole("button", { name: /^Paola Canje/ }).first().click();
  await page.getByRole("button", { name: /^Agregar Mochila búho/ }).click();
  await page.getByRole("button", { name: /^Cobrar/ }).click();
  const pay = page.getByRole("dialog", { name: "Cobrar" });
  await pay.getByRole("checkbox", { name: /Usar puntos/ }).check();
  await expect(pay.getByLabel("Puntos a usar")).toHaveValue("178");
  await expect(pay.getByText("−$17.80")).toBeVisible();
  await expect(pay.getByText("$262.20").first()).toBeVisible();
  await pay.getByRole("tab", { name: "Tarjeta" }).click();
  await pay.getByRole("button", { name: "Confirmar cobro" }).click();
  await expect(pay.getByRole("heading", { name: /Venta #\d+/ })).toBeVisible();
  await pay.getByRole("button", { name: "Nueva venta" }).click();
  const after = await (await page.request.get(`/api/clients/${cli.client.id}`)).json();
  expect(after.client.points).toBe(26); // 178 − 178 + $262.20 / $10
});
