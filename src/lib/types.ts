export type ScanStatus = "searching" | "scanning" | "best";

export type ScanMode = "multi" | "inspect";

/**
 * Normalized bounding box in [ymin, xmin, ymax, xmax] with values in 0..1000.
 */
export type Box2D = [number, number, number, number];

export interface DetectedItem {
  id: string;
  label: string;
  box2d: Box2D;
  score: number;
  cues: string[];
  isBest: boolean;
}

export interface AnalyzeResponse {
  productType: string;
  status: ScanStatus;
  items: DetectedItem[];
  demo?: boolean;
  mode?: ScanMode;
  model?: string;
  analyzedAt?: number;
}

export interface ScoreTone {
  label: string;
  advice: string;
  stroke: string;
  fill: string;
  glow: string;
  badgeBg: string;
  badgeText: string;
  borderClass: string;
  textClass: string;
  bgClass: string;
  barClass: string;
}

export function getScoreTone(score: number): ScoreTone {
  if (score >= 85) {
    return {
      label: "Óptimo",
      advice: "Mejor apariencia externa · Ideal para llevar",
      stroke: "#34f5a3",
      fill: "rgba(52, 245, 163, 0.14)",
      glow: "rgba(52, 245, 163, 0.55)",
      badgeBg: "rgba(6, 36, 24, 0.9)",
      badgeText: "#6efcc0",
      borderClass: "border-emerald-400/50",
      textClass: "text-emerald-300",
      bgClass: "bg-emerald-500/15",
      barClass: "bg-emerald-400",
    };
  }
  if (score >= 70) {
    return {
      label: "Bueno",
      advice: "Buen estado general · Consumir pronto",
      stroke: "#facc15",
      fill: "rgba(250, 204, 21, 0.13)",
      glow: "rgba(250, 204, 21, 0.45)",
      badgeBg: "rgba(42, 34, 6, 0.9)",
      badgeText: "#fde047",
      borderClass: "border-yellow-400/50",
      textClass: "text-yellow-300",
      bgClass: "bg-yellow-500/15",
      barClass: "bg-yellow-400",
    };
  }
  return {
    label: score >= 45 ? "Maduro" : "Con daño",
    advice:
      score >= 45
        ? "Marcas o madurez avanzada · Consumir hoy o revisar"
        : "Manchas oscuras o deterioro visible · Evitar o revisar",
    stroke: "#fb923c",
    fill: "rgba(251, 146, 60, 0.14)",
    glow: "rgba(251, 146, 60, 0.45)",
    badgeBg: "rgba(46, 20, 6, 0.9)",
    badgeText: "#fdba74",
    borderClass: "border-orange-400/50",
    textClass: "text-orange-300",
    bgClass: "bg-orange-500/15",
    barClass: "bg-orange-400",
  };
}

export function getStatusLabel(status: ScanStatus): string {
  switch (status) {
    case "scanning":
      return "Escaneando...";
    case "best":
      return "Mejor opción";
    case "searching":
    default:
      return "Buscando productos";
  }
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function sanitizeBox(raw: unknown): Box2D {
  if (!Array.isArray(raw) || raw.length !== 4) {
    return [300, 300, 650, 700];
  }
  const n = raw.map((v) => clamp(Number(v), 0, 1000));
  let [ymin, xmin, ymax, xmax] = n;
  if (ymin > ymax) [ymin, ymax] = [ymax, ymin];
  if (xmin > xmax) [xmin, xmax] = [xmax, xmin];
  if (ymax - ymin < 24) {
    const mid = (ymin + ymax) / 2;
    ymin = clamp(mid - 16, 0, 968);
    ymax = clamp(ymin + 32, 32, 1000);
  }
  if (xmax - xmin < 24) {
    const mid = (xmin + xmax) / 2;
    xmin = clamp(mid - 16, 0, 968);
    xmax = clamp(xmin + 32, 32, 1000);
  }
  return [
    Math.round(ymin),
    Math.round(xmin),
    Math.round(ymax),
    Math.round(xmax),
  ];
}

export function normalizeAnalyzeResponse(
  raw: unknown,
  fallbackMode: ScanMode = "multi"
): AnalyzeResponse {
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;

  const productType =
    typeof data.productType === "string" && data.productType.trim()
      ? data.productType.trim()
      : "Productos frescos";

  const rawItems = Array.isArray(data.items) ? data.items : [];
  const items: DetectedItem[] = rawItems.slice(0, 12).map((entry, idx) => {
    const item = (entry && typeof entry === "object" ? entry : {}) as Record<
      string,
      unknown
    >;
    const score = Math.round(clamp(Number(item.score ?? 75), 0, 100));
    const cues = Array.isArray(item.cues)
      ? item.cues
          .map((c) => (typeof c === "string" ? c.trim() : ""))
          .filter(Boolean)
          .slice(0, 3)
      : [];
    return {
      id:
        typeof item.id === "string" && item.id.trim()
          ? item.id.trim()
          : `item-${idx + 1}`,
      label:
        typeof item.label === "string" && item.label.trim()
          ? item.label.trim()
          : `Producto ${idx + 1}`,
      box2d: sanitizeBox(item.box2d),
      score,
      cues:
        cues.length > 0
          ? cues
          : score >= 85
            ? ["color uniforme", "sin manchas visibles", "piel firme aparente"]
            : score >= 70
              ? ["aspecto aceptable", "ligera variación de tono"]
              : ["posibles marcas superficiales", "revisar textura"],
      isBest: Boolean(item.isBest),
    };
  });

  if (items.length > 0) {
    let bestIndex = items.findIndex((i) => i.isBest);
    if (bestIndex === -1) {
      bestIndex = items.reduce(
        (maxIdx, item, idx, arr) =>
          item.score > arr[maxIdx].score ? idx : maxIdx,
        0
      );
    } else {
      const highestIdx = items.reduce(
        (maxIdx, item, idx, arr) =>
          item.score > arr[maxIdx].score ? idx : maxIdx,
        0
      );
      if (items[highestIdx].score > items[bestIndex].score) {
        bestIndex = highestIdx;
      }
    }
    items.forEach((item, idx) => {
      item.isBest = idx === bestIndex;
    });
  }

  const rawStatus = data.status;
  const status: ScanStatus =
    rawStatus === "searching" ||
    rawStatus === "scanning" ||
    rawStatus === "best"
      ? rawStatus
      : items.length > 0
        ? "best"
        : "searching";

  return {
    productType,
    status: items.length === 0 ? "searching" : status,
    items,
    mode: fallbackMode,
    analyzedAt: Date.now(),
  };
}
