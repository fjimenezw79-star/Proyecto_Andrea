import { expect, test } from "@playwright/test";
import { apiCall, login } from "./helpers";

test("cumpleaños de hoy: felicitar por WhatsApp", async ({ page }) => {
  await login(page, "vendedor", "12345");
  const now = new Date();
  const r = await apiCall(page, "POST", "/api/clients", { name: "Marisol Cumple", phone: "473 555 0199", birth_day: now.getDate(), birth_month: now.getMonth() + 1 });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  await page.goto("/clientes");
  const card = page.getByRole("region", { name: "Cumpleaños de hoy" });
  const link = card.getByRole("link", { name: "Felicitar por WhatsApp" });
  await expect(link).toHaveAttribute("href", /^https:\/\/wa\.me\/524735550199\?text=.*Marisol/);
  await page.context().route("https://wa.me/**", (route) => route.fulfill({ status: 200, body: "ok" }));
  const popup = page.waitForEvent("popup");
  await link.click();
  await (await popup).close();
  await expect(card.getByText("Felicitado")).toBeVisible();
});
