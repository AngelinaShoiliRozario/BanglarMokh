import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface StorageProvider {
  /** Save bytes under a safe file name. Returns the public path, for example /uploads/ab12.webp */
  put(name: string, data: Buffer): Promise<string>;
  /** Delete a stored file by its public path. Missing files are ignored. */
  remove(publicPath: string): Promise<void>;
}

const SAFE_NAME = /^[a-f0-9]{32}\.(webp|jpg|png|mp4|webm|m4a|ogg)$/;

/** Files on local disk. To use S3 later, write another class with the same put() and swap it in buildDeps(). */
export class LocalDiskStorage implements StorageProvider {
  constructor(private readonly dir: string) {}
  async put(name: string, data: Buffer): Promise<string> {
    if (!SAFE_NAME.test(name)) throw new Error('Unsafe file name');
    await mkdir(this.dir, { recursive: true });
    await writeFile(join(this.dir, name), data, { flag: 'wx', mode: 0o640 }); // wx: never overwrite
    return `/uploads/${name}`;
  }
  async remove(publicPath: string): Promise<void> {
    const name = publicPath.replace(/^\/uploads\//, '');
    if (!SAFE_NAME.test(name)) return;
    await rm(join(this.dir, name), { force: true });
  }
}
