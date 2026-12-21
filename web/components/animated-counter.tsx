"use client";

import { useEffect, useState } from "react";
import { animate, useReducedMotion } from "motion/react";

export default function AnimatedCounter({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    if (reduceMotion) { setShown(value); return; }
    const controls = animate(shown, value, { duration: 0.28, ease: "easeOut", onUpdate: (latest) => setShown(Math.round(latest)) });
    return () => controls.stop();
    // The value is the trigger. Start each count from its currently displayed value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, reduceMotion]);
  return <span aria-label={String(value)}>{shown}</span>;
}
