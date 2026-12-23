import { AnalyzeResponse, Box2D, ScanMode } from "./types";

interface DemoScenario {
  productType: string;
  items: Array<{
    id: string;
    label: string;
    box2d: Box2D;
    score: number;
    cues: string[];
  }>;
}

const MULTI_SCENARIOS: DemoScenario[] = [
  {
    productType: "Aguacates Hass",
    items: [
      {
        id: "avo-1",
        label: "Aguacate #1",
        box2d: [290, 110, 535, 385],
        score: 94,
        cues: ["color uniforme", "sin manchas visibles", "piel firme aparente"],
      },
      {
        id: "avo-2",
        label: "Aguacate #2",
        box2d: [315, 420, 560, 695],
        score: 81,
        cues: ["madurez intermedia", "ligero brillo natural", "forma pareja"],
      },
      {
        id: "avo-3",
        label: "Aguacate #3",
        box2d: [575, 250, 800, 540],
        score: 64,
        cues: ["zona opaca visible", "posible golpe leve", "revisar firmeza"],
      },
      {
        id: "avo-4",
        label: "Aguacate #4",
        box2d: [565, 585, 790, 875],
        score: 88,
        cues: ["piel íntegra", "tono verde oscuro parejo", "sin arrugas"],
      },
    ],
  },
  {
    productType: "Mangos Ataulfo",
    items: [
      {
        id: "mango-1",
        label: "Mango #1",
        box2d: [275, 130, 520, 425],
        score: 76,
        cues: ["color amarillo medio", "punta ligeramente verde"],
      },
      {
        id: "mango-2",
        label: "Mango #2",
        box2d: [295, 470, 555, 810],
        score: 92,
        cues: [
          "tono dorado uniforme",
          "sin manchas visibles",
          "piel tensa aparente",
        ],
      },
      {
        id: "mango-3",
        label: "Mango #3",
        box2d: [580, 300, 810, 640],
        score: 67,
        cues: ["pecas oscuras leves", "textura algo arrugada"],
      },
    ],
  },
  {
    productType: "Tomates Roma",
    items: [
      {
        id: "tom-1",
        label: "Tomate #1",
        box2d: [310, 145, 520, 395],
        score: 89,
        cues: ["rojo intenso parejo", "superficie brillante", "sin grietas"],
      },
      {
        id: "tom-2",
        label: "Tomate #2",
        box2d: [305, 430, 525, 680],
        score: 95,
        cues: ["color uniforme", "sin manchas visibles", "piel firme aparente"],
      },
      {
        id: "tom-3",
        label: "Tomate #3",
        box2d: [555, 220, 775, 485],
        score: 73,
        cues: ["leve zona clara", "forma regular"],
      },
      {
        id: "tom-4",
        label: "Tomate #4",
        box2d: [550, 525, 765, 800],
        score: 62,
        cues: ["marca superficial visible", "posible sobre-madurez"],
      },
    ],
  },
];

const INSPECT_SCENARIOS: DemoScenario[] = [
  {
    productType: "Aguacate en mano",
    items: [
      {
        id: "hand-avo",
        label: "Aguacate en mano",
        box2d: [255, 225, 710, 775],
        score: 93,
        cues: ["sin manchas visibles", "color uniforme", "piel firme aparente"],
      },
    ],
  },
  {
    productType: "Manzana Gala",
    items: [
      {
        id: "hand-apple",
        label: "Manzana en mano",
        box2d: [270, 240, 695, 760],
        score: 91,
        cues: [
          "cáscara brillante y lisa",
          "sin golpes aparentes",
          "tono rojo homogéneo",
        ],
      },
    ],
  },
  {
    productType: "Mango en mano",
    items: [
      {
        id: "hand-mango",
        label: "Mango en mano",
        box2d: [250, 215, 725, 785],
        score: 79,
        cues: [
          "color dorado en desarrollo",
          "piel sin grietas",
          "ligero tono verde en base",
        ],
      },
    ],
  },
];

function jitterBox(box: Box2D, amplitude = 10): Box2D {
  const shift = () => Math.round((Math.random() - 0.5) * 2 * amplitude);
  const dy = shift();
  const dx = shift();
  const ymin = Math.max(20, Math.min(920, box[0] + dy));
  const xmin = Math.max(20, Math.min(920, box[1] + dx));
  const ymax = Math.max(ymin + 60, Math.min(980, box[2] + dy));
  const xmax = Math.max(xmin + 60, Math.min(980, box[3] + dx));
  return [ymin, xmin, ymax, xmax];
}

export function getDemoAnalysis(
  mode: ScanMode = "multi",
  scenarioIndex?: number
): AnalyzeResponse {
  const pool = mode === "inspect" ? INSPECT_SCENARIOS : MULTI_SCENARIOS;
  const idx =
    typeof scenarioIndex === "number" && Number.isFinite(scenarioIndex)
      ? Math.abs(Math.floor(scenarioIndex)) % pool.length
      : Math.floor(Math.random() * pool.length);

  const chosen = pool[idx];
  const jitter = mode === "inspect" ? 6 : 8;

  const items = chosen.items.map((item) => {
    const scoreDelta = Math.round((Math.random() - 0.5) * 2);
    const score = Math.max(40, Math.min(98, item.score + scoreDelta));
    return {
      ...item,
      box2d: jitterBox(item.box2d, jitter),
      score,
      isBest: false,
    };
  });

  const bestIndex = items.reduce(
    (maxIdx, item, i, arr) => (item.score > arr[maxIdx].score ? i : maxIdx),
    0
  );
  items.forEach((item, i) => {
    item.isBest = i === bestIndex;
  });

  return {
    productType: chosen.productType,
    status: "best",
    items,
    demo: true,
    mode,
    model: "demo-simulator",
    analyzedAt: Date.now(),
  };
}
