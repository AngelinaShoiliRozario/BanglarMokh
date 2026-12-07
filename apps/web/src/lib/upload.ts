import { useEffect, useState } from 'react';
import { uploadsApi } from './api/endpoints';

export type UploadKind = 'image' | 'video' | 'audio';

const MB = 1024 * 1024;

/**
 * These limits are the same as on the server (apps/api uploads). They are only here to give a quick,
 * friendly message. The server checks again and decides, so changing them here does not weaken anything.
 */
export const MAX_BYTES: Record<UploadKind, number> = { image: 10 * MB, video: 40 * MB, audio: 5 * MB };

/** Value for the `accept` attribute of a file input. */
export const ACCEPT: Record<UploadKind, string> = {
  image: 'image/jpeg,image/png,image/webp',
  video: 'video/mp4,video/webm',
  audio: 'audio/webm,audio/ogg,audio/mp4',
};

const ALLOWED: Record<UploadKind, readonly string[]> = {
  image: ['image/jpeg', 'image/png', 'image/webp'],
  video: ['video/mp4', 'video/webm'],
  audio: ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/m4a'],
};

export type FileProblem = 'tooBig' | 'notAllowed' | 'empty';

/** Quick check before sending a file. Returns the translation key suffix under `common.media`, or null when fine. */
export function checkFile(kind: UploadKind, file: Blob): FileProblem | null {
  if (file.size === 0) return 'empty';
  const base = (file.type || '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (!ALLOWED[kind].includes(base)) return 'notAllowed';
  if (file.size > MAX_BYTES[kind]) return 'tooBig';
  return null;
}

/** Sends one file to the server and returns its safe address (/uploads/<name>). */
export async function uploadFile(kind: UploadKind, file: Blob, filename: string): Promise<string> {
  const result = await uploadsApi.upload(kind, file, filename);
  return result.url;
}

/** Length of a video file in whole seconds, or null if the browser cannot tell. Nothing is sent anywhere. */
export function readVideoDuration(file: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    let done = false;
    const finish = (value: number | null) => {
      if (done) return;
      done = true;
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(value);
    };
    video.preload = 'metadata';
    video.muted = true;
    video.onloadedmetadata = () => finish(Number.isFinite(video.duration) ? Math.round(video.duration) : null);
    video.onerror = () => finish(null);
    setTimeout(() => finish(null), 5000);
    video.src = url;
  });
}

/** Width and height of a picture in whole pixels, read in the browser from a temporary address (nothing is sent anywhere). null when it cannot be read. */
export function readImageSize(url: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    let done = false;
    const finish = (value: { width: number; height: number } | null) => {
      if (done) return;
      done = true;
      img.onload = null;
      img.onerror = null;
      resolve(value);
    };
    img.onload = () => finish(img.naturalWidth > 0 && img.naturalHeight > 0 ? { width: img.naturalWidth, height: img.naturalHeight } : null);
    img.onerror = () => finish(null);
    setTimeout(() => finish(null), 5000);
    img.src = url;
  });
}

/** A temporary address for showing a chosen picture or video before it is uploaded. Cleaned up automatically. */
export function useObjectUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return undefined;
    }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}
