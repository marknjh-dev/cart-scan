import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Flashlight,
  FlashlightOff,
  ImagePlus,
  Keyboard,
  ScanBarcode,
  ScanText,
  ZoomIn,
} from 'lucide-react';
import { decodeBarcodeFromCanvas } from '../services/barcodeScanner';
import { cropSourceToCanvas, preprocessShelfTag } from '../services/imagePreprocess';
import { ocrEngine } from '../services/ocrEngine';
import { parseShelfTag } from '../services/tagParser';
import type {
  BarcodeResult,
  CameraSubMode,
  CurrencyCode,
  NormalizedCropRect,
  ScanCaptureResult,
} from '../types/models';

interface CameraScannerProps {
  currency: CurrencyCode;
  subMode: CameraSubMode;
  onSubModeChange: (mode: CameraSubMode) => void;
  onScanComplete: (result: ScanCaptureResult) => void;
  onBarcodeDetected: (barcode: BarcodeResult) => void;
  onSwitchToPhoto: () => void;
  onSwitchToManual: () => void;
  attachedBarcode?: string;
}

interface ZoomCapability {
  min: number;
  max: number;
  step: number;
}

export function CameraScanner({
  currency,
  subMode,
  onSubModeChange,
  onScanComplete,
  onBarcodeDetected,
  onSwitchToPhoto,
  onSwitchToManual,
  attachedBarcode,
}: CameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanLoopTimerRef = useRef<number | null>(null);
  const lastBarcodeAtRef = useRef<{ code: string; at: number } | null>(null);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomCap, setZoomCap] = useState<ZoomCapability | null>(null);
  const [zoomVal, setZoomVal] = useState(1);
  const [busy, setBusy] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);

  // Viewfinder vertical bounds (0..1 of stage height)
  const [boxTop, setBoxTop] = useState(0.28);
  const [boxHeight, setBoxHeight] = useState(0.42);
  const dragRef = useRef<{ edge: 'top' | 'bottom'; startY: number; initTop: number; initHeight: number } | null>(null);

  const stopStream = useCallback(() => {
    if (scanLoopTimerRef.current !== null) {
      window.clearTimeout(scanLoopTimerRef.current);
      scanLoopTimerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    trackRef.current = null;
    setCameraReady(false);
    setTorchOn(false);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function startCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Live camera access is unavailable in this browser or context.');
        return;
      }

      try {
        setCameraError(null);
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });

        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }

        streamRef.current = stream;
        const [videoTrack] = stream.getVideoTracks();
        trackRef.current = videoTrack ?? null;

        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const caps = videoTrack.getCapabilities() as {
            torch?: boolean;
            zoom?: { min?: number; max?: number; step?: number };
          };
          setTorchSupported(Boolean(caps.torch));
          if (caps.zoom && typeof caps.zoom.max === 'number' && typeof caps.zoom.min === 'number' && caps.zoom.max > caps.zoom.min) {
            setZoomCap({
              min: caps.zoom.min,
              max: caps.zoom.max,
              step: caps.zoom.step && caps.zoom.step > 0 ? caps.zoom.step : 0.1,
            });
            setZoomVal(caps.zoom.min);
          } else {
            setZoomCap(null);
          }
        }

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
          setCameraReady(true);
        }
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Camera permission denied. Use Photo Fallback or Type Price instead.'
            : 'Could not open rear camera. Try Photo Fallback or Type Price.';
        setCameraError(msg);
      }
    }

    void startCamera();
    return () => {
      cancelled = true;
      stopStream();
    };
  }, [stopStream]);

  // Compute video-relative normalized crop matching object-fit: cover
  const getVideoCropRect = useCallback((): NormalizedCropRect => {
    const video = videoRef.current;
    const stage = stageRef.current;
    if (!video || !stage || !video.videoWidth || !video.videoHeight) {
      return { x: 0.08, y: boxTop, width: 0.84, height: boxHeight };
    }

    const stageRect = stage.getBoundingClientRect();
    const sW = stageRect.width || 1;
    const sH = stageRect.height || 1;
    const vW = video.videoWidth;
    const vH = video.videoHeight;

    const scale = Math.max(sW / vW, sH / vH);
    const renderedW = vW * scale;
    const renderedH = vH * scale;
    const offsetX = (renderedW - sW) / 2;
    const offsetY = (renderedH - sH) / 2;

    const vfX = sW * 0.08;
    const vfW = sW * 0.84;
    const vfY = sH * boxTop;
    const vfH = sH * boxHeight;

    const x = Math.max(0, Math.min(1, (vfX + offsetX) / renderedW));
    const y = Math.max(0, Math.min(1, (vfY + offsetY) / renderedH));
    const width = Math.max(0.05, Math.min(1 - x, vfW / renderedW));
    const height = Math.max(0.05, Math.min(1 - y, vfH / renderedH));

    return { x, y, width, height };
  }, [boxHeight, boxTop]);

  // Continuous live barcode scan loop when subMode === 'barcode'
  useEffect(() => {
    if (!cameraReady || subMode !== 'barcode') return;
    let active = true;

    const tick = async () => {
      if (!active) return;
      const video = videoRef.current;
      if (video && video.readyState >= 2) {
        try {
          const crop = getVideoCropRect();
          const canvas = cropSourceToCanvas(video, crop, 960);
          const result = await decodeBarcodeFromCanvas(canvas);
          if (result && active) {
            const now = Date.now();
            const last = lastBarcodeAtRef.current;
            if (!last || last.code !== result.rawValue || now - last.at > 2000) {
              lastBarcodeAtRef.current = { code: result.rawValue, at: now };
              if (navigator.vibrate) navigator.vibrate(50);
              onBarcodeDetected(result);
            }
          }
        } catch {
          // ignore transient frame errors
        }
      }
      if (active) {
        scanLoopTimerRef.current = window.setTimeout(tick, 240);
      }
    };

    scanLoopTimerRef.current = window.setTimeout(tick, 180);
    return () => {
      active = false;
      if (scanLoopTimerRef.current !== null) {
        window.clearTimeout(scanLoopTimerRef.current);
        scanLoopTimerRef.current = null;
      }
    };
  }, [cameraReady, getVideoCropRect, onBarcodeDetected, subMode]);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleZoomChange = async (value: number) => {
    setZoomVal(value);
    const track = trackRef.current;
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [{ zoom: value } as MediaTrackConstraintSet],
      });
    } catch {
      // ignore unsupported zoom constraint error
    }
  };

  const handleScanPrice = async () => {
    const video = videoRef.current;
    if (!video || !cameraReady || busy) return;
    setBusy(true);
    setStatusText('Reading price tag…');
    try {
      const crop = getVideoCropRect();
      const { ocrCanvas, previewDataUrl } = preprocessShelfTag(video, crop);
      const ocrResult = await ocrEngine.recognizeShelfTag(ocrCanvas);
      const parsed = parseShelfTag(ocrResult, currency);
      onScanComplete({
        source: 'camera-ocr',
        parsed,
        previewDataUrl,
        durationMs: ocrResult.durationMs,
      });
      setStatusText(null);
    } catch (err) {
      setStatusText(err instanceof Error ? err.message : 'Scan failed. Try again.');
      window.setTimeout(() => setStatusText(null), 2500);
    } finally {
      setBusy(false);
    }
  };

  const handleResizePointerDown = (edge: 'top' | 'bottom', e: React.PointerEvent) => {
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { edge, startY: e.clientY, initTop: boxTop, initHeight: boxHeight };
  };

  const handleResizePointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    const stage = stageRef.current;
    if (!drag || !stage) return;
    const stageH = stage.getBoundingClientRect().height || 1;
    const deltaNorm = (e.clientY - drag.startY) / stageH;

    if (drag.edge === 'top') {
      const bottom = drag.initTop + drag.initHeight;
      const nextTop = Math.max(0.06, Math.min(bottom - 0.16, drag.initTop + deltaNorm));
      setBoxTop(nextTop);
      setBoxHeight(bottom - nextTop);
    } else {
      const nextHeight = Math.max(0.16, Math.min(0.94 - drag.initTop, drag.initHeight + deltaNorm));
      setBoxHeight(nextHeight);
    }
  };

  const handleResizePointerUp = () => {
    dragRef.current = null;
  };

  return (
    <div>
      <div className="camera-submode-bar">
        <div className="camera-submode-pills" role="group" aria-label="Camera scan mode">
          <button
            id="camera-submode-tag"
            type="button"
            className={subMode === 'tag' ? 'active' : ''}
            onClick={() => onSubModeChange('tag')}
          >
            <ScanText size={13} />
            Price Tag
          </button>
          <button
            id="camera-submode-barcode"
            type="button"
            className={subMode === 'barcode' ? 'active' : ''}
            onClick={() => onSubModeChange('barcode')}
          >
            <ScanBarcode size={13} />
            Barcode
          </button>
        </div>

        {attachedBarcode && subMode === 'tag' && (
          <span className="meta-badge">UPC {attachedBarcode}</span>
        )}
      </div>

      <div
        className="camera-stage"
        ref={stageRef}
        onPointerMove={handleResizePointerMove}
        onPointerUp={handleResizePointerUp}
        onPointerCancel={handleResizePointerUp}
      >
        <video ref={videoRef} playsInline muted autoPlay />

        {cameraReady && !cameraError && (
          <>
            <div className="viewfinder-shade" style={{ top: 0, height: `${boxTop * 100}%` }} />
            <div
              className="viewfinder-shade"
              style={{ top: `${(boxTop + boxHeight) * 100}%`, bottom: 0 }}
            />
            <div
              className={`viewfinder-box ${subMode === 'barcode' ? 'barcode' : ''}`}
              style={{ top: `${boxTop * 100}%`, height: `${boxHeight * 100}%` }}
            >
              {subMode === 'tag' && (
                <>
                  <div
                    className="vf-handle top"
                    aria-label="Drag top edge of scan box"
                    onPointerDown={(e) => handleResizePointerDown('top', e)}
                  >
                    <span className="vf-handle-bar" />
                  </div>
                  <div
                    className="vf-handle bottom"
                    aria-label="Drag bottom edge of scan box"
                    onPointerDown={(e) => handleResizePointerDown('bottom', e)}
                  >
                    <span className="vf-handle-bar" />
                  </div>
                </>
              )}
              {subMode === 'barcode' && <div className="viewfinder-laser" />}
            </div>

            {statusText && <div className="camera-status-pill">{statusText}</div>}
            {!statusText && subMode === 'barcode' && (
              <div className="camera-status-pill">Point at UPC / EAN barcode…</div>
            )}
          </>
        )}

        {cameraError && (
          <div className="camera-fallback">
            <CameraOff size={28} />
            <p>{cameraError}</p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={onSwitchToPhoto}>
                <ImagePlus size={14} /> Use Photo
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onSwitchToManual}>
                <Keyboard size={14} /> Type Price
              </button>
            </div>
          </div>
        )}
      </div>

      {!cameraError && (
        <div className="camera-controls-bar">
          {torchSupported && (
            <button
              type="button"
              className={`btn btn-secondary btn-sm ${torchOn ? 'active' : ''}`}
              onClick={toggleTorch}
              aria-label={torchOn ? 'Turn flashlight off' : 'Turn flashlight on'}
              title={torchOn ? 'Flashlight on' : 'Flashlight'}
              style={{
                minHeight: 40,
                width: 42,
                padding: 0,
                background: torchOn ? 'var(--warning-soft)' : undefined,
                color: torchOn ? 'var(--warning)' : undefined,
              }}
            >
              {torchOn ? <Flashlight size={18} /> : <FlashlightOff size={18} />}
            </button>
          )}

          {zoomCap && (
            <label className="camera-zoom-wrap" aria-label="Camera zoom">
              <ZoomIn size={14} />
              <input
                type="range"
                min={zoomCap.min}
                max={zoomCap.max}
                step={zoomCap.step}
                value={zoomVal}
                onChange={(e) => void handleZoomChange(Number(e.target.value))}
              />
            </label>
          )}

          {subMode === 'tag' ? (
            <button
              id="camera-scan-price-btn"
              type="button"
              className="btn btn-primary camera-scan-btn"
              disabled={!cameraReady || busy}
              onClick={() => void handleScanPrice()}
            >
              {busy ? <span className="spinner" /> : <Camera size={18} />}
              {busy ? 'Scanning…' : 'Scan Price'}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-secondary camera-scan-btn"
              onClick={() => onSubModeChange('tag')}
            >
              <ScanText size={16} />
              Switch to Price Tag
            </button>
          )}
        </div>
      )}
    </div>
  );
}
