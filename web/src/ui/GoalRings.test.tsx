import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import type { Goal } from "../admin/goal";
import { GoalRingsView } from "./GoalRings";

const g: Goal = { sales_cents: 300000, pieces: 30, tickets: 3, goal_sales_cents: 600000, goal_pieces: 25, goal_clients: 12, mine: { sales_cents: 120000, tickets: 2 } };

it("muestra los tres avances en texto (no solo color)", () => {
  render(<GoalRingsView goal={g} />);
  expect(screen.getByText("Ventas")).toBeTruthy();
  expect(screen.getByText(/50%/)).toBeTruthy();
  expect(screen.getByText(/30 de 25 piezas/)).toBeTruthy();
  expect(screen.getByText(/3 de 12 clientes/)).toBeTruthy();
  expect(screen.getByText(/Tu aporte hoy: \$1,200\.00 en 2 ventas/)).toBeTruthy();
});

it("dibuja un anillo por cada meta con su avance", () => {
  const { container } = render(<GoalRingsView goal={g} />);
  const arcs = container.querySelectorAll("circle[data-progress]");
  expect([...arcs].map((c) => c.getAttribute("data-progress"))).toEqual(["0.5", "1", "0.25"]);
});

it("no se muestra si todas las metas están en cero", () => {
  const { container } = render(<GoalRingsView goal={{ ...g, goal_sales_cents: 0, goal_pieces: 0, goal_clients: 0 }} />);
  expect(container.innerHTML).toBe("");
});
