import { useEffect, useState } from 'react';
import { uploadsApi, type UploadOptions } from './api/endpoints';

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
export async function uploadFile(kind: UploadKind, file: Blob, filename: string, options?: UploadOptions): Promise<string> {
  const result = options ? await uploadsApi.upload(kind, file, filename, options) : await uploadsApi.upload(kind, file, filename);
  return result.url;
}

/** Photos are made smaller on the phone to this many pixels on the longest side. The server does the same, so nothing is lost. */
export const SHRINK_MAX_SIDE = 1600;
/** A photo that is already small is sent as it is: making it smaller again would only lose quality. */
const SHRINK_KEEP_BYTES = 1.5 * MB;
const SHRINK_QUALITY = 0.85;

/**
 * What to do with a photo of this size. `null` = send it as it is. Otherwise the new size (never bigger than the old one, same shape).
 * This is the whole rule, so it is easy to test: only photos that are too big, or too heavy, are shrunk.
 */
export function shrinkSize(width: number, height: number, bytes: number, maxSide = SHRINK_MAX_SIDE): { width: number; height: number } | null {
  if (!(width > 0) || !(height > 0)) return null;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  if (scale === 1 && bytes <= SHRINK_KEEP_BYTES) return null;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function loadPicture(file: Blob): Promise<{ img: HTMLImageElement; done: () => void } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    let finished = false;
    const done = () => URL.revokeObjectURL(url);
    const finish = (ok: boolean) => {
      if (finished) return;
      finished = true;
      img.onload = null;
      img.onerror = null;
      if (ok) resolve({ img, done });
      else {
        done();
        resolve(null);
      }
    };
    img.onload = () => finish(img.naturalWidth > 0 && img.naturalHeight > 0);
    img.onerror = () => finish(false);
    setTimeout(() => finish(false), 8000);
    img.src = url;
  });
}

/**
 * Makes a photo smaller before it is sent (about 4 MB becomes about 0.4 MB). This saves mobile data and time, nothing more:
 * the server checks and re-draws every photo again and never trusts the phone. The browser follows the phone's rotation
 * when it draws, and drawing a new picture also drops the GPS place and the camera details.
 * If anything goes wrong (an old browser, a picture it cannot read) the original file is sent, so shrinking can never block a post.
 */
export async function shrinkImage(file: File, maxSide = SHRINK_MAX_SIDE): Promise<File> {
  try {
    if (typeof document === 'undefined') return file;
    const loaded = await loadPicture(file);
    if (!loaded) return file;
    const { img, done } = loaded;
    try {
      const size = shrinkSize(img.naturalWidth, img.naturalHeight, file.size, maxSide);
      if (!size) return file;
      const canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext('2d');
      if (!context) return file;
      // A photo with see-through parts (a PNG) must not turn black as a JPEG.
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, size.width, size.height);
      context.drawImage(img, 0, 0, size.width, size.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', SHRINK_QUALITY));
      if (!blob || blob.size === 0 || blob.size >= file.size) return file;
      const base = file.name.replace(/\.[^./\\]+$/, '') || 'photo';
      return new File([blob], `${base}.jpg`, { type: 'image/jpeg', lastModified: file.lastModified });
    } finally {
      done();
    }
  } catch {
    return file;
  }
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
