import { useCallback, useEffect, useRef, useState } from 'react';

/** A voice message stops by itself after this many seconds (the server accepts up to 10 minutes and 5 MB). */
export const MAX_VOICE_SECONDS = 180;

export type VoiceProblem = 'denied' | 'unsupported' | 'failed';

export interface Recording {
  blob: Blob;
  seconds: number;
  filename: string;
}

const TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];

export function voiceSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
}

function pickType(): string | undefined {
  return TYPES.find((type) => MediaRecorder.isTypeSupported(type));
}

function extensionFor(mime: string): string {
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('mp4')) return 'm4a';
  return 'webm';
}

/**
 * Records a voice message with the microphone.
 *
 * Privacy rules this hook follows:
 *  - the microphone is only asked for when the person taps the button;
 *  - the microphone is released (all tracks stopped) as soon as recording ends, is cancelled, or the screen closes;
 *  - nothing leaves the phone until the person taps Send.
 */
export function useVoiceRecorder(onLimit?: () => void) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const media = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const discard = useRef(false);
  const finish = useRef<((r: Recording | null) => void) | null>(null);
  const limited = useRef(false);
  // Always call the newest version of the callback, even though the timer was started earlier.
  const limitRef = useRef(onLimit);
  useEffect(() => {
    limitRef.current = onLimit;
  }, [onLimit]);

  const release = useCallback(() => {
    clearInterval(timer.current);
    media.current?.getTracks().forEach((track) => track.stop());
    media.current = null;
    recorder.current = null;
    setRecording(false);
    setSeconds(0);
  }, []);

  const start = useCallback(async (): Promise<VoiceProblem | null> => {
    if (!voiceSupported()) return 'unsupported';
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      return error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError') ? 'denied' : 'failed';
    }
    try {
      const type = pickType();
      const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      media.current = stream;
      recorder.current = rec;
      chunks.current = [];
      discard.current = false;
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.current.push(e.data);
      };
      rec.onstop = () => {
        const mime = rec.mimeType || type || 'audio/webm';
        const length = Math.max(1, Math.round((Date.now() - startedAt.current) / 1000));
        const blob = new Blob(chunks.current, { type: mime });
        chunks.current = [];
        const keep = !discard.current && blob.size > 0;
        release();
        finish.current?.(keep ? { blob, seconds: length, filename: `voice.${extensionFor(mime)}` } : null);
        finish.current = null;
      };
      startedAt.current = Date.now();
      limited.current = false;
      rec.start(1000);
      setSeconds(0);
      setRecording(true);
      timer.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAt.current) / 1000);
        setSeconds(elapsed);
        if (elapsed >= MAX_VOICE_SECONDS && !limited.current) {
          limited.current = true;
          limitRef.current?.();
        }
      }, 250);
      return null;
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      return 'failed';
    }
  }, [release]);

  /** Ends the recording and gives back the audio (or null if there was nothing to keep). */
  const stop = useCallback(
    () =>
      new Promise<Recording | null>((resolve) => {
        const rec = recorder.current;
        if (!rec || rec.state === 'inactive') {
          resolve(null);
          return;
        }
        finish.current = resolve;
        rec.stop();
      }),
    [],
  );

  /** Throws the recording away. */
  const cancel = useCallback(() => {
    discard.current = true;
    const rec = recorder.current;
    if (rec && rec.state !== 'inactive') rec.stop();
    else release();
  }, [release]);

  // Leaving the screen while recording must never leave the microphone on.
  useEffect(
    () => () => {
      discard.current = true;
      const rec = recorder.current;
      if (rec && rec.state !== 'inactive') rec.stop();
      media.current?.getTracks().forEach((track) => track.stop());
      clearInterval(timer.current);
    },
    [],
  );

  return { recording, seconds, start, stop, cancel };
}
