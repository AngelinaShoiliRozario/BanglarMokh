import type { FastifyRequest } from 'fastify';
import type { Config } from './config.js';
import type { Database } from './db/index.js';
import type { SmsProvider } from './providers/sms.js';
import type { StorageProvider } from './providers/storage.js';
import type { Vault } from './providers/vault.js';

/** Everything the app needs from the outside world. Tests pass fakes. */
export interface Deps {
  config: Config;
  db: Database;
  sms: SmsProvider;
  storage: StorageProvider;
  /** The locked private store (papers). Does nothing while every private part is OFF. */
  vault: Vault;
}

declare module 'fastify' {
  interface FastifyInstance {
    deps: Deps;
    authenticate: (req: FastifyRequest) => Promise<void>;
  }
  interface FastifyRequest {
    userId: string;
  }
}
