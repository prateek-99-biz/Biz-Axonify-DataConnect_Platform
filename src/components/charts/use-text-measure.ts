"use client";

import { useLayoutEffect, useState } from "react";
import { estimateAt, type Measure } from "@/lib/text-width";

/**
 * Measures text the way the browser will draw it, at `fontSize` in the page's own font (Segoe UI on Windows, SF on a
 * Mac…), so chart labels can be spaced from their real widths. Until the page has loaded it returns a cautious estimate,
 * which is also what the server draws; the chart then lays itself out again with the measured widths.
 */
export function useTextMeasure(fontSize: number): Measure {
  const [measure, setMeasure] = useState<Measure>(() => estimateAt(fontSize));
  useLayoutEffect(() => {
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return;
    const style = getComputedStyle(document.body);
    ctx.font = `${style.fontWeight} ${fontSize}px ${style.fontFamily}`;
    const cache = new Map<string, number>();
    // Two pixels on top of the measured width, for anti-aliasing and a font that draws a little wider than it reports.
    setMeasure(() => (text: string) => {
      let w = cache.get(text);
      if (w == null) { w = ctx.measureText(text).width + 2; cache.set(text, w); }
      return w;
    });
  }, [fontSize]);
  return measure;
}
