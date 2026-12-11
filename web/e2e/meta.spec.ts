import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

async function piecesNow(page: Page): Promise<number> {
  const mini = page.getByTestId("goal-mini");
  if ((await mini.getAttribute("aria-expanded")) !== "true") await mini.click();
  const txt = await page.getByRole("status").filter({ hasText: "Piezas" }).innerText();
  return Number(/(\d+) de \d+ piezas/.exec(txt)![1]);
}

test("meta del día: una venta hace subir el anillo", async ({ page }) => {
  await login(page);
  await page.goto("/panel");
  await expect(page.getByRole("region", { name: "Meta del día" })).toBeVisible();

  await page.goto("/vender");
  const before = await piecesNow(page);
  await page.getByRole("button", { name: /^Agregar Termo Love/ }).click();
  await page.getByRole("button", { name: /^Cobrar/ }).click();
  const pay = page.getByRole("dialog", { name: "Cobrar" });
  await pay.getByRole("tab", { name: "Tarjeta" }).click();
  await pay.getByRole("button", { name: "Confirmar cobro" }).click();
  await expect(pay.getByRole("heading", { name: /Venta #\d+/ })).toBeVisible();
  await pay.getByRole("button", { name: "Nueva venta" }).click();
  await expect.poll(() => piecesNow(page)).toBe(before + 1);
  await expect(page.getByRole("status").filter({ hasText: "Piezas" })).toContainText(/Tu aporte hoy: \$[\d,.]+ en \d+ ventas?/);
});
