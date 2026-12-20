"use client";

import { useEffect, useRef } from "react";
import { motion, useMotionValue, useReducedMotion, type MotionValue } from "motion/react";

const BARS = 7;
// Per-bar weighting so the bars form a soft hill instead of moving in lockstep.
const WEIGHTS = [0.45, 0.7, 0.9, 1, 0.9, 0.7, 0.45];

interface Props {
  label: string;
  /** Returns the current level 0..1. Called every animation frame while `active`. */
  getLevel: () => number;
  active: boolean;
}

function Bar({ value }: { value: MotionValue<number> }) {
  return (
    <motion.span
      aria-hidden
      className="h-8 w-1.5 origin-center rounded-full bg-primary"
      style={{ scaleY: value }}
    />
  );
}

/** Bars driven by requestAnimationFrame writing straight to motion values (no React re-render per frame). */
export function VoiceIndicator({ label, getLevel, active }: Props) {
  const reduce = useReducedMotion();
  const values = [
    useMotionValue(0.12),
    useMotionValue(0.12),
    useMotionValue(0.12),
    useMotionValue(0.12),
    useMotionValue(0.12),
    useMotionValue(0.12),
    useMotionValue(0.12),
  ];
  const getRef = useRef(getLevel);
  useEffect(() => {
    getRef.current = getLevel;
  }, [getLevel]);

  useEffect(() => {
    if (reduce || !active) {
      values.forEach((v) => v.set(0.12));
      return;
    }
    let raf = 0;
    const tick = (t: number) => {
      const level = Math.min(1, Math.max(0, getRef.current()));
      for (let i = 0; i < BARS; i++) {
        const wobble = 0.75 + 0.25 * Math.sin(t / 110 + i * 1.3);
        values[i].set(0.12 + 0.88 * level * WEIGHTS[i] * wobble);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // `values` are stable motion values created once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, reduce]);

  return (
    <div className="flex items-center gap-3" role="img" aria-label={`${label} voice activity: ${active ? "active" : "idle"}`}>
      <span className="w-14 text-xs text-muted-foreground">{label}</span>
      <div className="flex h-8 items-center gap-1">
        {values.map((v, i) => (
          <Bar key={i} value={v} />
        ))}
      </div>
    </div>
  );
}
