"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Hand,
  RefreshCw,
  ScanLine,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  AnalyzeResponse,
  DetectedItem,
  ScanMode,
  ScanStatus,
  getScoreTone,
  getStatusLabel,
} from "@/lib/types";
import {
  captureFrameAsJpeg,
  compressImageFile,
} from "@/lib/image-utils";
import { ScannerCanvas } from "./ScannerCanvas";

type CameraState = "initializing" | "active" | "denied" | "error";

export function FreshScanner() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inFlightRef = useRef(false);
  const scenarioCursorRef = useRef(0);

  const [cameraState, setCameraState] = useState<CameraState>("initializing");
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(
    null
  );
  const [uploadedBase64, setUploadedBase64] = useState<string | null>(null);
  const [sourceSize, setSourceSize] = useState({ width: 0, height: 0 });

  const [status, setStatus] = useState<ScanStatus>("searching");
  const [isScanning, setIsScanning] = useState(false);
  const [autoScan, setAutoScan] = useState(false);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  const [selectedItem, setSelectedItem] = useState<DetectedItem | null>(null);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [scannedTotal, setScannedTotal] = useState(0);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraState("error");
      setCameraError(
        "Este navegador no admite acceso directo a la cámara. Puedes subir una foto para probar."
      );
      return;
    }

    setCameraState("initializing");
    setCameraError(null);
    stopCamera();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 1920 },
        },
        audio: false,
      });

      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => {});
        if (video.videoWidth && video.videoHeight) {
          setSourceSize({ width: video.videoWidth, height: video.videoHeight });
        }
      }
      setCameraState("active");
    } catch (err) {
      const domErr = err as DOMException;
      if (
        domErr?.name === "NotAllowedError" ||
        domErr?.name === "PermissionDeniedError"
      ) {
        setCameraState("denied");
        setCameraError(
          "Permiso de cámara denegado. Habilítalo en los ajustes del navegador o sube una foto."
        );
      } else {
        setCameraState("error");
        setCameraError(
          "No se detectó una cámara disponible. Usa el botón para subir una foto desde tu dispositivo."
        );
      }
    }
  }, [stopCamera]);

  useEffect(() => {
    let active = true;
    const id = window.setTimeout(() => {
      if (active) {
        void startCamera();
      }
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(id);
      stopCamera();
    };
  }, [startCamera, stopCamera]);

  const handleVideoMetadata = () => {
    const video = videoRef.current;
    if (video && video.videoWidth && video.videoHeight) {
      setSourceSize({ width: video.videoWidth, height: video.videoHeight });
    }
  };

  const analyzeFrame = useCallback(
    async (mode: ScanMode = "multi", explicitBase64?: string) => {
      if (inFlightRef.current) return;

      let base64 = explicitBase64 ?? uploadedBase64;
      if (!base64) {
        const video = videoRef.current;
        if (video && video.readyState >= 2) {
          const captured = captureFrameAsJpeg(video);
          if (captured) {
            base64 = captured.base64;
            setSourceSize({ width: captured.width, height: captured.height });
          }
        }
      }

      // If no live frame yet, allow demo fallback request only if user explicitly tapped scan
      inFlightRef.current = true;
      setIsScanning(true);
      setStatus("scanning");
      setApiError(null);

      try {
        const res = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageBase64: base64 ?? "",
            mode,
            scenarioIndex: scenarioCursorRef.current++,
          }),
        });

        const payload = await res.json();
        if (!res.ok) {
          throw new Error(
            payload?.error || "No se pudo analizar la imagen en este momento."
          );
        }

        const data = payload as AnalyzeResponse;
        setResult(data);
        setScannedTotal((prev) => prev + data.items.length);

        if (data.items.length > 0) {
          setStatus("best");
          const best = data.items.find((i) => i.isBest) ?? data.items[0];
          if (mode === "inspect") {
            setSelectedItem(best);
            setInspectOpen(true);
          } else if (inspectOpen) {
            setSelectedItem(best);
          }
        } else {
          setStatus("searching");
          setSelectedItem(null);
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Error inesperado al analizar el frame.";
        setApiError(msg);
        setStatus("searching");
      } finally {
        inFlightRef.current = false;
        setIsScanning(false);
      }
    },
    [uploadedBase64, inspectOpen]
  );

  // Auto-scan every 2 seconds without overlapping requests
  useEffect(() => {
    if (!autoScan) return;
    if (!uploadedBase64 && cameraState !== "active") return;

    const timer = setInterval(() => {
      if (!inFlightRef.current) {
        void analyzeFrame("multi");
      }
    }, 2000);

    return () => clearInterval(timer);
  }, [autoScan, cameraState, uploadedBase64, analyzeFrame]);

  const handleUploadChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      setAutoScan(false);
      setApiError(null);
      const compressed = await compressImageFile(file);
      setUploadedPreviewUrl(compressed.dataUrl);
      setUploadedBase64(compressed.base64);
      setSourceSize({ width: compressed.width, height: compressed.height });
      await analyzeFrame("multi", compressed.base64);
    } catch (err) {
      setApiError(
        err instanceof Error ? err.message : "Error al cargar la imagen."
      );
    }
  };

  const clearUploadedPhoto = () => {
    setUploadedPreviewUrl(null);
    setUploadedBase64(null);
    setResult(null);
    setSelectedItem(null);
    setInspectOpen(false);
    setStatus("searching");
    const video = videoRef.current;
    if (video && video.videoWidth && video.videoHeight) {
      setSourceSize({ width: video.videoWidth, height: video.videoHeight });
    } else if (cameraState !== "active") {
      void startCamera();
    }
  };

  const handleInspectClick = () => {
    setAutoScan(false);
    void analyzeFrame("inspect");
  };

  const handleCanvasSelect = (item: DetectedItem | null) => {
    if (!item) {
      setInspectOpen(false);
      setSelectedItem(null);
      return;
    }
    setSelectedItem(item);
    setInspectOpen(true);
  };

  const bestScore = useMemo(() => {
    if (!result || result.items.length === 0) return 0;
    return Math.max(...result.items.map((item) => item.score));
  }, [result]);

  const activeItems = result?.items ?? [];
  const activeInspectItem =
    selectedItem ?? activeItems.find((i) => i.isBest) ?? activeItems[0] ?? null;

  const isCameraUnavailable =
    !uploadedPreviewUrl && (cameraState === "denied" || cameraState === "error");

  return (
    <div className="relative mx-auto flex h-[100dvh] w-full max-w-[480px] flex-col overflow-hidden bg-[#05080b] text-white sm:my-0 sm:max-w-none md:my-auto md:h-[100dvh]">
      {/* Hidden file input for desktop/gallery photo testing */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleUploadChange}
        className="hidden"
      />

      {/* Fullscreen Media Viewport (9:16 mobile-first, full bleed) */}
      <div className="relative flex-1 overflow-hidden bg-[#070b0f]">
        {/* Live Rear Camera Video */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          onLoadedMetadata={handleVideoMetadata}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
            uploadedPreviewUrl || cameraState !== "active"
              ? "opacity-0 pointer-events-none"
              : "opacity-100"
          }`}
        />

        {/* Uploaded Photo Preview (for desktop testing or gallery photos) */}
        {uploadedPreviewUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={uploadedPreviewUrl}
            alt="Foto seleccionada para análisis"
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}

        {/* Subtle AR vignette gradient so glass HUD stays readable */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_45%,rgba(3,7,12,0.58)_100%)]" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/70 via-black/25 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/85 via-black/45 to-transparent" />

        {/* Synchronized AR Canvas Overlay (normalized 0..1000 + lerp smoothing) */}
        <div className="absolute inset-0 z-10">
          <ScannerCanvas
            items={activeItems}
            sourceWidth={sourceSize.width}
            sourceHeight={sourceSize.height}
            isScanning={isScanning}
            selectedId={inspectOpen ? activeInspectItem?.id ?? null : null}
            onSelectItem={handleCanvasSelect}
          />
        </div>

        {/* Camera Permission Denied / Unavailable Fallback */}
        {isCameraUnavailable && !result && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center px-6 text-center">
            <div className="w-full max-w-xs rounded-3xl border border-white/15 bg-black/60 p-6 backdrop-blur-xl shadow-2xl">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-orange-400/30 bg-orange-500/15 text-orange-300">
                <CameraOff className="h-7 w-7" />
              </div>
              <h2 className="text-lg font-semibold tracking-tight text-white">
                {cameraState === "denied"
                  ? "Cámara sin permiso"
                  : "Cámara no disponible"}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-zinc-300">
                {cameraError}
              </p>
              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-400 px-4 py-3 text-sm font-semibold text-zinc-950 transition active:scale-[0.98]"
                >
                  <Upload className="h-4 w-4" />
                  Subir foto
                </button>
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10 active:scale-[0.98]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reintentar cámara
                </button>
                <button
                  type="button"
                  onClick={() => void analyzeFrame("multi")}
                  className="mt-1 text-[11px] font-medium text-emerald-300/90 underline underline-offset-4 transition hover:text-emerald-200"
                >
                  Probar vista DEMO
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Top Compact Glassmorphism HUD Pill */}
        <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex flex-col items-center px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <div className="pointer-events-auto flex w-full max-w-md items-center justify-between gap-2 rounded-full border border-white/15 bg-zinc-950/65 px-3 py-2 shadow-[0_8px_32px_rgba(0,0,0,0.45)] backdrop-blur-xl">
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="relative flex h-2.5 w-2.5 shrink-0 items-center justify-center">
                {(status === "scanning" || status === "best") && (
                  <span
                    className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${
                      status === "scanning" ? "bg-cyan-400" : "bg-emerald-400"
                    }`}
                  />
                )}
                <span
                  className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                    status === "scanning"
                      ? "bg-cyan-400"
                      : status === "best"
                        ? "bg-emerald-400"
                        : "bg-zinc-400"
                  }`}
                />
              </span>
              <span className="whitespace-nowrap text-[11px] font-semibold tracking-tight text-white">
                {getStatusLabel(status)}
              </span>
              {result?.demo && (
                <span className="shrink-0 rounded-full border border-cyan-400/40 bg-cyan-400/15 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-cyan-200">
                  DEMO
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1 rounded-full bg-white/5 px-2.5 py-1 text-[10px] font-medium whitespace-nowrap text-zinc-200">
              <span>
                {scannedTotal}
                <span className="hidden min-[400px]:inline"> escaneados</span>
              </span>
              <span className="text-zinc-500">·</span>
              <span
                className={
                  bestScore >= 85
                    ? "text-emerald-300 font-semibold"
                    : bestScore >= 70
                      ? "text-yellow-300 font-semibold"
                      : "text-zinc-300"
                }
              >
                mejor {bestScore}%
              </span>
            </div>
          </div>

          {/* Product Category Micro-Chip */}
          {result?.productType && (
            <div className="mt-2 flex items-center gap-1.5 rounded-full border border-white/10 bg-black/55 px-3 py-1 text-[11px] text-zinc-200 backdrop-blur-md">
              <Sparkles className="h-3 w-3 text-emerald-300" />
              <span>{result.productType}</span>
              {uploadedPreviewUrl && (
                <button
                  type="button"
                  onClick={clearUploadedPhoto}
                  className="pointer-events-auto ml-1 rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] text-zinc-100 hover:bg-white/20"
                >
                  Cámara
                </button>
              )}
            </div>
          )}

          {/* Clear DEMO warning banner */}
          {result?.demo && (
            <div className="mt-1.5 rounded-full border border-cyan-400/30 bg-zinc-950/75 px-3 py-1 text-[10px] text-cyan-100/90 backdrop-blur-md">
              Modo simulación · Falta <code className="font-mono text-cyan-300">GEMINI_API_KEY</code> en Vercel
            </div>
          )}

          {/* API Error Toast */}
          {apiError && (
            <div className="pointer-events-auto mt-2 max-w-sm rounded-2xl border border-orange-400/35 bg-zinc-950/85 px-3.5 py-2 text-center text-[11px] text-orange-200 backdrop-blur-md">
              {apiError}
            </div>
          )}
        </header>

        {/* Inspect-in-Hand / Selected Item Visual Cues Card */}
        {inspectOpen && activeInspectItem && (
          <div className="absolute inset-x-3 bottom-48 z-30 mx-auto max-w-md">
            {(() => {
              const tone = getScoreTone(activeInspectItem.score);
              return (
                <div className="rounded-3xl border border-white/15 bg-zinc-950/85 p-4 shadow-2xl backdrop-blur-xl">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white">
                          {activeInspectItem.label}
                        </span>
                        {activeInspectItem.isBest && (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${tone.borderClass} ${tone.bgClass} ${tone.textClass}`}
                          >
                            Mejor opción
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-400">
                        Frescura visual estimada ·{" "}
                        <span className={`font-medium ${tone.textClass}`}>
                          {tone.label}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-1 text-xs font-bold ${tone.borderClass} ${tone.bgClass} ${tone.textClass}`}
                      >
                        {activeInspectItem.score}%
                      </span>
                      <button
                        type="button"
                        onClick={() => setInspectOpen(false)}
                        aria-label="Cerrar inspección"
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-zinc-300 transition hover:bg-white/20"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Visual Freshness Meter */}
                  <div className="mt-2.5">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${tone.barClass}`}
                        style={{ width: `${Math.max(4, Math.min(100, activeInspectItem.score))}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] text-zinc-300">
                      {tone.advice}
                    </p>
                  </div>

                  <ul className="mt-2.5 flex flex-wrap gap-1.5">
                    {activeInspectItem.cues.slice(0, 3).map((cue, idx) => (
                      <li
                        key={`${activeInspectItem.id}-cue-${idx}`}
                        className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-100"
                      >
                        <CheckCircle2 className={`h-3 w-3 ${tone.textClass}`} />
                        <span>{cue}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })()}
          </div>
        )}

        {/* Bottom Glassmorphism Controls Dock */}
        <footer className="absolute inset-x-0 bottom-0 z-30 flex flex-col items-center px-4 pb-[max(0.9rem,env(safe-area-inset-bottom))]">
          {/* Compact Score Meaning Legend (always clear what % means) */}
          {activeItems.length > 0 && !inspectOpen && (
            <div className="mb-2 flex flex-col items-center gap-1">
              <div className="flex items-center gap-2.5 rounded-full border border-white/10 bg-zinc-950/70 px-3 py-1 text-[10px] text-zinc-200 backdrop-blur-md">
                <span className="font-medium text-zinc-400">Frescura:</span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  85+ Óptimo
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-yellow-400" />
                  70–84 Bueno
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-orange-400" />
                  &lt;70 Maduro
                </span>
              </div>
              <span className="text-[10px] text-zinc-300/80">
                Toca cualquier % para ver por qué
              </span>
            </div>
          )}

          {/* Auto-scan / Upload / Capture / Inspect Dock */}
          <div className="flex w-full max-w-md items-center justify-between gap-2 rounded-3xl border border-white/15 bg-zinc-950/70 px-3 py-2.5 shadow-[0_12px_40px_rgba(0,0,0,0.55)] backdrop-blur-xl">
            {/* Upload Photo / Back to Camera */}
            <button
              type="button"
              onClick={() =>
                uploadedPreviewUrl
                  ? clearUploadedPhoto()
                  : fileInputRef.current?.click()
              }
              className="flex flex-1 flex-col items-center gap-1 rounded-2xl py-2 text-zinc-200 transition hover:bg-white/10 active:scale-95"
              title={uploadedPreviewUrl ? "Volver a cámara" : "Subir foto"}
            >
              {uploadedPreviewUrl ? (
                <Camera className="h-5 w-5 text-emerald-300" />
              ) : (
                <Upload className="h-5 w-5" />
              )}
              <span className="text-[10px] font-medium">
                {uploadedPreviewUrl ? "Cámara" : "Foto"}
              </span>
            </button>

            {/* Auto-scan every 2s toggle */}
            <button
              type="button"
              onClick={() => setAutoScan((prev) => !prev)}
              className={`flex flex-1 flex-col items-center gap-1 rounded-2xl py-2 transition active:scale-95 ${
                autoScan
                  ? "bg-cyan-400/20 text-cyan-200 ring-1 ring-cyan-400/40"
                  : "text-zinc-200 hover:bg-white/10"
              }`}
              aria-pressed={autoScan}
            >
              <ScanLine
                className={`h-5 w-5 ${autoScan ? "animate-pulse" : ""}`}
              />
              <span className="text-[10px] font-medium">
                {autoScan ? "Auto ON" : "Auto 2s"}
              </span>
            </button>

            {/* Primary Capture Shutter Button */}
            <button
              type="button"
              onClick={() => void analyzeFrame("multi")}
              disabled={isScanning}
              aria-label="Capturar y analizar productos"
              className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-emerald-300/80 bg-white/10 p-1 shadow-[0_0_24px_rgba(52,245,163,0.35)] transition active:scale-95 disabled:opacity-70"
            >
              <span
                className={`flex h-full w-full items-center justify-center rounded-full transition ${
                  isScanning
                    ? "bg-cyan-400 animate-pulse"
                    : "bg-gradient-to-tr from-emerald-400 to-cyan-300"
                }`}
              >
                <Camera className="h-6 w-6 text-zinc-950" />
              </span>
            </button>

            {/* Inspect single item in hand */}
            <button
              type="button"
              onClick={handleInspectClick}
              disabled={isScanning}
              className={`flex flex-1 flex-col items-center gap-1 rounded-2xl py-2 transition active:scale-95 disabled:opacity-60 ${
                inspectOpen
                  ? "bg-emerald-400/20 text-emerald-200 ring-1 ring-emerald-400/40"
                  : "text-zinc-200 hover:bg-white/10"
              }`}
            >
              <Hand className="h-5 w-5" />
              <span className="text-[10px] font-medium">En mano</span>
            </button>

            {/* Brand / Quick Info chip */}
            <div className="flex flex-1 flex-col items-center justify-center gap-0.5 py-1 text-center">
              <span className="text-[9px] font-bold tracking-widest text-emerald-300">
                FRESH
              </span>
              <span className="text-[9px] font-medium tracking-wider text-zinc-400">
                SCAN AI
              </span>
            </div>
          </div>

          {/* Discrete visual-estimation disclaimer */}
          <p className="mt-2 max-w-sm text-center text-[10px] leading-tight text-zinc-400/90">
            Estimación visual con IA · No mide dulzura ni peso interno real.
          </p>
        </footer>
      </div>
    </div>
  );
}
