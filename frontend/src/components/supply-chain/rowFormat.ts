// src/components/supply-chain/rowFormat.ts
// Uses skill: architecture/ui-ux-best-practices
import {
  fieldStampKey, type EntryField, type LineEntry, type LiveFields, type MspFile, type PoActionCode, type WorkbenchRow,
} from '@/services/supplyChainService';

type BadgeVariant = 'success' | 'warning' | 'error' | 'info' | 'neutral';

// This screen's own judgement of urgency: cancelling or bringing goods forward needs doing soonest, a missing
// confirmation next, a deferral is information for the supplier, and "no action" is quiet.
const PO_ACTION: Record<PoActionCode, BadgeVariant> = {
  CANCEL: 'error',
  BRING_FORWARD: 'error',
  CONFIRM: 'warning',
  DEFER: 'info',
  NO_ACTION: 'neutral',
  NOTE_NO_ACTION: 'neutral',
  NOT_SENT: 'info',
};

/** Colour for the supplier action report's action. */
export function poActionVariant(action: PoActionCode): BadgeVariant {
  return PO_ACTION[action] ?? 'neutral';
}

// The supplier report's actions in its order, then POs not yet sent, which the report does not list.
const ACTION_ORDER: readonly PoActionCode[] =
  ['CANCEL', 'CONFIRM', 'DEFER', 'BRING_FORWARD', 'NO_ACTION', 'NOTE_NO_ACTION', 'NOT_SENT'];

/** Where an action sorts, so sorting by it groups the lines as the supplier report does. No action sorts as empty. */
export function poActionOrder(action: PoActionCode | null | undefined): number | null {
  return action ? ACTION_ORDER.indexOf(action) : null;
}

/** Shown for an empty value. */
export const DASH = '—';
const UNKNOWN = '?';

/** OK in green, NG in red; a line whose answer cannot be known shows a question mark, never a guessed NG. */
export function okNgDisplay(okNg: WorkbenchRow['okNg']): { label: string; variant: BadgeVariant; title?: string } {
  if (okNg === 'OK') return { label: 'OK', variant: 'success' };
  if (okNg === 'NG') return { label: 'NG', variant: 'error' };
  return { label: UNKNOWN, variant: 'neutral', title: 'Unknown: MOVEX could not be read, so there is no ETA to judge by.' };
}

// The strings are MSP's Buy Status values (Model/MSP.php). Colours are this screen's own judgement, except that
// "No purchase order" and "Unconfirmed PO" are also what Reporting-Service's No PO and Awaiting cards are built on
// (Cards.NoPoBuyStatus): keep those two in step if MSP ever renames them.
const BUY_STATUS: Record<string, BadgeVariant> = {
  'No purchase order': 'error',
  'Now Overdue': 'error',
  'Late Order': 'warning',
  'Unconfirmed PO': 'warning',
  'Order not printed': 'warning',
  'OK': 'success',
  'At QC inspection': 'success',
};

/** Colour for MSP's Buy Status. A status MSP adds later stays neutral until someone decides its colour. */
export function buyStatusVariant(status: string | null): BadgeVariant {
  return (status && BUY_STATUS[status]) || 'neutral';
}

/** The confirmed delivery date, or why there is none. */
export function etaText(live: LiveFields): string {
  switch (live.state) {
    case 'Found': return live.eta ?? 'No date yet';
    case 'NotInMovex': return 'Not in MOVEX';
    case 'Unavailable': return UNKNOWN;
    default: return DASH;
  }
}

/** The PO line's status. The server leaves it null unless MOVEX holds the line. */
export function poStatusText(live: LiveFields): string {
  return live.state === 'Unavailable' ? UNKNOWN : (live.poStatus ?? DASH);
}

/**
 * What each PO line status means. The status is MPLINE.IBPUSL, the line's lowest across its sub-lines. Source: vault
 * m3-knowledge/tables/mpline-purchase-order-lines.md, "Status Reference" (last verified 2026-12-03). Infor's meaning
 * unless noted:
 *  - 15 is named as the Workbench names it elsewhere ("Not yet sent", NOT_SENT);
 *  - 51 is SRX's reading, verified from MPLIND on 2026-11-24 (it can stay at 51 after inspection, the 51/80 lines);
 *  - 75 was confirmed by a live receipt test, 2026-10-29;
 *  - 80 is Max Wittmann's (2026-11-24), and 99 a buyer's (2026-12-03).
 * 70 and any code missing here show the code alone: nothing confirms what they mean.
 */
const PO_STATUS: Record<string, string> = {
  '12': 'Needs authorisation',
  '15': 'Not yet sent',
  '20': 'Sent, not confirmed',
  '31': 'Date confirmed',
  '32': 'Price confirmed',
  '33': 'Date and price confirmed, not approved',
  '35': 'Confirmed',
  '40': 'Shipment advised',
  '45': 'Notified for transport',
  '50': 'Received, to inspect',
  '51': 'Received, in inspection',
  '65': 'Inspected',
  '75': 'Put away, awaiting invoice',
  '80': 'Invoicing not completed',
  '85': 'Invoice matched',
  '99': 'Cancelled',
};

/** The status with its meaning ("35 · Confirmed"), as the screen and its filter show it. Downloads keep the code. */
export function poStatusLabel(live: LiveFields): string {
  const code = poStatusText(live);
  const meaning = PO_STATUS[code];
  return meaning ? `${code} · ${meaning}` : code;
}

const numberFormat = new Intl.NumberFormat('en-AU', { maximumFractionDigits: 2 });

