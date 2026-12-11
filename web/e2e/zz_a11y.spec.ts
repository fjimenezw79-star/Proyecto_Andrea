import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { apiCall, login } from "./helpers";

const PAGES = ["/vender", "/apartados", "/caja", "/clientes", "/inventario", "/ventas", "/panel", "/reportes", "/promociones", "/gastos", "/productos/nuevo", "/categorias", "/configuracion", "/bitacora", "/conectar"];

for (const [w, h, scheme] of [[390, 844, "light"], [1280, 800, "light"], [1280, 800, "dark"]] as const) {
  test(`sin fallas graves de accesibilidad a ${w}px (${scheme})`, async ({ browser }) => {
    test.setTimeout(90_000); // 14 páginas con vidrio: axe tarda más que el límite normal de 30 s
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    const page = await ctx.newPage();
    await page.goto("/entrar");
    await page.waitForTimeout(900);
    let r = await new AxeBuilder({ page }).analyze();
    const bad = (v: typeof r.violations) => v.filter((x) => x.impact === "serious" || x.impact === "critical").map((x) => `${x.id}: ${x.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`);
    const found: string[] = bad(r.violations).map((x) => `/entrar ${x}`);
    await login(page);
    for (const p of PAGES) {
      await page.goto(p);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(400);
      r = await new AxeBuilder({ page }).analyze();
      found.push(...bad(r.violations).map((x) => `${p} ${x}`));
    }
    expect(found).toEqual([]);
    await ctx.close();
  });
}

// Temporadas: el tono cambia; el contraste debe seguir en AA (claro y oscuro). Hoy puede ya haber una por fecha.
for (const [season, scheme] of [["clases", "light"], ["clases", "dark"], ["muertos", "light"], ["muertos", "dark"]] as const) {
  test(`temporada ${season} sin fallas graves (${scheme})`, async ({ browser }) => {
    test.setTimeout(90_000);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: scheme });
    const page = await ctx.newPage();
    await login(page);
    expect((await apiCall(page, "PUT", "/api/settings", { season_mode: season })).status).toBe(200);
    try {
      const found: string[] = [];
      for (const p of ["/entrar", "/vender", "/panel", "/reportes", "/configuracion"]) {
        await page.goto(p);
        await page.waitForLoadState("networkidle");
        await expect(page.locator("html")).toHaveAttribute("data-season", season);
        await page.waitForTimeout(300);
        const r = await new AxeBuilder({ page }).analyze();
        found.push(...r.violations.filter((x) => x.impact === "serious" || x.impact === "critical").map((x) => `${p} ${x.id}: ${x.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`));
      }
      expect(found).toEqual([]);
    } finally {
      await apiCall(page, "PUT", "/api/settings", { season_mode: "auto" });
      await ctx.close();
    }
  });
}
