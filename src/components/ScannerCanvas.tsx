"use client";

import { useEffect, useRef } from "react";
import {
  Box2D,
  DetectedItem,
  getScoreTone,
} from "@/lib/types";
import { mapBoxToCoverViewport, PixelRect } from "@/lib/image-utils";

interface TrackedItem {
  id: string;
  label: string;
  currentBox: Box2D;
  targetBox: Box2D;
  currentScore: number;
  targetScore: number;
  cues: string[];
  isBest: boolean;
  opacity: number;
  targetOpacity: number;
}

interface ScannerCanvasProps {
  items: DetectedItem[];
  sourceWidth: number;
  sourceHeight: number;
  isScanning: boolean;
  selectedId: string | null;
  onSelectItem?: (item: DetectedItem | null) => void;
  className?: string;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  rect: PixelRect,
  color: string,
  len: number,
  lineWidth: number
) {
  const { x, y, w, h } = rect;
  const r = Math.min(len, w * 0.28, h * 0.28);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";

  // Top-left
  ctx.beginPath();
  ctx.moveTo(x, y + r);
  ctx.lineTo(x, y + 6);
  ctx.quadraticCurveTo(x, y, x + 6, y);
  ctx.lineTo(x + r, y);
  ctx.stroke();

  // Top-right
  ctx.beginPath();
  ctx.moveTo(x + w - r, y);
  ctx.lineTo(x + w - 6, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + 6);
  ctx.lineTo(x + w, y + r);
  ctx.stroke();

  // Bottom-left
  ctx.beginPath();
  ctx.moveTo(x, y + h - r);
  ctx.lineTo(x, y + h - 6);
  ctx.quadraticCurveTo(x, y + h, x + 6, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.stroke();

  // Bottom-right
  ctx.beginPath();
  ctx.moveTo(x + w - r, y + h);
  ctx.lineTo(x + w - 6, y + h);
  ctx.quadraticCurveTo(x + w, y + h, x + w, y + h - 6);
  ctx.lineTo(x + w, y + h - r);
  ctx.stroke();

  ctx.restore();
}

export function ScannerCanvas({
  items,
  sourceWidth,
  sourceHeight,
  isScanning,
  selectedId,
  onSelectItem,
  className = "",
}: ScannerCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const trackedRef = useRef<Map<string, TrackedItem>>(new Map());
  const hitRegionsRef = useRef<Array<{ item: DetectedItem; rect: PixelRect }>>(
    []
  );
  const itemsRef = useRef<DetectedItem[]>(items);
  const sourceRef = useRef({ width: sourceWidth, height: sourceHeight });
  const scanningRef = useRef(isScanning);
  const selectedIdRef = useRef<string | null>(selectedId);
  const scanProgressRef = useRef(0);
  const scanDirRef = useRef(1);

  useEffect(() => {
    itemsRef.current = items;
    const map = trackedRef.current;
    const incomingIds = new Set(items.map((i) => i.id));

    for (const [id, existing] of map.entries()) {
      if (!incomingIds.has(id)) {
        existing.targetOpacity = 0;
      }
    }

    for (const item of items) {
      const existing = map.get(item.id);
      if (existing) {
        existing.targetBox = [...item.box2d] as Box2D;
        existing.targetScore = item.score;
        existing.label = item.label;
        existing.cues = item.cues;
        existing.isBest = item.isBest;
        existing.targetOpacity = 1;
      } else {
        map.set(item.id, {
          id: item.id,
          label: item.label,
          currentBox: [...item.box2d] as Box2D,
          targetBox: [...item.box2d] as Box2D,
          currentScore: item.score,
          targetScore: item.score,
          cues: item.cues,
          isBest: item.isBest,
          opacity: 0.05,
          targetOpacity: 1,
        });
      }
    }
  }, [items]);

  useEffect(() => {
    sourceRef.current = { width: sourceWidth, height: sourceHeight };
  }, [sourceWidth, sourceHeight]);

  useEffect(() => {
    scanningRef.current = isScanning;
  }, [isScanning]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.max(1, Math.round(rect.width * dpr));
      const nextH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    const render = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const dpr = width > 0 ? canvas.width / width : 1;

      // Always reset transform & clear full backing store cleanly (fixes iOS Safari tile artifacts)
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.shadowBlur = 0;
      ctx.shadowColor = "transparent";

      // Horizontal cyan/green scanning beam during analysis
      if (scanningRef.current) {
        scanProgressRef.current += scanDirRef.current * dt * 0.85;
        if (scanProgressRef.current >= 1) {
          scanProgressRef.current = 1;
          scanDirRef.current = -1;
        } else if (scanProgressRef.current <= 0) {
          scanProgressRef.current = 0;
          scanDirRef.current = 1;
        }

        const beamY = height * (0.1 + scanProgressRef.current * 0.76);
        const trailHeight = scanDirRef.current > 0 ? -96 : 96;

        const trail = ctx.createLinearGradient(0, beamY, 0, beamY + trailHeight);
        trail.addColorStop(0, "rgba(52, 245, 163, 0.28)");
        trail.addColorStop(0.45, "rgba(34, 211, 238, 0.10)");
        trail.addColorStop(1, "rgba(34, 211, 238, 0)");
        ctx.fillStyle = trail;
        ctx.fillRect(0, beamY, width, trailHeight);

        const lineGrad = ctx.createLinearGradient(0, 0, width, 0);
        lineGrad.addColorStop(0, "rgba(34, 211, 238, 0)");
        lineGrad.addColorStop(0.2, "rgba(34, 211, 238, 0.85)");
        lineGrad.addColorStop(0.5, "rgba(110, 252, 192, 1)");
        lineGrad.addColorStop(0.8, "rgba(34, 211, 238, 0.85)");
        lineGrad.addColorStop(1, "rgba(34, 211, 238, 0)");

        // Soft layered beam glow (no shadowBlur — avoids iOS WebKit tile bugs)
        ctx.save();
        ctx.strokeStyle = lineGrad;
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(0, beamY);
        ctx.lineTo(width, beamY);
        ctx.stroke();

        ctx.globalAlpha = 1;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(0, beamY);
        ctx.lineTo(width, beamY);
        ctx.stroke();
        ctx.restore();
      }

      // Lerp smoothing factor (framerate independent)
      const boxAlpha = 1 - Math.exp(-9.5 * dt);
      const opacityAlpha = 1 - Math.exp(-8 * dt);
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.0052);

      const tracked = trackedRef.current;
      const nextHitRegions: Array<{ item: DetectedItem; rect: PixelRect }> = [];
      const sorted = Array.from(tracked.values()).sort((a, b) =>
        a.isBest === b.isBest ? 0 : a.isBest ? 1 : -1
      );

      for (const t of sorted) {
        for (let k = 0; k < 4; k++) {
          t.currentBox[k] = lerp(t.currentBox[k], t.targetBox[k], boxAlpha);
        }
        t.currentScore = lerp(t.currentScore, t.targetScore, boxAlpha);
        t.opacity = lerp(t.opacity, t.targetOpacity, opacityAlpha);

        if (t.targetOpacity === 0 && t.opacity < 0.02) {
          tracked.delete(t.id);
          continue;
        }

        const rect = mapBoxToCoverViewport(
          t.currentBox,
          sourceRef.current.width,
          sourceRef.current.height,
          width,
          height
        );

        const displayScore = Math.round(t.currentScore);
        const tone = getScoreTone(displayScore);
        const isSelected = selectedIdRef.current === t.id;
        const cornerRadius = Math.min(rect.w, rect.h) * 0.24;

        const matchingItem = itemsRef.current.find((i) => i.id === t.id);
        if (matchingItem && t.targetOpacity > 0.5) {
          nextHitRegions.push({ item: matchingItem, rect });
        }

        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, t.opacity));

        // Soft translucent mask fill
        roundedRectPath(ctx, rect.x, rect.y, rect.w, rect.h, cornerRadius);
        ctx.fillStyle = tone.fill;
        ctx.fill();

        // Outer soft layered glow contour (no shadowBlur — 100% safe on iOS Safari)
        ctx.save();
        roundedRectPath(ctx, rect.x, rect.y, rect.w, rect.h, cornerRadius);
        ctx.strokeStyle = tone.stroke;
        ctx.globalAlpha = (t.isBest ? 0.14 + pulse * 0.08 : isSelected ? 0.14 : 0.08) * Math.max(0, Math.min(1, t.opacity));
        ctx.lineWidth = t.isBest ? 10 : 7;
        ctx.stroke();

        ctx.globalAlpha = (t.isBest ? 0.28 + pulse * 0.12 : isSelected ? 0.24 : 0.15) * Math.max(0, Math.min(1, t.opacity));
        ctx.lineWidth = t.isBest ? 5 : 4;
        ctx.stroke();

        ctx.globalAlpha = Math.max(0, Math.min(1, t.opacity));
        ctx.lineWidth = t.isBest || isSelected ? 2.4 : 1.6;
        ctx.stroke();
        ctx.restore();

        // Crisp AR corner brackets matching the item's score tone
        drawCornerBrackets(
          ctx,
          rect,
          tone.stroke,
          20,
          t.isBest || isSelected ? 3 : 2
        );

        // Label pill (best item or selected) + circular/pill score badge
        if (t.isBest) {
          const bestText = `Mejor · ${displayScore}% ${tone.label}`;
          ctx.font = "600 11.5px var(--font-geist-sans), system-ui, sans-serif";
          const textW = ctx.measureText(bestText).width;
          const pillW = textW + 28;
          const pillH = 26;
          const pillX = Math.max(
            10,
            Math.min(width - pillW - 10, rect.x + rect.w / 2 - pillW / 2)
          );
          const pillY = rect.y > 108 ? rect.y - pillH - 8 : rect.y + 10;

          ctx.save();
          roundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
          ctx.fillStyle = tone.badgeBg;
          ctx.fill();
          ctx.strokeStyle = tone.stroke;
          ctx.globalAlpha = (0.3 + pulse * 0.15) * Math.max(0, Math.min(1, t.opacity));
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.globalAlpha = Math.max(0, Math.min(1, t.opacity));
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.restore();

          // Glowing status dot
          ctx.beginPath();
          ctx.arc(pillX + 12, pillY + pillH / 2, 3.5, 0, Math.PI * 2);
          ctx.fillStyle = tone.stroke;
          ctx.fill();

          ctx.fillStyle = tone.badgeText;
          ctx.textBaseline = "middle";
          ctx.fillText(bestText, pillX + 20, pillY + pillH / 2 + 0.5);
        } else {
          // Compact circular/pill score badge in top-right corner of the item
          const badgeText = `${displayScore}%`;
          ctx.font = "600 11px var(--font-geist-sans), system-ui, sans-serif";
          const textW = ctx.measureText(badgeText).width;
          const pillW = Math.max(36, textW + 14);
          const pillH = 22;
          const pillX = Math.max(
            8,
            Math.min(width - pillW - 8, rect.x + rect.w - pillW - 6)
          );
          const pillY = Math.max(8, rect.y + 6);

          roundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
          ctx.fillStyle = tone.badgeBg;
          ctx.fill();
          ctx.strokeStyle = tone.stroke;
          ctx.lineWidth = isSelected ? 1.8 : 1.1;
          ctx.stroke();

          ctx.fillStyle = tone.badgeText;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(badgeText, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
          ctx.textAlign = "left";
        }

        ctx.restore();
      }

      hitRegionsRef.current = nextHitRegions;
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onSelectItem) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const bounds = canvas.getBoundingClientRect();
    const px = e.clientX - bounds.left;
    const py = e.clientY - bounds.top;

    // Reverse iterate so top-most / best items get hit priority
    const regions = hitRegionsRef.current;
    for (let i = regions.length - 1; i >= 0; i--) {
      const { item, rect } = regions[i];
      if (
        px >= rect.x &&
        px <= rect.x + rect.w &&
        py >= rect.y &&
        py <= rect.y + rect.h
      ) {
        onSelectItem(item);
        return;
      }
    }
    onSelectItem(null);
  };

  return (
    <canvas
      ref={canvasRef}
      onClick={handleClick}
      className={`h-full w-full touch-manipulation ${className}`}
      aria-label="Capa AR de detección de frescura"
    />
  );
}
