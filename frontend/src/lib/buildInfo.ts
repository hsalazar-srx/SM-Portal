// src/lib/buildInfo.ts
// Which build of the page this is: the package version, the commit it was built from, whether the working tree had
// changes not committed, and when it was built. vite.config.ts stamps it into the bundle and writes the same object to
// version.json beside it, so an open tab can tell when a newer build has been deployed.

export interface BuildInfo {
  version: string;
  commit: string;
  /** Built with changes not committed: the commit alone does not say what is in it. */
  dirty: boolean;
  /** UTC, "2026-12-04T00:40:00Z"; empty when unknown. */
  built: string;
}

const DEVELOPMENT: BuildInfo = { version: 'dev', commit: 'dev', dirty: false, built: '' };

export const BUILD: BuildInfo = typeof __APP_BUILD__ !== 'undefined' && __APP_BUILD__ ? __APP_BUILD__ : DEVELOPMENT;

/** "0.2.0+4af23a7", or "…-dirty": the same form as the servers' versions ("1.0.0+d7bfb3d"). */
export function buildVersion(build: BuildInfo): string {
  return `${build.version}+${build.commit}${build.dirty ? '-dirty' : ''}`;
}

/** What a person reads: "v0.2.0 (4af23a7)". */
export function buildLabel(build: BuildInfo): string {
  if (build.commit === DEVELOPMENT.commit) return 'development build';
  return `v${build.version} (${build.commit}${build.dirty ? ', local changes' : ''})`;
}

export function builtText(build: BuildInfo): string {
  return build.built ? `Built ${build.built.slice(0, 16).replace('T', ' ')} UTC` : '';
}

/** A version file read back, or null when it is not one. */
export function parseBuild(value: unknown): BuildInfo | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.version !== 'string' || typeof v.commit !== 'string' || typeof v.dirty !== 'boolean'
      || typeof v.built !== 'string') {
    return null;
  }
  return { version: v.version, commit: v.commit, dirty: v.dirty, built: v.built };
}

/** The same build: a rebuild of the same commit, with or without local changes, is a different one. */
export function isSameBuild(a: BuildInfo, b: BuildInfo): boolean {
  return a.commit === b.commit && a.dirty === b.dirty && a.built === b.built;
}

const BASE_URL = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env?.BASE_URL ?? '/';

/**
 * The build the server holds now, from version.json, or null when it cannot be read (no file on a dev server, no
 * network). Never cached, so a deploy is seen at the next check.
 */
export async function fetchServedBuild(): Promise<BuildInfo | null> {
  try {
    const res = await fetch(`${BASE_URL}version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    return parseBuild(await res.json());
  } catch {
    return null;
  }
}
