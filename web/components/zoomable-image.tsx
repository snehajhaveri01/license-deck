"use client";

import { useEffect, useRef, useState } from "react";

export default function ZoomableImage({ src, alt, zoomLabel, closeLabel }: { src: string; alt: string; zoomLabel: string; closeLabel: string }) {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open && dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
    if (open) closeRef.current?.focus();
  }, [open]);
  return <>
    <button type="button" className="zoom-trigger" aria-label={`${zoomLabel}: ${alt}`} onClick={() => setOpen(true)}><img src={src} alt={alt} /></button>
    {open && <dialog ref={dialogRef} className="zoom-dialog" aria-label={alt} onClose={() => setOpen(false)} onClick={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
        <button ref={closeRef} type="button" className="zoom-close" onClick={() => dialogRef.current?.close()}>{closeLabel}</button>
        <img src={src} alt={alt} />
    </dialog>}
  </>;
}
