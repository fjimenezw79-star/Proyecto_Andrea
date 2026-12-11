import { useReducedMotion } from "motion/react";
import { useSeason } from "../lib/useSeason";

const EMOJI = { clases: ["✏️", "📚", "🎒", "✂️"], muertos: ["🌼", "💀", "🕯️", "🌼"], navidad: ["❄️", "🎄", "⭐", "🎁"] } as const;
const COUNT = 14; // máximo de la especificación

/** Adornos discretos que caen. Solo Panel y entrada (nunca Vender); fuera con movimiento reducido o si el dueño los apaga. */
export function SeasonDecor() {
  const { season, decor } = useSeason();
  const reduce = useReducedMotion();
  if (!season || !decor || reduce) return null;
  const set = EMOJI[season];
  return (
    <div className="season-decor" aria-hidden="true" data-testid="season-decor">
      {Array.from({ length: COUNT }, (_, i) => (
        <span key={i} style={{ left: `${(i * 53 + 7) % 97}%`, animationDuration: `${9 + (i % 5) * 2.2}s`, animationDelay: `${-(i * 1.7) % 12}s` }}>{set[i % set.length]}</span>
      ))}
    </div>
  );
}
