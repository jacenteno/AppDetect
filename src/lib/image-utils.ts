import { Box2D } from "./types";

export const MAX_CAPTURE_DIMENSION = 1024;
export const JPEG_QUALITY = 0.78;

export interface CapturedFrame {
  base64: string;
  dataUrl: string;
  width: number;
  height: number;
}

/**
 * Draws an HTMLVideoElement or HTMLImageElement to an offscreen canvas,
 * scaled down so its longest side is at most maxSize px, and encodes it as JPEG.
 */
export function captureFrameAsJpeg(
  source: HTMLVideoElement | HTMLImageElement,
  maxSize = MAX_CAPTURE_DIMENSION,
  quality = JPEG_QUALITY
): CapturedFrame | null {
  const sourceWidth =
    source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const sourceHeight =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source.naturalHeight;

  if (!sourceWidth || !sourceHeight) return null;

  const scale = Math.min(1, maxSize / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.drawImage(source, 0, 0, width, height);
  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  const commaIdx = dataUrl.indexOf(",");
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;

  return { base64, dataUrl, width, height };
}

/**
 * Reads an uploaded image File into an HTMLImageElement and compresses it to JPEG <= 1024 px.
 */
export async function compressImageFile(
  file: File,
  maxSize = MAX_CAPTURE_DIMENSION,
  quality = JPEG_QUALITY
): Promise<CapturedFrame> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error("No se pudo leer la imagen seleccionada."));
      el.src = objectUrl;
    });

    const frame = captureFrameAsJpeg(img, maxSize, quality);
    if (!frame) {
      throw new Error("No se pudo procesar la imagen.");
    }
    return frame;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface PixelRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Maps a normalized [ymin, xmin, ymax, xmax] (0..1000) box from the source frame
 * onto a viewport rendered with CSS `object-cover`.
 */
export function mapBoxToCoverViewport(
  box: Box2D,
  sourceWidth: number,
  sourceHeight: number,
  viewportWidth: number,
  viewportHeight: number
): PixelRect {
  if (
    !sourceWidth ||
    !sourceHeight ||
    !viewportWidth ||
    !viewportHeight
  ) {
    const [ymin, xmin, ymax, xmax] = box;
    return {
      x: (xmin / 1000) * viewportWidth,
      y: (ymin / 1000) * viewportHeight,
      w: ((xmax - xmin) / 1000) * viewportWidth,
      h: ((ymax - ymin) / 1000) * viewportHeight,
    };
  }

  const coverScale = Math.max(
    viewportWidth / sourceWidth,
    viewportHeight / sourceHeight
  );
  const renderedWidth = sourceWidth * coverScale;
  const renderedHeight = sourceHeight * coverScale;
  const offsetX = (viewportWidth - renderedWidth) / 2;
  const offsetY = (viewportHeight - renderedHeight) / 2;

  const [ymin, xmin, ymax, xmax] = box;
  const x = offsetX + (xmin / 1000) * renderedWidth;
  const y = offsetY + (ymin / 1000) * renderedHeight;
  const w = ((xmax - xmin) / 1000) * renderedWidth;
  const h = ((ymax - ymin) / 1000) * renderedHeight;

  return { x, y, w, h };
}
