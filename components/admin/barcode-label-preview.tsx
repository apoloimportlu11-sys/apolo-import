"use client";

import { useEffect, useState } from "react";
import {
  buildLabelViewModel,
  getLabelSize,
  labelPixelSize,
  THERMAL_LABEL_DPI,
  type BarcodePrintOptions,
  type InventoryBarcodeItem,
  type LabelViewModel,
} from "@/lib/admin/print-inventory-barcodes";

/** Vista previa purista: QR (o Code128) + marca. */
export function BarcodeLabelPreview({
  item,
  options,
  className = "",
  scale: scaleProp,
}: {
  item: InventoryBarcodeItem;
  options?: BarcodePrintOptions;
  className?: string;
  scale?: number;
}) {
  const opts = options || {};
  const size = getLabelSize(opts.labelSize ?? "40x20");
  const compact = size.heightMm <= 22;
  const scale = scaleProp ?? (compact ? 5.4 : 3.4);
  const px = labelPixelSize(size, THERMAL_LABEL_DPI);
  const [view, setView] = useState<LabelViewModel | null>(null);

  useEffect(() => {
    let alive = true;
    void buildLabelViewModel(item, opts).then((next) => {
      if (alive) setView(next);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- options object identity
  }, [
    item.id,
    item.slug,
    item.name,
    item.brand,
    item.presentation,
    item.viscosity,
    item.stock,
    item.price,
    opts.theme,
    opts.labelSize,
    opts.symbology,
    opts.showBrandMark,
    opts.showSkuText,
    opts.showPrice,
    opts.showStock,
  ]);

  if (!view) {
    return (
      <div className={className}>
        <div
          className="mx-auto animate-pulse border border-dashed border-zinc-400 bg-white"
          style={{
            width: `${size.widthMm * scale}px`,
            height: `${size.heightMm * scale}px`,
          }}
        />
      </div>
    );
  }

  if (compact) {
    const symbolBox = 15 * scale;
    return (
      <div className={className}>
        <div
          className="mx-auto overflow-hidden border border-dashed border-zinc-400 bg-white text-black shadow-sm"
          style={{
            width: `${size.widthMm * scale}px`,
            height: `${size.heightMm * scale}px`,
            padding: `${1.2 * scale}px ${1.8 * scale}px`,
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            gap: `${1.6 * scale}px`,
            fontFamily: "Arial, Helvetica, sans-serif",
          }}
          aria-label={`Vista previa ${size.widthMm}×${size.heightMm} mm`}
        >
          <div
            style={{
              width: symbolBox,
              height: symbolBox,
              flexShrink: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
            className="barcode-preview-pure"
            dangerouslySetInnerHTML={{
              __html: view.symbology === "qr" ? view.qrSvg : view.barcodeSvg,
            }}
          />
          <style>{`
            .barcode-preview-pure svg {
              width: ${symbolBox}px !important;
              height: ${view.symbology === "qr" ? symbolBox : 12 * scale}px !important;
              display: block;
            }
          `}</style>
          {view.showBrandMark ? (
            <div
              style={{
                flex: 1,
                height: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                minWidth: 0,
                padding: 2,
              }}
            >
              <div
                style={{
                  width: "100%",
                  maxWidth: 20 * scale,
                  height: 16.5 * scale,
                  background: "#000",
                  borderRadius: 1.2 * scale,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 0.7 * scale,
                  overflow: "hidden",
                }}
              >
                <img
                  src={view.brandLogoUrl}
                  alt={view.brandLabel}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "contain",
                    objectPosition: "center",
                    display: "block",
                  }}
                />
              </div>
            </div>
          ) : null}
        </div>
        <p className="mt-2 text-center text-[11px] text-[var(--admin-faint)]">
          {view.symbology === "qr" ? "QR" : "Code128"} · {view.brandDisplayName} ·{" "}
          {px.width}×{px.height}px @ {THERMAL_LABEL_DPI} dpi
        </p>
      </div>
    );
  }

  return (
    <div className={className}>
      <div
        className="mx-auto overflow-hidden border border-dashed border-zinc-400 bg-white text-black shadow-sm"
        style={{
          width: `${size.widthMm * scale}px`,
          height: `${size.heightMm * scale}px`,
          padding: `${1.6 * scale}px ${1.8 * scale}px ${1.4 * scale}px`,
          display: "flex",
          flexDirection: "column",
          gap: `${0.6 * scale}px`,
          fontFamily: "Arial, Helvetica, sans-serif",
        }}
      >
        {view.showBrandMark && (
          <div style={{ fontWeight: 900, fontSize: 11, letterSpacing: "0.08em" }}>
            {view.brandMark}
          </div>
        )}
        <div style={{ fontWeight: 700, fontSize: 12 }}>{view.nameShort}</div>
        <div
          className="barcode-preview-svg-lg"
          style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}
          dangerouslySetInnerHTML={{
            __html: view.symbology === "qr" ? view.qrSvg : view.barcodeSvg,
          }}
        />
        <style>{`
          .barcode-preview-svg-lg svg {
            width: auto !important;
            max-width: 100%;
            max-height: 100%;
            height: auto !important;
            display: block;
          }
        `}</style>
        <div style={{ fontSize: 8, fontFamily: "monospace", fontWeight: 700 }}>{view.code}</div>
      </div>
    </div>
  );
}
