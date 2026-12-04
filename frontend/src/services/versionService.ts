// src/services/versionService.ts
// Which server builds are answering (GET /version): the portal's, and Reporting-Service's as its health reports it.
// Shown with feedback beside the page's own build (src/lib/buildInfo.ts).

// No vite-env.d.ts in this project, so type the one env value read here.
const API_BASE =
  (import.meta as ImportMeta & { env: Record<string, string | undefined> }).env.VITE_API_URL
  || 'http://localhost:5050';

/** "1.0.0+4af23a7" each, or null when unknown. */
export interface ServerVersions {
  portal: string | null;
  reporting: string | null;
}

const UNKNOWN: ServerVersions = { portal: null, reporting: null };

const text = (value: unknown) => (typeof value === 'string' && value ? value : null);

/** Never throws: a version that cannot be read must not stop feedback from being sent. */
export async function getServerVersions(): Promise<ServerVersions> {
  try {
    const res = await fetch(`${API_BASE}/version`, { method: 'GET', credentials: 'include' });
    if (!res.ok) return UNKNOWN;
    const body = (await res.json()) as Record<string, unknown> | null;
    return { portal: text(body?.portal), reporting: text(body?.reporting) };
  } catch {
    return UNKNOWN;
  }
}
