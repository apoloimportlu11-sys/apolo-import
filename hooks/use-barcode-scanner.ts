"use client";

import { useEffect, useRef } from "react";

type Options = {
  enabled?: boolean;
  /** Tiempo máximo entre teclas para considerarlo un lector HID (ms). */
  maxGapMs?: number;
  /** Longitud mínima del código. */
  minLength?: number;
  onScan: (code: string) => void;
};

/**
 * Captura lecturas de pistola/lector USB (modo teclado):
 * ráfaga rápida de caracteres + Enter.
 * Ignora tipado humano lento y campos editables (salvo data-barcode-scan="true").
 */
export function useBarcodeScanner({
  enabled = true,
  // URLs de QR son más largas: un poco más de holgura entre teclas.
  maxGapMs = 90,
  minLength = 3,
  onScan,
}: Options) {
  const bufferRef = useRef("");
  const lastKeyAtRef = useRef(0);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    function reset() {
      bufferRef.current = "";
      lastKeyAtRef.current = 0;
    }

    function isTypingTarget(target: EventTarget | null) {
      if (!(target instanceof HTMLElement)) return false;
      if (target.dataset.barcodeScan === "true") return false;
      const tag = target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
      if (target.isContentEditable) return true;
      return Boolean(target.closest("[contenteditable='true']"));
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;

      const now = Date.now();
      const gap = now - lastKeyAtRef.current;

      if (event.key === "Enter") {
        const code = bufferRef.current.trim();
        reset();
        if (code.length >= minLength) {
          event.preventDefault();
          onScanRef.current(code);
        }
        return;
      }

      if (event.key.length !== 1) return;

      if (lastKeyAtRef.current && gap > maxGapMs) {
        bufferRef.current = "";
      }

      bufferRef.current += event.key;
      lastKeyAtRef.current = now;

      // URLs tipo https://apolo-import.vercel.app/productos?bc={uuid} ~80–120 chars.
      if (bufferRef.current.length > 256) {
        bufferRef.current = bufferRef.current.slice(-256);
      }
    }

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [enabled, maxGapMs, minLength]);
}
