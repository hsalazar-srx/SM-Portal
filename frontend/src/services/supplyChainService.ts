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

/** Who last changed one field and when: the account, and a UTC time written without a zone ("2026-12-04T03:15:00"). */
export interface FieldStamp {
  by: string;
  utc: string;
}

/**
 * What a person recorded against a line. Every field is null until someone sets it. `updatedBy` / `updatedUtc` are the
 * line's last change; each field also carries its own (`categoryUpdated`, ...), null until that field is first changed
 * and absent from a Reporting-Service older than schema 4.
 */
export interface LineEntry {
  category: string | null;
  details: string | null;
  plannersNotes: string | null;
  updatedBy: string | null;
  updatedUtc: string | null;
  categoryUpdated?: FieldStamp | null;
  detailsUpdated?: FieldStamp | null;
  plannersNotesUpdated?: FieldStamp | null;
}

const ENTRY_FIELDS = ['category', 'details', 'plannersNotes'] as const;

/** The three things a person can write against a line. */
export type EntryField = (typeof ENTRY_FIELDS)[number];

/** The name of a field's own "last changed" stamp on a LineEntry. */
export const fieldStampKey = <F extends EntryField>(field: F) => `${field}Updated` as const;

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
  /**
   * The weekly supplier action report's action for the line's PO line, when that line is open; null otherwise.
   * Absent from a Reporting-Service older than the field, which reads as "no action".
   */
  poAction?: MspRowPoAction | null;
  /**
   * A PO raised for the line's item since the MSP file was written, on a line the file says has no PO (or whose PO is
   * now cancelled). MSP matches POs to MOs by item, so it says a PO exists for the item, not that it covers this MO.
   * Null or absent when there is none, or it could not be looked for (see `newPosChecked`).
   */
  poRaisedSinceFile?: RaisedPo | null;
  /** The line's PO line is cancelled in MOVEX now (status 99): the line is NG and back in No PO. */
  poCancelled?: boolean;
  /**
   * "Msp" for a line of the MSP file; "PoOnly" for an open PO line on no MSP line (asked for with `includePoOnly`), whose
   * key is `PO|<po>.<line>.<sub>` and which has no MO, customer, MSP status or quantity. Absent from an older server: "Msp".
   */
  kind?: RowKind;
}

export type RowKind = 'Msp' | 'PoOnly';

/** A PO line raised since the MSP file. `entered` is the server's local time without a zone, like `MspFile.writtenAt`. */
export interface RaisedPo {
  poLine: string;
  status: string | null;
  entered: string;
}

/**
 * The six actions of the weekly supplier action report (fixed, 2026-11-23), and NOT_SENT: a PO released but not yet
 * printed or sent (status 15), which the report does not list (2026-12-03).
 */
export type PoActionCode = 'CANCEL' | 'CONFIRM' | 'DEFER' | 'BRING_FORWARD' | 'NO_ACTION' | 'NOTE_NO_ACTION' | 'NOT_SENT';

/**
 * The supplier report's action shown on an MSP row. The fields after `otherMrpEntries` are the report's other columns,
 * for its download from the MSP lines tab; they are absent from a server older than the two tabs (2026-12-04).
 */
export interface MspRowPoAction {
  action: PoActionCode;
  /** The action in the supplier report's own words. */
  actionName: string;
  /** MRP's new required date (ISO), or null. */
  newRequiredDate: string | null;
  /** The report's "Action message (AM)" column: B7, B3, B1 or null. */
  reportAm: string | null;
  /** How many more MRP entries MOVEX holds for the line; the earliest is the one shown. */
  otherMrpEntries: number;
  warehouse?: string | null;
  orderQty?: number | null;
  receivedQty?: number | null;
  status?: string | null;
  orderSent?: string | null;
  requestedDate?: string | null;
  confirmedDate?: string | null;
  devConfirmDate?: string | null;
  buyer?: string | null;
  supplier?: string | null;
  supplierName?: string | null;
  workingDays?: number | null;
  mrpActionMessage?: string | null;
}

/**
 * One PPW planned buy (Stargile's PPW columns), the customers whose open MOs use the item, and the note kept against
 * its warehouse + item. `withinWindow` is false for a buy shown only because a long-window customer needs it.
 * Dates are ISO dates or null.
 */
export interface PlannedBuyRow {
  lineKey: string;
  division: string;
  facility: string;
  warehouse: string;
  item: string;
  itemName: string | null;
  planOrder: number;
  planSub: number;
  planSub2: number;
  actionMessage: string | null;
  shortageQty: number | null;
  planDate: string | null;
  releaseDate: string | null;
  planQty: number | null;
  status: string | null;
  warningMessage: string | null;
  supplier: string | null;
  supplierName: string | null;
  ourReference: string | null;
  currency: string | null;
  purchasePrice: number | null;
  goodsReceivingMethod: string | null;
  alternatePlanDate: string | null;
  costPrice: number | null;
  externalInstruction: string | null;
  mpn: string | null;
  text: string | null;
  buyer: string | null;
  customers: string[];
  longWindowCustomer: string | null;
  withinWindow: boolean;
  entry: LineEntry;
}

/** A page of planned buys. `windowDays` is the division's window; `liveAvailable` false means MOVEX could not be read. */
export interface PlannedBuysPage {
  rows: PlannedBuyRow[];
  total: number;
  page: number;
  pageSize: number;
  windowDays: number;
  liveAvailable: boolean;
  correlationId: string;
}

