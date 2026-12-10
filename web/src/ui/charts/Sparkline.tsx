import { useId } from "react";

/** Puntos de la mini gráfica en un lienzo W×H (2 px de margen arriba y abajo). Valores iguales → línea plana a media altura. */
export function sparkPath(values: number[], W: number, H: number): string {
  const max = Math.max(...values), min = Math.min(...values);
  const pad = 2;
  const y = (v: number) => (max === min ? H / 2 : pad + ((max - v) * (H - pad * 2)) / (max - min));
  const x = (i: number) => (values.length <= 1 ? W / 2 : (i * W) / (values.length - 1));
  return values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
}

/** Mini gráfica de tendencia (decorativa: el número y el cambio % van en texto al lado). */
export function Sparkline({ values, height = 40 }: { values: number[]; height?: number }) {
  const id = useId();
  const W = 200, H = height;
  const line = sparkPath(values.length ? values : [0], W, H);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" className="block w-full" style={{ height: H }}>
      <defs>
        <linearGradient id={`${id}-g`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="var(--chart)" stopOpacity=".35" />
          <stop offset="1" stopColor="var(--chart)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line}L${W},${H}L0,${H}Z`} fill={`url(#${id}-g)`} />
      <path d={line} fill="none" stroke="var(--chart)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}
