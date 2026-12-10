/** Detecta un lector de códigos USB: escribe muy rápido y termina con Enter.
 *  Se mide el promedio por tecla (un lector va a menos de ~30 ms; una persona a más de ~90 ms), así una tecla
 *  que la pantalla retrasa no impide reconocer el código. Una pausa larga reinicia lo leído. */
export type ScanDetector = { handleKey: (e: KeyboardEvent) => boolean; reset: () => void };

export function createScanDetector(onScan: (code: string) => void, { minLength = 4, maxAvgMs = 45, resetGapMs = 400 } = {}): ScanDetector {
  let buffer = "";
  let first = 0;
  let last = 0;

  function handleKey(e: KeyboardEvent): boolean {
    const now = Date.now();
    const gap = now - last;
    last = now;
    if (e.key === "Enter") {
      const code = buffer;
      const avg = code.length ? (now - first) / code.length : Infinity;
      const wasScan = code.length >= minLength && avg <= maxAvgMs;
      buffer = "";
      if (wasScan) onScan(code);
      return wasScan;
    }
    if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return false;
    if (!buffer || gap > resetGapMs) {
      buffer = "";
      first = now;
    }
    buffer += e.key;
    return false;
  }

  return { handleKey, reset: () => { buffer = ""; } };
}