/** One open PO line with the supplier action report's action and its note: a row of the supplier report download. */
export interface PoActionRow {
  lineKey: string;
  poLine: string;
  warehouse: string;
  facility: string;
  item: string;
  itemDescription: string | null;
  orderQty: number | null;
  receivedQty: number | null;
  status: string | null;
  orderSent: string | null;
  requestedDate: string | null;
  confirmedDate: string | null;
  newRequiredDate: string | null;
  devConfirmDate: string | null;
  buyer: string | null;
  supplier: string | null;
  /** The supplier's name; absent from a Reporting-Service older than the field. */
  supplierName?: string | null;
  workingDays: number | null;
  action: PoActionCode;
  actionName: string;
  reportAm: string | null;
  mrpActionMessage: string | null;
  otherMrpEntries: number;
  entry: LineEntry;
}

/**
 * The MSP file the stored lines come from: the last one applied for the division. `writtenAt` is the server's local
 * time, written without a zone ("2026-11-09T05:50:00").
 */
export interface MspFile {
  fileName: string;
  writtenAt: string;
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
  /** Null when no MSP file has been applied for the division yet. */
  mspFile?: MspFile | null;
  /** False when POs raised since the MSP file could not be looked for: No PO is then the file's view. */
  newPosChecked?: boolean;
  /**
   * With `includePoOnly`: true when the PO-only rows are in the list, false when the open PO lines could not be read.
   * Absent from a server older than the two tabs.
   */
  poOnlyIncluded?: boolean;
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
  /** The MSP file the No PO, Overdue to order and Gone counts come from; null before the first one is applied. */
  mspFile?: MspFile | null;
  /** False when POs raised since the MSP file could not be looked for: No PO and Overdue to order are the file's view. */
  newPosChecked?: boolean;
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

/** The Workbench lists a Category entry can be offered on: MSP lines, PPW planned buys, open PO lines. */
export type CategoryView = 'msp' | 'ppw' | 'po';

/**
 * One entry of the Category menu, with the lists it is offered on: each list has its own reasons (the MSP workbook's
 * Category Menu, the PPW KPI reason codes, the OPO PPC reason codes). Absent from an older Reporting-Service, which
 * had one menu for every list.
 */
export interface Category {
  name: string;
  example: string | null;
  views?: CategoryView[];
}

/** What an item of feedback is about. */
export type FeedbackKind = 'bug' | 'idea' | 'question';

/** Where an item stands. Managers move it on from "new". */
export type FeedbackStatus = 'new' | 'in-progress' | 'fixed' | 'wont-fix' | 'answered';

/**
 * An item of feedback or a bug, as Reporting-Service stores it. Times are UTC ISO stamps. `context` is the JSON text
 * the page sent with it (tab, list, lines, browser), or null. Everyone with a Workbench role sees every item.
 */
export interface FeedbackItem {
  id: number;
  createdUtc: string;
  createdBy: string;
  role: string;
  kind: string;
  text: string;
  context: string | null;
  status: string;
  statusBy: string | null;
  statusUtc: string | null;
  response: string | null;
}

/** GET /supply-chain/feedback: newest first, with the kinds and statuses the server accepts. */
export interface FeedbackList {
  items: FeedbackItem[];
  kinds: string[];
  statuses: string[];
  correlationId: string;
}

/** POST /supply-chain/feedback. `context` is shown to the person before it is sent. */
export interface FeedbackRequest {
  kind: FeedbackKind;
  text: string;
  context?: Record<string, unknown>;
}

/** PATCH /supply-chain/feedback/{id}, managers only. A response left out keeps the one given before. */
export interface FeedbackUpdate {
  status: string;
  response?: string;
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

  /** One page of PPW planned buys, read live from MOVEX. `params`: see plannedBuysState.toPlannedBuysParams. */
  getPlannedBuys(params: Record<string, string>, signal?: AbortSignal): Promise<PlannedBuysPage> {
    return this.get('planned-buys', params, signal);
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
    const res = await this.send('PATCH', 'entry', request);
    if (res.status === 409) throw await conflictFrom(res);
    if (!res.ok) throw await errorFrom(res);
    return res.json();
  }

  /** Feedback and bugs, newest first. `params`: status, and mine ("true" for the person's own items only). */
  getFeedback(params: Record<string, string> = {}): Promise<FeedbackList> {
    return this.get('feedback', params);
  }

  /** Raises an item; any Workbench role may. Returns the item as stored. */
  async submitFeedback(request: FeedbackRequest): Promise<FeedbackItem> {
    const res = await this.send('POST', 'feedback', request);
    if (!res.ok) throw await errorFrom(res);
    return ((await res.json()) as { item: FeedbackItem }).item;
  }

  /** Sets an item's status and, optionally, answers it. The server refuses anyone but a manager. */
  async updateFeedback(id: number, update: FeedbackUpdate): Promise<FeedbackItem> {
    const res = await this.send('PATCH', `feedback/${id}`, update);
    if (!res.ok) throw await errorFrom(res);
    return ((await res.json()) as { item: FeedbackItem }).item;
  }

  private send(method: 'POST' | 'PATCH', path: string, body: unknown): Promise<Response> {
    return fetch(`${API_BASE}/supply-chain/${path}`, {
      method,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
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
