"use client";

import { useEffect, useRef, useState } from "react";
import { Field, inputClass, secondaryLinkClass } from "./form";

type Detector = {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
};
type DetectorConstructor = new (options?: { formats?: string[] }) => Detector;

export function BarcodeScanner({
  onScan,
  label = "Scan or enter barcode",
}: {
  onScan: (value: string) => void;
  label?: string;
}) {
  const [value, setValue] = useState("");
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string>();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const runningRef = useRef(false);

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

  async function startCamera() {
    setError(undefined);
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

      const video = videoRef.current;
      if (!video) {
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
            onScan(code);
            stopCamera();
            return;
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

  return (
    <div className="space-y-2">
      <Field label={label} htmlFor="barcode-scan">
        <div className="flex gap-2">
          <input
            id="barcode-scan"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                if (value.trim()) onScan(value.trim());
              }
            }}
            placeholder="Type, wedge-scan, or use the camera"
            className={inputClass}
          />
          <button
            type="button"
            onClick={() => (scanning ? stopCamera() : void startCamera())}
            className={secondaryLinkClass}
          >
            {scanning ? "Stop" : "Camera"}
          </button>
        </div>
      </Field>

      {scanning ? (
        <video
          ref={videoRef}
          muted
          playsInline
          aria-label="Barcode camera preview"
          className="border-border aspect-video w-full max-w-sm rounded-md border bg-black"
        />
      ) : null}

      {error ? (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
