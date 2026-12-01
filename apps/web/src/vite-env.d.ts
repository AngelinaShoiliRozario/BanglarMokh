/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Optional. Empty means "same website address as the page". */
  readonly VITE_API_ORIGIN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
