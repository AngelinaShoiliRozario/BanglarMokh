import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Videos are checked and cleaned on the server with ffprobe and ffmpeg, never trusted as they come from a phone:
 *   - ffprobe reads the real size (a phone video is often stored sideways and turned by a rotation tag, so we apply it),
 *     and the real length.
 *   - ffmpeg copies the picture and the first sound track into a new file and drops everything else: the hidden data
 *     (the GPS place, the phone model, the date), extra data tracks (some cameras write the place there), and chapters.
 *     Nothing is re-encoded, so it is fast and the quality stays.
 * ffmpeg only opens the one file we give it, as MP4 or WebM, and it cannot open other files or addresses.
 */
export interface VideoTools {
  ffmpeg: string;
  ffprobe: string;
}

export type VideoFailure = 'unavailable' | 'invalid' | 'too_long';

export class VideoError extends Error {
  constructor(readonly reason: VideoFailure) {
    super(reason === 'unavailable' ? 'ffmpeg is not available' : reason === 'too_long' ? 'The video is too long' : 'The video could not be read');
    this.name = 'VideoError';
  }
}

export interface CleanVideo {
  data: Buffer;
  ext: 'mp4' | 'webm';
  /** The size people see (the rotation tag is applied). */
  width: number;
  height: number;
  /** Whole seconds. null when the file does not say (some recorded WebM files). */
  durationSec: number | null;
}

/** The longest video we keep. */
export const MAX_VIDEO_SECONDS = 3600;
/** Nothing sensible is bigger than this. It also stops a file that lies about its size. */
const MAX_SIDE = 8192;
const TIMEOUT_MS = 60_000;
const MAX_PARALLEL = 2;

let running = 0;
const waiting: Array<() => void> = [];
async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
  running++;
  try {
    return await work();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

interface Ran {
  code: number | null;
  out: string;
}

function run(command: string, args: string[]): Promise<Ran> {
  return new Promise((resolve, reject) => {
    // No shell, and a small clean environment: the file names are ours, and the tool needs nothing else.
    const child = spawn(command, args, { env: { PATH: process.env.PATH ?? '', LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    child.stdout.on('data', (chunk: Buffer) => {
      if (out.length < 2_000_000) out += chunk.toString('utf8');
    });
    const timer = setTimeout(() => child.kill('SIGKILL'), TIMEOUT_MS);
    child.on('error', (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      reject(error.code === 'ENOENT' || error.code === 'EACCES' ? new VideoError('unavailable') : new VideoError('invalid'));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, out });
    });
  });
}

interface ProbeStream {
  index: number;
  codec_type?: string;
  width?: number;
  height?: number;
  disposition?: { attached_pic?: number };
  tags?: { rotate?: string };
  side_data_list?: Array<{ rotation?: number }>;
}

/** The turn (in degrees) that the player must apply: new files say it in the side data, old ones in the "rotate" tag. */
function rotationOf(stream: ProbeStream): number {
  const fromSideData = stream.side_data_list?.find((d) => typeof d.rotation === 'number')?.rotation;
  const raw = fromSideData ?? Number(stream.tags?.rotate ?? 0);
  return Number.isFinite(raw) ? raw : 0;
}

export interface Probed {
  width: number;
  height: number;
  durationSec: number | null;
  videoIndex: number;
}

export async function probeVideo(file: string, ext: 'mp4' | 'webm', tools: VideoTools): Promise<Probed> {
  const ran = await run(tools.ffprobe, ['-v', 'error', '-protocol_whitelist', 'file', '-f', ext === 'webm' ? 'matroska' : 'mov', '-print_format', 'json', '-show_streams', '-show_format', file]);
  if (ran.code !== 0) throw new VideoError('invalid');
  let json: { streams?: ProbeStream[]; format?: { duration?: string } };
  try {
    json = JSON.parse(ran.out);
  } catch {
    throw new VideoError('invalid');
  }
  const stream = (json.streams ?? []).find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic && (s.width ?? 0) > 0 && (s.height ?? 0) > 0);
  if (!stream) throw new VideoError('invalid');
  const turned = Math.abs(Math.round(rotationOf(stream))) % 180 === 90;
  const width = turned ? stream.height! : stream.width!;
  const height = turned ? stream.width! : stream.height!;
  if (width > MAX_SIDE || height > MAX_SIDE) throw new VideoError('invalid');
  const seconds = Number(json.format?.duration);
  const durationSec = Number.isFinite(seconds) && seconds >= 0 ? Math.max(1, Math.round(seconds)) : null;
  if (durationSec !== null && durationSec > MAX_VIDEO_SECONDS) throw new VideoError('too_long');
  return { width, height, durationSec, videoIndex: stream.index };
}

/** The arguments that copy one video track and the first sound track into a clean file. Exported for the tests. */
export function cleanArgs(input: string, output: string, ext: 'mp4' | 'webm', videoIndex: number): string[] {
  return [
    '-v', 'error', '-nostdin', '-y',
    '-protocol_whitelist', 'file',
    '-f', ext === 'webm' ? 'matroska' : 'mov',
    '-i', input,
    '-map', `0:${videoIndex}`,
    '-map', '0:a:0?', // the first sound track, if there is one. Data tracks (cameras may put the place there) are left out.
    '-map_metadata', '-1',
    '-map_metadata:s:v', '-1',
    '-map_metadata:s:a', '-1',
    '-map_chapters', '-1',
    '-c', 'copy',
    '-fflags', '+bitexact', '-flags:v', '+bitexact', '-flags:a', '+bitexact', // no "made with ffmpeg" tag
    ...(ext === 'mp4' ? ['-movflags', '+faststart'] : []), // the start of the file first, so it plays before it is fully loaded
    '-f', ext === 'webm' ? 'webm' : 'mp4',
    output,
  ];
}

export async function cleanVideo(input: Buffer, ext: 'mp4' | 'webm', tools: VideoTools): Promise<CleanVideo> {
  return slot(async () => {
    const dir = await mkdtemp(join(tmpdir(), 'bm-video-'));
    try {
      const source = join(dir, `in.${ext}`);
      const target = join(dir, `out.${ext}`);
      await writeFile(source, input, { mode: 0o600 });
      const probed = await probeVideo(source, ext, tools);
      const ran = await run(tools.ffmpeg, cleanArgs(source, target, ext, probed.videoIndex));
      if (ran.code !== 0) throw new VideoError('invalid');
      const size = (await stat(target)).size;
      if (size === 0) throw new VideoError('invalid');
      return { data: await readFile(target), ext, width: probed.width, height: probed.height, durationSec: probed.durationSec };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
}
