"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type CameraFacingMode = "user" | "environment";

export type CameraStatus =
  | "idle"
  | "requesting"
  | "ready"
  | "permission-denied"
  | "no-camera"
  | "insecure-context"
  | "error";

export interface CameraErrorInfo {
  code: Exclude<CameraStatus, "idle" | "requesting" | "ready">;
  title: string;
  message: string;
}

export interface UseCameraOptions {
  initialFacingMode?: CameraFacingMode;
  autoStart?: boolean;
}

export interface UseCameraReturn {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  status: CameraStatus;
  error: CameraErrorInfo | null;
  facingMode: CameraFacingMode;
  isMirrored: boolean;
  hasMultipleCameras: boolean;
  streamDimensions: { width: number; height: number } | null;
  startCamera: (overrideFacingMode?: CameraFacingMode) => Promise<void>;
  stopCamera: () => void;
  toggleFacingMode: () => Promise<void>;
  toggleMirror: () => void;
  setMirrored: (mirrored: boolean) => void;
}

export function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore track stop errors during teardown
    }
  }
}

function mapMediaError(err: unknown): CameraErrorInfo {
  if (err instanceof DOMException) {
    switch (err.name) {
      case "NotAllowedError":
      case "PermissionDeniedError":
      case "SecurityError":
        return {
          code: "permission-denied",
          title: "Camera access denied",
          message:
            "Allow camera access in your browser permissions bar, then press Retry Camera.",
        };
      case "NotFoundError":
      case "DevicesNotFoundError":
        return {
          code: "no-camera",
          title: "No camera detected",
          message:
            "Connect a webcam or switch to a device with an available camera.",
        };
      case "NotReadableError":
      case "TrackStartError":
        return {
          code: "error",
          title: "Camera busy",
          message:
            "Another application or browser tab is currently using the camera.",
        };
      case "OverconstrainedError":
      case "ConstraintNotSatisfiedError":
        return {
          code: "error",
          title: "Camera mode unavailable",
          message:
            "The requested camera lens or resolution is unavailable on this device.",
        };
      default:
        return {
          code: "error",
          title: "Unable to start camera",
          message: err.message || "An unexpected camera error occurred.",
        };
    }
  }

  return {
    code: "error",
    title: "Unable to start camera",
    message:
      err instanceof Error ? err.message : "An unexpected camera error occurred.",
  };
}

