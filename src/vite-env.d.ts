/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APPS_SCRIPT_URL?: string;
  readonly VITE_DEMO_MODE?: string;
  readonly VITE_EVENT_TITLE?: string;
  readonly VITE_EVENT_SUBTITLE?: string;
  readonly VITE_EVENT_DATE?: string;
  readonly VITE_ENABLE_PUBLIC_GALLERY?: string;
  readonly VITE_MAX_IMAGE_MB?: string;
  readonly VITE_MAX_VIDEO_MB?: string;
  readonly VITE_MAX_FILES_PER_BATCH?: string;
  readonly VITE_REQUIRE_EVENT_CODE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