/** A quantity or a count with thousands separators (up to two decimals), or a dash when there is none. */
export function formatNumber(value: number | null | undefined): string {
  return value == null ? DASH : numberFormat.format(value);
}

/** "1 line", "2 lines", "1,234 lines". */
export function lineCount(count: number): string {
  return `${formatNumber(count)} ${count === 1 ? 'line' : 'lines'}`;
}

/** Dates arrive as ISO yyyy-mm-dd and are shown that way (unambiguous in a table). */
export function dateText(date: string | null): string {
  return date ?? DASH;
}

/** DOMAIN\name → name. */
export function shortUser(user: string | null): string {
  if (!user) return '';
  const slash = user.lastIndexOf('\\');
  return slash >= 0 ? user.slice(slash + 1) : user;
}

/** A UTC stamp written without a zone ("2026-11-12T00:30:00") as "2026-11-12 00:30 UTC". */
export function utcText(stamp: string): string {
  return `${stamp.replace('T', ' ').slice(0, 16)} UTC`;
}

/** The mark on a column heading or card whose value comes from the morning MSP file. The caption explains it. */
export const DAILY_MARK = '◷';
export const DAILY_TITLE = 'Daily: from the morning MSP file, so it does not change during the day.';

const LIVE_NOTE = 'PO status, ETA, OK/NG, PO action and POs raised or cancelled since the file are read live from MOVEX '
  + 'and kept for up to a minute.';
const NEW_POS_UNCHECKED = ' POs raised since the file could not be checked, so No PO is as the file says.';

/** A server time written without a zone ("2026-12-03T10:30:00"), as it is written: "2026-12-03 10:30". */
const localStamp = (value: string) => value.replace('T', ' ').slice(0, 16);

/**
 * Which MSP file the daily columns come from. Its time is the server's local time and is shown as written, never
 * converted: the file is produced in the early morning, and that is the time buyers know it by.
 */
export function mspFileText(file: MspFile | null | undefined): string {
  if (!file) return 'no MSP file loaded yet';
  return `MSP file of ${localStamp(file.writtenAt)}`;
}

/**
 * The line under the MSP lines saying how fresh each part is: the file behind the marked columns, when MOVEX was
 * last read (`updatedTime`, already formatted), and which fields are live. Nothing is said about the file until the
 * list has arrived.
 */
export function freshnessCaption(
  list: { mspFile?: MspFile | null; newPosChecked?: boolean } | null, updatedTime: string | null,
): string {
  const daily = list ? `${DAILY_MARK} Daily columns: ${mspFileText(list.mspFile)}. ` : '';
  const updated = updatedTime ? `Updated ${updatedTime}. ` : '';
  // Only an explicit false: a Reporting-Service older than the field says nothing about it.
  const unchecked = list?.newPosChecked === false ? NEW_POS_UNCHECKED : '';
  return `${daily}${updated}${LIVE_NOTE}${unchecked}`;
}

export interface LineCorrection {
  label: string;
  title: string;
  variant: BadgeVariant;
}

/**
 * What MOVEX says now that the morning file does not (2026-12-03): the line's PO was cancelled, or a PO was raised
 * for its item since the file. Shown under Last MSP Status, which stays the file's word for the line.
 */
export function lineCorrections(row: Pick<WorkbenchRow, 'poCancelled' | 'poRaisedSinceFile'>): LineCorrection[] {
  const shown: LineCorrection[] = [];
  if (row.poCancelled) {
    shown.push({
      label: 'PO cancelled in MOVEX', variant: 'error',
      title: 'MOVEX shows this PO line as cancelled (status 99). The line is NG and counts in No PO until a new PO is raised.',
    });
  }
  const raised = row.poRaisedSinceFile;
  if (raised) {
    const status = raised.status === '15' ? 'not yet sent to the supplier' : `status ${raised.status ?? 'unknown'}`;
    shown.push({
      label: `PO raised since the MSP file: ${raised.poLine}`, variant: 'info',
      title: `Entered in MOVEX ${localStamp(raised.entered)}, ${status}. MSP matches POs to MOs by item, so tomorrow's `
        + 'file says which MO it covers. Until then the line is not counted in No PO.',
    });
  }
  return shown;
}

const pad = (n: number) => String(n).padStart(2, '0');

// Fixed English names, not the browser's locale, so every buyer sees the same text.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/**
 * The small line under a Category, Details or Planners Notes cell: the day that field was last changed, in the
 * person's own time zone ("updated 04 Dec", with the year only when it is not this year), with who and when in full
 * on hover. Nothing under an empty field (its clearing is in the history) or one without a stamp (never changed, or
 * a Reporting-Service older than schema 4).
 */
export function fieldUpdated(
  entry: LineEntry, field: EntryField, now: Date = new Date(),
): { text: string; title: string } | null {
  const stamp = entry[fieldStampKey(field)];
  if (!stamp || !entry[field]) return null;
  const at = new Date(`${stamp.utc}Z`);
  if (Number.isNaN(at.getTime())) return null;
  const day = pad(at.getDate());
  const year = at.getFullYear();
  return {
    text: `updated ${day} ${MONTHS[at.getMonth()]}${year === now.getFullYear() ? '' : ` ${year}`}`,
    title: `Changed by ${shortUser(stamp.by)} on ${year}-${pad(at.getMonth() + 1)}-${day} ${pad(at.getHours())}:${pad(at.getMinutes())}`,
  };
}

/** Who last changed the line and on which day, or "never". The stamp is UTC, written without a zone. */
export function updatedText(entry: LineEntry): string {
  if (!entry.updatedUtc) return 'never';
  return `${shortUser(entry.updatedBy)} · ${entry.updatedUtc.slice(0, 10)}`;
}
