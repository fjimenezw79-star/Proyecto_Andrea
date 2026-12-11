import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { login } from "./helpers";

const photo = fileURLToPath(new URL("../../datos_prueba/fotos/p015.webp", import.meta.url));

test("alta con foto: sugiere precio de los parecidos y se guarda a mano (sin IA)", async ({ page }) => {
  test.setTimeout(120_000);
  await login(page);
  await page.goto("/configuracion");
  await page.getByRole("button", { name: "Preparar fotos ahora" }).click();
  await expect(page.getByTestId("vision-count")).toHaveText(/\d+ fotos listas · 0 sin preparar/, { timeout: 90_000 });

  await page.goto("/productos/nuevo");
  const start = page.getByRole("region", { name: "Empezar con una foto" });
  await start.getByLabel("Foto del producto nuevo").setInputFiles(photo);
  const usePrice = start.getByRole("button", { name: /^Usar \$/ });
  await expect(usePrice).toBeVisible({ timeout: 30_000 });
  await expect(start.getByRole("button", { name: /Llenar con IA/ })).toHaveCount(0); // sin clave de IA no aparece
  const chip = (await usePrice.innerText()).match(/\$([\d,.]+)/)![1].replace(/,/g, "");
  await usePrice.click();
  const useCat = start.getByRole("button", { name: /^Usar (?!\$)/ });
  if (await useCat.count()) await useCat.click();
  else await page.getByLabel("Categoría").selectOption({ index: 1 });

  await page.getByLabel("Nombre del producto").fill("Termo de prueba con foto");
  await page.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.getByLabel("Precio de venta")).toHaveValue(String(Number(chip)));
  await page.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.getByRole("list", { name: "Fotos del producto" }).getByRole("listitem")).toHaveCount(1);
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await expect(page).toHaveURL(/\/inventario\/\d+$/);
  await expect(page.getByRole("heading", { name: "Termo de prueba con foto" })).toBeVisible();
});
