import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { getDemoAnalysis } from "@/lib/demo-data";
import { normalizeAnalyzeResponse, ScanMode } from "@/lib/types";

export const maxDuration = 25;

const MAX_BASE64_LENGTH = 5_500_000; // ~4 MB JPEG

const ANALYSIS_SCHEMA = {
  type: "object",
  properties: {
    productType: {
      type: "string",
      description:
        "Nombre corto en español del producto predominante (ej. 'Aguacates Hass', 'Tomates Roma'). Si no hay frutas o verduras, usar 'Sin productos'.",
    },
    status: {
      type: "string",
      enum: ["searching", "scanning", "best"],
      description:
        "Usar 'best' si se detectaron productos y se eligió el mejor; 'searching' si no hay frutas/verduras visibles.",
    },
    items: {
      type: "array",
      description: "Lista de frutas o verduras visibles en la imagen.",
      items: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "Identificador corto estable (ej. 'item-1', 'item-2').",
          },
          label: {
            type: "string",
            description: "Etiqueta corta en español (ej. 'Aguacate #1').",
          },
          box2d: {
            type: "array",
            items: { type: "number" },
            minItems: 4,
            maxItems: 4,
            description:
              "Coordenadas normalizadas 0 a 1000 en formato [ymin, xmin, ymax, xmax].",
          },
          score: {
            type: "number",
            description:
              "Puntaje visual estimado de frescura/apariencia entre 0 y 100.",
          },
          cues: {
            type: "array",
            items: { type: "string" },
            description:
              "2 a 3 señales visuales breves en español (ej. 'sin manchas visibles', 'color uniforme', 'piel firme aparente').",
          },
          isBest: {
            type: "boolean",
            description: "true únicamente para el ejemplar con mejor puntaje.",
          },
        },
        required: ["id", "label", "box2d", "score", "cues", "isBest"],
      },
    },
  },
  required: ["productType", "status", "items"],
};

function stripDataUrlPrefix(input: string): {
  base64: string;
  mimeType: string;
} {
  const trimmed = input.trim();
  const match = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], base64: match[2] };
  }
  return { mimeType: "image/jpeg", base64: trimmed };
}

function buildPrompt(mode: ScanMode): string {
  const rubric = [
    "RÚBRICA DE 'score' (0–100 = FRESCURA VISUAL EXTERNA ESTIMADA):",
    "- 85–100 (Óptimo): piel intacta, color uniforme, sin manchas oscuras ni golpes visibles.",
    "- 70–84 (Bueno): buen estado general, pequeñas pecas o inicio normal de madurez, apto para consumir pronto.",
    "- 45–69 (Maduro / Regular): manchas marrones visibles, marcas superficiales o madurez avanzada.",
    "- 0–44 (Con daño): zonas negras extensas, grietas abiertas o deterioro evidente.",
    "Sé consistente: piezas con apariencia similar deben tener puntajes cercanos (diferencia pequeña).",
  ].join(" ");

  if (mode === "inspect") {
    return [
      "Eres FreshScan AI, un asistente de inspección visual de frutas y verduras.",
      "Analiza el producto principal sostenido en la mano o en primer plano en esta imagen.",
      "Devuelve máximo 1 objeto en `items` (o 0 si no hay ninguna fruta o verdura visible).",
      rubric,
      "Incluye exactamente 2 o 3 señales visuales cortas en español en `cues` que justifiquen el puntaje (ej: 'sin manchas visibles', 'color uniforme', 'piel firme aparente').",
      "Usa `box2d` en coordenadas normalizadas de 0 a 1000: [ymin, xmin, ymax, xmax].",
      "Recuerda que esto es únicamente una estimación visual externa; no inventes mediciones de dulzura ni peso interno.",
    ].join(" ");
  }

  return [
    "Eres FreshScan AI, un escáner AR en tiempo real de frutas y verduras.",
    "Detecta hasta 5 frutas o verduras claramente visibles y diferenciables en la imagen (evita duplicar o solapar demasiado las cajas).",
    rubric,
    "Para cada una devuelve su caja `box2d` normalizada de 0 a 1000 en formato [ymin, xmin, ymax, xmax], su `score` de frescura visual (0-100) y 2 a 3 señales visuales cortas en español en `cues` que expliquen ese puntaje.",
    "Marca con `isBest: true` únicamente al ejemplar con mayor puntaje visual (el resto en `false`).",
    "Usa `status: 'best'` si detectas al menos 1 producto, o `status: 'searching'` con `items: []` si no hay frutas ni verduras visibles.",
    "Evalúa solo apariencia visual externa. No afirmes dulzura ni peso interno real.",
  ].join(" ");
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      imageBase64?: string;
      mode?: string;
      scenarioIndex?: number;
    };

    const mode: ScanMode = body.mode === "inspect" ? "inspect" : "multi";
    const apiKey = process.env.GEMINI_API_KEY?.trim();

    // DEMO mode when GEMINI_API_KEY is not configured
    if (!apiKey) {
      await new Promise((resolve) => setTimeout(resolve, 420));
      return NextResponse.json(getDemoAnalysis(mode, body.scenarioIndex));
    }

    if (!body.imageBase64 || typeof body.imageBase64 !== "string") {
      return NextResponse.json(
        { error: "No se recibió la imagen para analizar." },
        { status: 400 }
      );
    }

    if (body.imageBase64.length > MAX_BASE64_LENGTH) {
      return NextResponse.json(
        {
          error:
            "La imagen excede el límite permitido. Usa una captura comprimida (máx. 1024 px).",
        },
        { status: 413 }
      );
    }

    const { base64, mimeType } = stripDataUrlPrefix(body.imageBase64);
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-helium";

    const ai = new GoogleGenAI({ apiKey });
    const interaction = await ai.interactions.create({
      model,
      store: false,
      input: [
        {
          type: "image",
          mime_type: mimeType,
          data: base64,
        },
        {
          type: "text",
          text: buildPrompt(mode),
        },
      ],
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: ANALYSIS_SCHEMA,
      },
      generation_config: {
        temperature: 0.2,
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return NextResponse.json(
        { error: "Gemini no devolvió resultados para este frame." },
        { status: 502 }
      );
    }

    let parsed: unknown;
    try {
      const cleaned = rawText
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "");
      parsed = JSON.parse(cleaned);
    } catch {
      return NextResponse.json(
        { error: "La respuesta de Gemini no tuvo formato JSON válido." },
        { status: 502 }
      );
    }

    const normalized = normalizeAnalyzeResponse(parsed, mode);
    normalized.demo = false;
    normalized.model = model;

    return NextResponse.json(normalized);
  } catch (err) {
    console.error("[FreshScan /api/analyze error]", err);
    return NextResponse.json(
      {
        error:
          "No se pudo completar el análisis con Gemini. Verifica tu clave GEMINI_API_KEY o intenta de nuevo.",
      },
      { status: 502 }
    );
  }
}
