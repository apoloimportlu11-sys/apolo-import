import type { FieldEstablishmentSignal } from "@/lib/logistics/field-read";
import { fieldSignalLabel } from "@/lib/logistics/field-read";

type LegendItem = {
  id: string;
  label: string;
  hint: string;
  swatch: string;
};

const ESTABLISHMENT_ITEMS: LegendItem[] = [
  {
    id: "nuevo",
    label: fieldSignalLabel("nuevo" satisfies FieldEstablishmentSignal),
    hint: "Alta reciente (móvil 14 días / resto 48 h)",
    swatch: "border-[#15803d] bg-[#dcfce7]",
  },
  {
    id: "venta",
    label: fieldSignalLabel("venta"),
    hint: "Tiene pedido reciente de campo",
    swatch: "border-[#b45309] bg-[#fef3c7]",
  },
  {
    id: "normal",
    label: fieldSignalLabel("normal"),
    hint: "Sin pedido ni alta reciente",
    swatch: "border-[#171A20] bg-white",
  },
  {
    id: "aprox",
    label: "GPS aproximado",
    hint: "Coordenada estimada, no exacta",
    swatch: "border-[#0B3A66] bg-[#FFD000]",
  },
  {
    id: "activo",
    label: "Seleccionado",
    hint: "Pin activo en el mapa",
    swatch: "border-[#C90012] bg-[#C90012]",
  },
];

const OTHER_ITEMS: LegendItem[] = [
  {
    id: "visita",
    label: "Check-in",
    hint: "Visita registrada hoy",
    swatch: "rounded-sm border-[#0B3A66] bg-[#FFD000]",
  },
  {
    id: "vendor",
    label: "Vendedor en vivo",
    hint: "Pin V · traza roja Apolo",
    swatch: "border-white bg-[#C90012] ring-2 ring-[rgba(201,0,18,0.22)]",
  },
  {
    id: "repartidor",
    label: "Repartidor en vivo",
    hint: "Pin R · traza azul logística",
    swatch: "border-white bg-[#0B3A66] ring-2 ring-[rgba(11,58,102,0.28)]",
  },
];

function Swatch({ className }: { className: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block size-3.5 shrink-0 rounded-full border-2 ${className}`}
    />
  );
}

export default function FieldMapLegend({
  compact = false,
}: {
  compact?: boolean;
}) {
  return (
    <section
      aria-label="Leyenda del mapa"
      className={`rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] ${
        compact ? "p-3" : "p-4"
      }`}
    >
      <h2 className="font-heading text-sm font-semibold text-[var(--logistica-ink)]">
        Historia de colores
      </h2>
      <p className="mt-0.5 text-xs text-[var(--logistica-muted)]">
        Qué significa cada pin en el mapa
      </p>

      <div className={compact ? "mt-3 space-y-3" : "mt-4 space-y-4"}>
        <div>
          <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-[var(--logistica-faint)]">
            Establecimientos
          </p>
          <ul className="space-y-2">
            {ESTABLISHMENT_ITEMS.map((item) => (
              <li key={item.id} className="flex items-start gap-2.5">
                <Swatch className={item.swatch} />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--logistica-ink)]">
                    {item.label}
                  </p>
                  <p className="text-[11px] leading-snug text-[var(--logistica-muted)]">
                    {item.hint}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-[var(--logistica-faint)]">
            Personal en campo
          </p>
          <ul className="space-y-2">
            {OTHER_ITEMS.map((item) => (
              <li key={item.id} className="flex items-start gap-2.5">
                <Swatch className={item.swatch} />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--logistica-ink)]">
                    {item.label}
                  </p>
                  <p className="text-[11px] leading-snug text-[var(--logistica-muted)]">
                    {item.hint}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
