import { expect, test } from "@playwright/test";
import path from "node:path";
import { login } from "./helpers";

const photo = path.join(import.meta.dirname, "fixtures", "termo.jpg");

test("la ficha de producto muestra las fotos en el carrusel Pila 3D", async ({ page }) => {
  await login(page);
  await page.goto("/inventario");
  await page.getByRole("link", { name: /Regla de madera/ }).first().click();
  const car = page.getByRole("group", { name: "Fotos de Regla de madera" });
  await expect(car).toBeVisible();
  // con una sola foto no hay flechas ni contador
  await expect(car.getByRole("button", { name: "Foto siguiente" })).toHaveCount(0);
  await page.locator('input[type="file"]').first().setInputFiles(photo);
  await expect(page.getByText("Foto agregada.")).toBeVisible();
  await expect(car.getByText("1 / 2")).toBeVisible();
  await car.getByRole("button", { name: "Foto siguiente" }).click();
  await expect(car.getByText("2 / 2")).toBeVisible();
  await expect(car.getByRole("button", { name: "Foto siguiente" })).toBeDisabled();
  // teclado
  await car.getByLabel("Desliza o usa las flechas para ver más fotos").press("ArrowLeft");
  await expect(car.getByText("1 / 2")).toBeVisible();
  await page.waitForTimeout(1000); // termina la animación de la flecha
  // deslizar con el dedo: la foto se queda donde la deja la persona
  const track = car.getByLabel("Desliza o usa las flechas para ver más fotos");
  await track.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
  await expect(car.getByText("2 / 2")).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(car.getByText("2 / 2")).toBeVisible();
  expect(await track.evaluate((el) => el.scrollLeft)).toBeGreaterThan(50);
});
