/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_KIE_CHAT_MODEL?: string;
  readonly VITE_KIE_IMAGE_MODEL?: string;
  readonly VITE_KIE_USE_MOCK?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