export function useCamera(options: UseCameraOptions = {}): UseCameraReturn {
  const initialFacingMode = options.initialFacingMode ?? "user";
  const autoStart = options.autoStart ?? true;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const activeDeviceIdRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);

  const [status, setStatus] = useState<CameraStatus>(
    autoStart ? "requesting" : "idle"
  );
  const [error, setError] = useState<CameraErrorInfo | null>(null);
  const [facingMode, setFacingMode] =
    useState<CameraFacingMode>(initialFacingMode);
  const [isMirrored, setIsMirrored] = useState<boolean>(
    initialFacingMode === "user"
  );
  const [hasMultipleCameras, setHasMultipleCameras] = useState<boolean>(false);
  const [streamDimensions, setStreamDimensions] = useState<{
    width: number;
    height: number;
  } | null>(null);

  const refreshCameraInventory = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === "videoinput");
      if (mountedRef.current) {
        setHasMultipleCameras(videoInputs.length > 1);
      }
    } catch {
      // Ignore enumerateDevices errors on restricted browsers
    }
  }, []);

  const attachStreamToVideo = useCallback((stream: MediaStream | null) => {
    const videoEl = videoRef.current;
    if (!videoEl) return;

    if (videoEl.srcObject !== stream) {
      videoEl.srcObject = stream;
    }

    if (stream) {
      void videoEl.play().catch(() => {
        // Autoplay promise may reject before user interaction on strict policies
      });
    }
  }, []);

  const stopCamera = useCallback(() => {
    requestIdRef.current += 1;
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (mountedRef.current) {
      setStreamDimensions(null);
      setStatus("idle");
    }
  }, []);

  const startCamera = useCallback(
    async (overrideFacingMode?: CameraFacingMode) => {
      const targetFacing = overrideFacingMode ?? facingMode;
      const requestId = ++requestIdRef.current;

      if (typeof window === "undefined") return;

      if (!window.isSecureContext && window.location.hostname !== "localhost") {
        stopMediaStream(streamRef.current);
        streamRef.current = null;
        if (mountedRef.current) {
          setStatus("insecure-context");
          setError({
            code: "insecure-context",
            title: "HTTPS required for camera",
            message:
              "Browsers block camera access on insecure origins. Open this studio over HTTPS or localhost.",
          });
        }
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        stopMediaStream(streamRef.current);
        streamRef.current = null;
        if (mountedRef.current) {
          setStatus("no-camera");
          setError({
            code: "no-camera",
            title: "Camera API unavailable",
            message:
              "This browser does not support live camera capture via getUserMedia.",
          });
        }
        return;
      }

      // Stop existing tracks before requesting a new stream so mobile sensors unlock cleanly
      stopMediaStream(streamRef.current);
      streamRef.current = null;
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }

      if (mountedRef.current) {
        setStatus("requesting");
        setError(null);
        setStreamDimensions(null);
      }

      const primaryConstraints: MediaStreamConstraints = {
        audio: false,
        video: {
          facingMode: { ideal: targetFacing },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      };

      const fallbackConstraints: MediaStreamConstraints = {
        audio: false,
        video: true,
      };

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia(primaryConstraints);
        } catch (primaryErr) {
          // Retry with generic constraints when resolution/facingMode is overconstrained
          if (
            primaryErr instanceof DOMException &&
            (primaryErr.name === "OverconstrainedError" ||
              primaryErr.name === "ConstraintNotSatisfiedError")
          ) {
            stream = await navigator.mediaDevices.getUserMedia(fallbackConstraints);
          } else {
            throw primaryErr;
          }
        }

        // Guard against unmount or newer camera request finishing first
        if (!mountedRef.current || requestId !== requestIdRef.current) {
          stopMediaStream(stream);
          return;
        }

        streamRef.current = stream;
        attachStreamToVideo(stream);

        const [videoTrack] = stream.getVideoTracks();
        if (videoTrack) {
          const settings = videoTrack.getSettings();
          activeDeviceIdRef.current = settings.deviceId ?? null;
          if (settings.width && settings.height) {
            setStreamDimensions({
              width: settings.width,
              height: settings.height,
            });
          }

          videoTrack.onended = () => {
            if (!mountedRef.current || streamRef.current !== stream) return;
            streamRef.current = null;
            setStreamDimensions(null);
            setStatus("error");
            setError({
              code: "error",
              title: "Camera disconnected",
              message:
                "The active camera feed ended unexpectedly. Reconnect your camera and retry.",
            });
          };
        }

        setStatus("ready");
        setError(null);
        void refreshCameraInventory();
      } catch (err) {
        if (!mountedRef.current || requestId !== requestIdRef.current) {
          return;
        }
        const mapped = mapMediaError(err);
        setStatus(mapped.code);
        setError(mapped);
      }
    },
    [attachStreamToVideo, facingMode, refreshCameraInventory]
  );

  const toggleFacingMode = useCallback(async () => {
    const previousDeviceId = activeDeviceIdRef.current;
    const nextFacing: CameraFacingMode =
      facingMode === "user" ? "environment" : "user";
    setFacingMode(nextFacing);
    // Default mirror ON for front camera, OFF for rear camera
    setIsMirrored(nextFacing === "user");
    await startCamera(nextFacing);

    // Fallback for multi-webcam desktops that ignore facingMode constraints
    if (
      previousDeviceId &&
      activeDeviceIdRef.current === previousDeviceId &&
      navigator.mediaDevices?.enumerateDevices
    ) {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = devices.filter((d) => d.kind === "videoinput");
        if (videoInputs.length > 1) {
          const currentIdx = videoInputs.findIndex(
            (d) => d.deviceId === previousDeviceId
          );
          const nextDevice =
            videoInputs[(currentIdx + 1) % videoInputs.length];
          if (nextDevice?.deviceId && nextDevice.deviceId !== previousDeviceId) {
            const requestId = ++requestIdRef.current;
            stopMediaStream(streamRef.current);
            const stream = await navigator.mediaDevices.getUserMedia({
              audio: false,
              video: { deviceId: { exact: nextDevice.deviceId } },
            });
            if (!mountedRef.current || requestId !== requestIdRef.current) {
              stopMediaStream(stream);
              return;
            }
            streamRef.current = stream;
            attachStreamToVideo(stream);
            const [track] = stream.getVideoTracks();
            if (track) {
              const s = track.getSettings();
              activeDeviceIdRef.current = s.deviceId ?? nextDevice.deviceId;
              if (s.width && s.height) {
                setStreamDimensions({ width: s.width, height: s.height });
              }
            }
          }
        }
      } catch {
        // Keep current stream if alternate device selection fails
      }
    }
  }, [attachStreamToVideo, facingMode, startCamera]);

  const toggleMirror = useCallback(() => {
    setIsMirrored((prev) => !prev);
  }, []);

  // Sync actual video dimensions once metadata arrives
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;

    const handleLoadedMetadata = () => {
      if (videoEl.videoWidth && videoEl.videoHeight && mountedRef.current) {
        setStreamDimensions({
          width: videoEl.videoWidth,
          height: videoEl.videoHeight,
        });
      }
    };

    videoEl.addEventListener("loadedmetadata", handleLoadedMetadata);
    return () => {
      videoEl.removeEventListener("loadedmetadata", handleLoadedMetadata);
    };
  }, [status]);

  // Initial startup & strict track cleanup on unmount
  useEffect(() => {
    mountedRef.current = true;
    const activeVideo = videoRef.current;

    if (autoStart) {
      queueMicrotask(() => {
        if (mountedRef.current) {
          void startCamera(initialFacingMode);
        }
      });
    }

    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      stopMediaStream(streamRef.current);
      streamRef.current = null;
      if (activeVideo) {
        activeVideo.srcObject = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    videoRef,
    status,
    error,
    facingMode,
    isMirrored,
    hasMultipleCameras,
    streamDimensions,
    startCamera,
    stopCamera,
    toggleFacingMode,
    toggleMirror,
    setMirrored: setIsMirrored,
  };
}
