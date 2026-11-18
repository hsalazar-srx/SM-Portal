// src/services/supplyChainService.ts
// Uses skill: architecture/ui-ux-best-practices

// No vite-env.d.ts in this project, so type the one env value read here.
const API_BASE =
  (import.meta as ImportMeta & { env: Record<string, string | undefined> }).env.VITE_API_URL
  || 'http://localhost:5050';

const ROLES = ['buyer', 'planner', 'manager'] as const;

/**
 * The Supply Chain Workbench role the portal resolved from the person's AD groups. Reporting-Service decides what
 * each role may see and change; the browser only uses the role to show the right guidance and controls.
 */
export type SupplyChainRole = (typeof ROLES)[number];

/** GET /supply-chain/access: whether the person may use the Workbench, and in which role. */
export interface SupplyChainAccess {
  allowed: boolean;
  role: SupplyChainRole | null;
}

const NO_ACCESS: SupplyChainAccess = { allowed: false, role: null };

function isRole(value: unknown): value is SupplyChainRole {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

/** What a person recorded against a line. Every field is null until someone sets it. */
export interface LineEntry {
  category: string | null;
  details: string | null;
  plannersNotes: string | null;
  updatedBy: string | null;
  updatedUtc: string | null;
}

const ENTRY_FIELDS = ['category', 'details', 'plannersNotes'] as const;

/** The three things a person can write against a line. */
export type EntryField = (typeof ENTRY_FIELDS)[number];

/**
 * PATCH /supply-chain/entry. A field left out is not changed; an empty string clears it (null would mean "leave
 * it"). `expected` is the value the screen was showing for each field being changed: if someone else has changed it
 * since, nothing is saved and the answer is a conflict.
 */
export interface EntryRequest {
  division: string;
  lineKey: string;
  category?: string;
  details?: string;
  plannersNotes?: string;
  expected?: Partial<Record<EntryField, string | null>>;
}

/** The answer to a save: "Saved", or "NoChange" when the value was already there, and the line's entry afterwards. */
export interface SavedEntry {
  status: 'Saved' | 'NoChange';
  entry: LineEntry;
}

/**
 * The save was refused because the screen was out of date: someone else changed the field first. Carries who and
 * when (null if unknown) and what the line holds now, so the screen can offer "keep theirs" or "use mine".
 */
export class EntryConflictError extends Error {
  constructor(
    message: string,
    readonly field: EntryField,
    readonly changedBy: string | null,
    readonly changedUtc: string | null,
    readonly entry: LineEntry,
  ) {
    super(message);
    this.name = 'EntryConflictError';
  }
}

/** Whether MOVEX was asked about the line's PO and what it said. */
export type LiveState = 'Found' | 'NotInMovex' | 'None' | 'Unavailable';

/** What MOVEX says about the line's PO right now. The date fields are ISO dates and null unless the state is Found. */
export interface LiveFields {
  state: LiveState;
  poStatus: string | null;
  eta: string | null;
  requestedDate: string | null;
}

/** One Workbench line, as GET /supply-chain/rows returns it. */
export interface WorkbenchRow {
  lineKey: string;
  moOrder: string;
  moStartDate: string | null;
  item: string;
  description: string | null;
  supplier: string | null;
  customer: string | null;
  buyer: string | null;
  type: string | null;
  status: string | null;
  buyStatus: string | null;
  reqQty: number | null;
  qtyShort: number | null;
  plannedDate: string | null;
  poLine: string | null;
  closedDate: string | null;
  entry: LineEntry;
  live: LiveFields;
  /** "OK" or "NG", or null when it cannot be known (MOVEX unreachable and the line is not Received). */
  okNg: 'OK' | 'NG' | null;
}

/** A page of rows. `total` counts every matching line across pages. */
export interface RowsPage {
  rows: WorkbenchRow[];
  total: number;
  page: number;
  pageSize: number;
  /** False when MOVEX could not be read: the stored rows still come back, but PO status, ETA and OK/NG are unknown. */
  liveAvailable: boolean;
  correlationId: string;
}

/** The cards. A count is null when it needs MOVEX and MOVEX could not be read. */
export type CardKey = 'noPo' | 'overdueToOrder' | 'ng' | 'awaitingConfirmation' | 'notUpdated' | 'gone';

export interface BuyerBacklog {
  buyer: string;
  openLines: number;
  noPo: number;
  overdueToOrder: number;
  ng: number | null;
  awaitingConfirmation: number | null;
  notUpdated: number;
}

/** GET /supply-chain/summary: card counts and the backlog per buyer, for what the person may see. */
export interface Summary {
  openLines: number;
  cards: Record<CardKey, number | null>;
  backlog: BuyerBacklog[];
  liveAvailable: boolean;
  correlationId: string;
}

/** The cards the daily figures keep (everything the Summary counts except the lines gone from MSP). */
export type TrendCardKey = Exclude<CardKey, 'gone'>;

/**
 * One day's figures. A card's count is null when that day's figures were written while MOVEX could not be read: a gap in
 * the trend, never a zero. A day with no sync has no entry at all.
 */
export interface TrendDay {
  /** ISO date, yyyy-mm-dd. */
  date: string;
  openLines: number;
  cards: Partial<Record<TrendCardKey, number | null>>;
  /**
   * How many months of MO starts the day's MSP file held: MSP's end date is a setting (6 until early Nov 2026, 12 since),
   * and the same backlog reads about a third larger under 12 months. Where it changes, the figures either side are not
   * comparable. Null when unknown; absent from a Reporting-Service older than the field, which is treated as unknown.
   */
  rangeMonths?: number | null;
}

/** GET /supply-chain/trend: the days that have figures in the window, oldest first, for what the person may see. */
export interface Trend {
  days: TrendDay[];
  correlationId: string;
}

/** One entry of the Category menu. */
export interface Category {
  name: string;
  example: string | null;
}

/**
 * The server refused or failed a request. The message is for the person; `status` and `retryAfter` (seconds, if the
 * server asked for a wait) let a caller tell "busy, try again" (503) from "no" (400, 403, 404) without reading text.
 */
export class SupplyChainError extends Error {
  constructor(message: string, readonly status: number, readonly retryAfter: number | null) {
    super(message);
    this.name = 'SupplyChainError';
  }
}

/**
 * A message for the person. Reporting-Service explains its own refusals as { code, message }; the portal's own faults
 * (and a wrong key, a timeout) come as { error }. Either reads well; anything else falls back to the HTTP status.
 */
async function errorFrom(res: Response): Promise<SupplyChainError> {
  const body = await res.json().catch(() => ({}));
  const wait = Number(res.headers.get('Retry-After'));
  return new SupplyChainError(
    body.error ?? body.message ?? `HTTP ${res.status}: ${res.statusText}`, res.status, wait > 0 ? wait : null);
}

/**
 * A 409 from the entry endpoint is { message, field ("Category"), changedBy, changedUtc, entry }. Anything that does
 * not look like that, or names a field this screen does not know, is read as an ordinary error, so a surprising 409
 * still shows a message instead of breaking.
 */
async function conflictFrom(res: Response): Promise<Error> {
  const body = await res.clone().json().catch(() => null);
  const field = typeof body?.field === 'string' ? body.field.charAt(0).toLowerCase() + body.field.slice(1) : '';
  if (!(ENTRY_FIELDS as readonly string[]).includes(field) || typeof body.entry !== 'object' || !body.entry) {
    return errorFrom(res);
  }
  return new EntryConflictError(
    body.message ?? 'This was changed by someone else.', field as EntryField,
    body.changedBy ?? null, body.changedUtc ?? null, body.entry);
}

class SupplyChainService {
  /**
   * Who the person is to the Workbench. Anything the server sends that is not exactly allowed + a known role counts
   * as no access, so a surprising answer never turns into a guess. Throws if the check itself fails (network, 5xx),
   * so a page can say "could not check" instead of "no access".
   */
  async getAccess(): Promise<SupplyChainAccess> {
    const body = await this.get<{ allowed?: unknown; role?: unknown }>('access');
    return body.allowed === true && isRole(body.role) ? { allowed: true, role: body.role } : NO_ACCESS;
  }

  /** One page of lines. `params` are the query-string values the portal accepts (see workbenchState.toRowsParams). */
  getRows(params: Record<string, string>, signal?: AbortSignal): Promise<RowsPage> {
    return this.get('rows', params, signal);
  }

  /** The card counts and backlog per buyer. */
  getSummary(params: Record<string, string>): Promise<Summary> {
    return this.get('summary', params);
  }

  /** The daily figures behind the Dashboard's trend. `params`: division, and weeks (1 to 52). */
  getTrend(params: Record<string, string>): Promise<Trend> {
    return this.get('trend', params);
  }

  /** The Category menu, in the order managers set. */
  getCategories(): Promise<Category[]> {
    return this.get('categories');
  }

  private async get<T>(resource: string, params: Record<string, string> = {}, signal?: AbortSignal): Promise<T> {
    const query = new URLSearchParams(params).toString();
    const url = `${API_BASE}/supply-chain/${resource}${query ? `?${query}` : ''}`;
    const res = await fetch(url, { method: 'GET', credentials: 'include', signal });
    if (!res.ok) throw await errorFrom(res);
    return res.json();
  }

  /**
   * Saves a change to one line. Throws EntryConflictError when someone else changed the field first, and an Error
   * carrying the server's own explanation for anything else (not allowed, not on the menu, too long, busy).
   */
  async saveEntry(request: EntryRequest): Promise<SavedEntry> {
    const res = await fetch(`${API_BASE}/supply-chain/entry`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
    if (res.status === 409) throw await conflictFrom(res);
    if (!res.ok) throw await errorFrom(res);
    return res.json();
  }

  /** Whether the person may use the Workbench; a failed check counts as "no", for the Welcome tile. */
  async canAccess(): Promise<boolean> {
    try {
      return (await this.getAccess()).allowed;
    } catch {
      return false;
    }
  }
}

export default new SupplyChainService();
