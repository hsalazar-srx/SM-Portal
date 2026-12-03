// src/components/supply-chain/feedback.ts
// Uses skill: architecture/ui-ux-best-practices
// Feedback and bugs raised from inside the Workbench: what goes with an item, how it reads back, and the limits the
// server enforces (Reporting-Service FeedbackService), checked here first so the person is told before sending.
import { formatNumber } from './rowFormat';
import { tabLabel } from './supplyChainTabs';
import { ROW_TYPES } from './workbenchState';

type BadgeVariant = 'success' | 'warning' | 'error' | 'info' | 'neutral';

/** The server's limits: text, a manager's answer, and the context as JSON text. */
export const MAX_TEXT = 4000;
export const MAX_RESPONSE = 2000;
export const MAX_CONTEXT = 2000;

/** Lines attached to one item; more are counted, not listed. */
export const MAX_ROWS = 10;

/** The longest browser description kept: enough to tell Chrome from Edge and the version. */
const MAX_BROWSER = 200;

/** Where a problem was raised from, beyond the tab: the list, its division and the lines ticked. */
export interface FeedbackAttach {
  view?: string;
  division?: string;
  rowKeys?: readonly string[];
}

/**
 * What goes with an item: the tab, the list and lines it was raised from, and the browser. Shown to the person before
 * it is sent. Lines past MAX_ROWS, or past what fits the server's limit, are counted in `moreRows` instead.
 */
export function buildContext(tab: string, attach: FeedbackAttach | null, browser: string): Record<string, unknown> {
  const context: Record<string, unknown> = { tab };
  if (attach?.view) context.view = attach.view;
  if (attach?.division) context.division = attach.division;
  const keys = attach?.rowKeys ?? [];
  context.browser = browser.slice(0, MAX_BROWSER);
  if (keys.length === 0) return context;

  let kept = Math.min(keys.length, MAX_ROWS);
  const withRows = (count: number) => {
    const { browser: b, ...rest } = context;
    return {
      ...rest,
      rows: keys.slice(0, count),
      ...(keys.length > count ? { moreRows: keys.length - count } : {}),
      browser: b,
    };
  };
  while (kept > 0 && JSON.stringify(withRows(kept)).length > MAX_CONTEXT) kept--;
  return kept > 0 ? withRows(kept) : { ...context, moreRows: keys.length };
}

const KINDS: Record<string, string> = { bug: 'Problem', idea: 'Idea', question: 'Question' };

/** The three kinds offered, in order, with what each is for. */
export const KIND_OPTIONS = [
  { value: 'bug', label: 'Problem', hint: 'Something is wrong or does not work' },
  { value: 'idea', label: 'Idea', hint: 'Something that would help' },
  { value: 'question', label: 'Question', hint: 'Something you are not sure about' },
] as const;

export function kindLabel(kind: string): string {
  return KINDS[kind] ?? kind;
}

const STATUSES: Record<string, { label: string; variant: BadgeVariant }> = {
  new: { label: 'New', variant: 'info' },
  'in-progress': { label: 'In progress', variant: 'warning' },
  fixed: { label: 'Fixed', variant: 'success' },
  'wont-fix': { label: "Won't fix", variant: 'neutral' },
  answered: { label: 'Answered', variant: 'success' },
};

export function statusLabel(status: string): string {
  return STATUSES[status]?.label ?? status;
}

export function statusVariant(status: string): BadgeVariant {
  return STATUSES[status]?.variant ?? 'neutral';
}

/** The context as lines for the person to read: what will be sent, or what was sent with an item. */
export function contextLines(context: Record<string, unknown>): [string, string][] {
  const lines: [string, string][] = [];
  const text = (value: unknown) => (typeof value === 'string' && value ? value : null);

  const tab = text(context.tab);
  if (tab) lines.push(['Tab', tabLabel(tab)]);
  const view = text(context.view);
  if (view) lines.push(['List', ROW_TYPES.find(t => t.id === view)?.label ?? view]);
  const division = text(context.division);
  if (division) lines.push(['Division', division]);

  const rows = Array.isArray(context.rows) ? context.rows.filter((r): r is string => typeof r === 'string') : [];
  const more = typeof context.moreRows === 'number' && context.moreRows > 0 ? context.moreRows : 0;
  if (rows.length > 0 || more > 0) {
    const listed = rows.join(', ');
    lines.push(['Lines', more > 0 ? `${listed}${listed ? ' and ' : ''}${formatNumber(more)} more` : listed]);
  }

  const browser = text(context.browser);
  if (browser) lines.push(['Browser', browser]);
  return lines;
}

/** A stored context read back, or null when there is none or it is not a JSON object. */
export function parseContext(text: string | null): Record<string, unknown> | null {
  if (!text) return null;
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Why the text cannot be sent, or null. */
export function feedbackTextProblem(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return 'Please write what happened or what you would like.';
  if (trimmed.length > MAX_TEXT) {
    return `Please keep it under ${formatNumber(MAX_TEXT)} characters (now ${formatNumber(trimmed.length)}).`;
  }
  return null;
}

/** Why a manager's answer cannot be saved, or null. No answer is fine. */
export function responseProblem(text: string): string | null {
  const length = text.trim().length;
  return length > MAX_RESPONSE
    ? `Please keep the answer under ${formatNumber(MAX_RESPONSE)} characters (now ${formatNumber(length)}).`
    : null;
}

/** The list's query: a status ('' for any) and the person's own items only. */
export function feedbackParams(filter: { status: string; mine: boolean }): Record<string, string> {
  const params: Record<string, string> = {};
  if (filter.status) params.status = filter.status;
  if (filter.mine) params.mine = 'true';
  return params;
}
