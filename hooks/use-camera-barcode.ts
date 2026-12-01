"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Detected = { rawValue: string };

type BarcodeDetectorLike = {
  detect: (source: ImageBitmapSource) => Promise<Detected[]>;
};

type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

function getDetectorCtor(): BarcodeDetectorCtor | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector || null;
}

export function isCameraBarcodeSupported() {
  return Boolean(getDetectorCtor());
}

/**
 * Lectura con cámara del navegador (Chrome/Edge/Android).
 * Alternativa cuando el lector USB no reconoce Code128 térmico.
 */
export function useCameraBarcode(onScan: (code: string) => void) {
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;
  const lastRef = useRef("");
  const lastAtRef = useRef(0);

  const stop = useCallback(() => {
    setActive(false);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const start = useCallback(async () => {
    setError(null);
    const Ctor = getDetectorCtor();
    if (!Ctor) {
      setError("Tu navegador no soporta cámara QR. Usa Chrome/Edge o el lector USB.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      setActive(true);
      await new Promise((r) => setTimeout(r, 50));
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo abrir la cámara.");
      stop();
    }
  }, [stop]);

  useEffect(() => {
    if (!active) return;
    const Ctor = getDetectorCtor();
    if (!Ctor) return;
    const detector = new Ctor({ formats: ["qr_code", "code_128", "code_39", "ean_13"] });
    let alive = true;

    const tick = async () => {
      if (!alive || !videoRef.current) return;
      try {
        const video = videoRef.current;
        if (video.readyState >= 2) {
          const codes = await detector.detect(video);
          const value = codes[0]?.rawValue?.trim();
          if (value) {
            const now = Date.now();
            if (value !== lastRef.current || now - lastAtRef.current > 1800) {
              lastRef.current = value;
              lastAtRef.current = now;
              onScanRef.current(value);
            }
          }
        }
      } catch {
        // ignore frame errors
      }
      if (alive) requestAnimationFrame(() => void tick());
    };

    const id = requestAnimationFrame(() => void tick());
    return () => {
      alive = false;
      cancelAnimationFrame(id);
    };
  }, [active]);

  useEffect(() => () => stop(), [stop]);

  return { active, error, videoRef, start, stop, supported: isCameraBarcodeSupported() };
}
