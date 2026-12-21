"use client";

import { useState } from "react";

export default function PhotoCompare({ oldSrc, newSrc, oldLabel, newLabel, oldShortLabel, newShortLabel, help, oldScore, newScore }: { oldSrc: string; newSrc: string; oldLabel: string; newLabel: string; oldShortLabel: string; newShortLabel: string; help: string; oldScore?: number; newScore?: number }) {
  const [position, setPosition] = useState(50);
  return <div className="photo-compare">
    <div className="compare-viewport">
      <img className="compare-new" src={newSrc} alt={newLabel} />
      <div className="compare-old" style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}><img src={oldSrc} alt={oldLabel} /></div>
      <span className="compare-label compare-label-old">{oldShortLabel}{oldScore !== undefined ? ` · ${oldScore}/100` : ""}</span>
      <span className="compare-label compare-label-new">{newShortLabel}{newScore !== undefined ? ` · ${newScore}/100` : ""}</span>
    </div>
    <label className="sr-only" htmlFor="photo-compare-range">{help}</label>
    <input id="photo-compare-range" className="compare-range" type="range" min="0" max="100" value={position} aria-valuetext={`${position}%`} onChange={(event) => setPosition(Number(event.target.value))} />
    <p className="compare-help">{help}</p>
  </div>;
}
