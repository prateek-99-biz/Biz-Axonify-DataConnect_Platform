/** How wide a piece of text is drawn, in pixels (or chart units, for text drawn at that size in an SVG). */
export type Measure = (text: string) => number;

/**
 * A cautious width for text before the browser has measured it, scaled from an 11-pixel font. Wide letters (m, w,
 * capitals) count for more than narrow ones and the total is rounded up, so a first drawing errs towards too much
 * room rather than overlap or clipping. Charts then measure the real text (useTextMeasure) and lay out again.
 */
export function estimateTextWidth(text: string, fontSize = 11): number {
  let w = 0;
  for (const ch of text) {
    if ("MW@".includes(ch)) w += 10.5;
    else if ("mw".includes(ch)) w += 9.5;
    else if (/[A-Z]/.test(ch)) w += 8;
    else if ("ilj.,:;'!|I ".includes(ch)) w += 3.6;
    else if ("ftr()-".includes(ch)) w += 4.6;
    else if (ch === "…") w += 11;
    else w += 6.6;
  }
  return w * 1.08 * (fontSize / 11);
}

/** The estimate as a Measure for one font size. */
export const estimateAt = (fontSize: number): Measure => (text) => estimateTextWidth(text, fontSize);
