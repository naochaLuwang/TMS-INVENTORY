"use client";

import { useEffect, useRef, useState } from "react";
import {
  hasNativeScanner,
  scanNativeBarcode,
} from "@/lib/capacitor/native-hardware";
import { hapticImpact, hapticNotification } from "@/lib/native/haptics";
import { Field, inputClass, secondaryLinkClass } from "./form";

type Detector = {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
};
type DetectorConstructor = new (options?: { formats?: string[] }) => Detector;

function playScanBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.value = 0.06;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.07);
    window.setTimeout(() => void ctx.close(), 150);
  } catch {
    // Ignore audio errors when autoplay is blocked.
  }
}

export function BarcodeScanner({
  onScan,
  label = "Scan or enter barcode",
  id = "barcode-scan",
  continuous = false,
  dedupeMs = 2000,
  placeholder = "Type, wedge-scan, or use the camera",
  hideLabel = false,
}: {
  onScan: (value: string) => void;
  label?: string;
  id?: string;
  continuous?: boolean;
  dedupeMs?: number;
  placeholder?: string;
  hideLabel?: boolean;
}) {
  const [value, setValue] = useState("");
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string>();
  const [announcement, setAnnouncement] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const runningRef = useRef(false);
  const lastScanRef = useRef<{ code: string; at: number } | null>(null);
  const onScanRef = useRef(onScan);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  function stopCamera() {
    runningRef.current = false;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setScanning(false);
  }

  useEffect(() => {
    return () => {
      runningRef.current = false;
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function emitScan(raw: string, fromCamera: boolean) {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const now = Date.now();
    if (
      fromCamera &&
      lastScanRef.current &&
      lastScanRef.current.code === trimmed &&
      now - lastScanRef.current.at < dedupeMs
    ) {
      return;
    }
    lastScanRef.current = { code: trimmed, at: now };
    onScanRef.current(trimmed);
    setAnnouncement(`Scanned ${trimmed}`);
    hapticImpact("medium");
    if (fromCamera) {
      playScanBeep();
    }
  }

  function submitValue(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed) return;
    emitScan(trimmed, false);
    setValue("");
    inputRef.current?.focus();
  }

  async function startCamera() {
    setError(undefined);
    if (hasNativeScanner()) {
      try {
        const code = await scanNativeBarcode();
        emitScan(code, true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Scan failed.";
        if (!/cancel/i.test(msg)) {
          setError(msg);
          hapticNotification("error");
        }
      }
      return;
    }

    const DetectorClass = (
      window as unknown as { BarcodeDetector?: DetectorConstructor }
    ).BarcodeDetector;

    if (!DetectorClass || !navigator.mediaDevices?.getUserMedia) {
      setError(
        "Camera scanning is not supported in this browser. Type or wedge-scan the barcode instead.",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setScanning(true);
      runningRef.current = true;

      // Wait a tick for the <video> element to mount after setScanning(true).
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );

      const video = videoRef.current;
      if (!video || !runningRef.current) {
        stopCamera();
        return;
      }
      video.srcObject = stream;
      await video.play();

      const detector = new DetectorClass();
      const tick = async () => {
        if (!runningRef.current) return;
        try {
          const codes = await detector.detect(video);
          const code = codes[0]?.rawValue;
          if (code) {
            emitScan(code, true);
            if (!continuous) {
              stopCamera();
              return;
            }
          }
        } catch {
          // Detection can fail on individual frames; keep scanning.
        }
        requestAnimationFrame(() => void tick());
      };
      void tick();
    } catch {
      setError("Could not access the camera. Check browser permissions.");
      stopCamera();
    }
  }

  const controls = (
    <div className="flex gap-2">
      <input
        ref={inputRef}
        id={id}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            submitValue(value);
          }
        }}
        placeholder={placeholder}
        className={inputClass}
        aria-label={hideLabel ? label : undefined}
      />
      <button
        type="button"
        onClick={() => (scanning ? stopCamera() : void startCamera())}
        className={`${secondaryLinkClass} shrink-0`}
      >
        {scanning ? "Stop camera" : "Camera"}
      </button>
    </div>
  );

  return (
    <div className="space-y-2">
      {hideLabel ? (
        controls
      ) : (
        <Field label={label} htmlFor={id}>
          {controls}
        </Field>
      )}

      <span className="sr-only" aria-live="polite">
        {announcement}
      </span>

      {scanning ? (
        <div className="space-y-1">
          <video
            ref={videoRef}
            muted
            playsInline
            aria-label="Barcode camera preview"
            className="border-border aspect-video w-full max-w-sm rounded-md border bg-black"
          />
          {continuous ? (
            <p className="text-muted-foreground text-[11.5px]">
              Continuous scan active — duplicate scans ignored for{" "}
              {Math.round(dedupeMs / 1000)}s.
            </p>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
