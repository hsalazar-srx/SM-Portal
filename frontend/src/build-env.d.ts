// The build stamp vite.config.ts defines at build and dev time (see src/lib/buildInfo.ts). Absent in unit tests.
declare const __APP_BUILD__: { version: string; commit: string; dirty: boolean; built: string } | undefined;
