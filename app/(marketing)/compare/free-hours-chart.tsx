"use client";

import { useEffect, useRef, useState } from "react";
import { CHART_ROWS as ROWS, freeHours } from "../../../lib/compare-content";
import s from "./compare.module.css";

type Span = "month" | "year";
const ROW_H = 34;
const TOP = 12;
const HEIGHT = TOP + ROWS.length * ROW_H + 8;
const ease = (t: number) => 1 - Math.pow(1 - t, 3);
const fmt = (h: number) => (h >= 10 ? Math.round(h).toLocaleString("en-US") : h >= 1 ? h.toFixed(1).replace(/\.0$/, "") : h.toFixed(h < 0.1 ? 2 : 1)) + " h";

/** Free hours per service as a hand-drawn bar chart. The switch moves between the first month and the first year. */
export function FreeHoursChart() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [span, setSpan] = useState<Span>("month");
  const spanRef = useRef(span);
  const kick = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0, disposed = false, seen = false;
    // Each bar animates its value and its row (rank). The scale animates too, so bars never jump.
    const current = ROWS.map(() => 0);
    const slot = ROWS.map((_, i) => i);
    let from = current.slice(), target = current.slice(), fromSlot = slot.slice(), toSlot = slot.slice();
    let scale = 1, fromScale = 1, toScale = 1, startedAt = 0;
    const rank = (values: number[]) => {
      const order = values.map((v, i) => i).sort((a, b) => values[b] - values[a] || a - b);
      const out = values.map(() => 0);
      order.forEach((row, place) => { out[row] = place; });
      return out;
    };

    const paint = () => {
      const width = canvas.getBoundingClientRect().width;
      if (!width) return;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(HEIGHT * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, HEIGHT);
      const css = getComputedStyle(canvas);
      const ink = css.getPropertyValue("--text").trim(), dim = css.getPropertyValue("--dim").trim();
      const line = css.getPropertyValue("--line2").trim(), accent = css.getPropertyValue("--accent").trim();
      const family = css.fontFamily;
      const narrow = width < 480;
      const labelW = narrow ? 112 : 168, valueW = narrow ? 62 : 80;
      const left = labelW + 12, right = width - valueW - 8, track = Math.max(10, right - left);
      const max = Math.max(scale, 0.001);
      ctx.textBaseline = "middle";
      // Fixed guide lines, one per place.
      ctx.strokeStyle = line;
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 5]);
      ROWS.forEach((_, place) => {
        const y = TOP + place * ROW_H + ROW_H / 2;
        ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
      });
      ctx.setLineDash([]);
      ROWS.forEach((r, i) => {
        const y = TOP + slot[i] * ROW_H + ROW_H / 2;
        const us = r.name === "Emuly";
        ctx.font = `${us ? 700 : 500} ${narrow ? 17 : 20}px ${family}`;
        ctx.fillStyle = us ? accent : ink;
        ctx.textAlign = "right";
        ctx.fillText(narrow ? r.name.replace(" App Live", "").replace(" Cloud", "") : r.name, labelW, y);
        // A bar with a slight hand-drawn wobble.
        const w = Math.max(current[i] > 0 ? 3 : 0, (current[i] / max) * track);
        if (w > 0) {
          ctx.fillStyle = us ? accent : dim;
          ctx.globalAlpha = us ? 1 : 0.55;
          ctx.beginPath();
          ctx.moveTo(left, y - 7);
          ctx.quadraticCurveTo(left + w / 2, y - 8, left + w, y - 6.5);
          ctx.lineTo(left + w + 0.5, y + 6.5);
          ctx.quadraticCurveTo(left + w / 2, y + 8, left, y + 7);
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        ctx.textAlign = "left";
        ctx.font = `${us ? 700 : 500} ${narrow ? 17 : 20}px ${family}`;
        ctx.fillStyle = us ? accent : dim;
        if (current[i] > 0) ctx.fillText(fmt(current[i]), Math.min(left + w + 8, right + 8), y);
      });
    };

    const tick = (time: number) => {
      if (disposed) return;
      if (!startedAt) startedAt = time;
      const t = motion.matches ? 1 : Math.min(1, (time - startedAt) / 1100);
      const e = ease(t);
      scale = fromScale + (toScale - fromScale) * e;
      ROWS.forEach((_, i) => {
        const local = motion.matches ? 1 : ease(Math.max(0, Math.min(1, t * 1.4 - i * 0.05)));
        current[i] = from[i] + (target[i] - from[i]) * local;
        // Rows slide to their new place with a gentle ease in and out.
        const move = motion.matches ? 1 : t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
        slot[i] = fromSlot[i] + (toSlot[i] - fromSlot[i]) * move;
      });
      paint();
      frame = t < 1 ? requestAnimationFrame(tick) : 0;
    };
    const run = () => {
      cancelAnimationFrame(frame);
      from = current.slice();
      fromSlot = slot.slice();
      fromScale = scale;
      target = ROWS.map(r => freeHours(r, spanRef.current));
      toSlot = rank(target);
      toScale = Math.max(...target);
      startedAt = 0;
      frame = requestAnimationFrame(tick);
    };
    kick.current = () => { if (seen) run(); };

    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !seen) { seen = true; run(); } }, { threshold: 0.3 });
    io.observe(canvas);
    const ro = new ResizeObserver(paint);
    ro.observe(canvas);
    // The site sets the theme on <html data-theme>, so repaint when it changes.
    const mo = new MutationObserver(paint);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    document.fonts.ready.then(() => { if (!disposed) paint(); });
    paint();
    return () => { disposed = true; cancelAnimationFrame(frame); io.disconnect(); ro.disconnect(); mo.disconnect(); };
  }, []);

  const pick = (next: Span) => { spanRef.current = next; setSpan(next); kick.current(); };
  const label = ROWS.map(r => `${r.name}: ${fmt(freeHours(r, span))}`).join(", ");

  return <figure className={s.figure}>
    <div className={s.switch} role="group" aria-label="Time span">
      <button type="button" aria-pressed={span === "month"} onClick={() => pick("month")}>First month</button>
      <span aria-hidden="true">/</span>
      <button type="button" aria-pressed={span === "year"} onClick={() => pick("year")}>First year</button>
    </div>
    <canvas ref={canvasRef} className={s.canvas} style={{ height: HEIGHT }} role="img" aria-label={`Free hours in the first ${span}. ${label}.`} />
    <figcaption>{span === "month"
      ? "Free hours you can use in the first month. One-time trials count in full here."
      : "Free hours over a year. A monthly allowance counts 12 times. A one-time trial counts once."}</figcaption>
  </figure>;
}
