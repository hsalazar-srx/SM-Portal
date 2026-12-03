// src/components/supply-chain/BulkBar.tsx
// Uses skill: architecture/ui-ux-best-practices
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import supplyChainService, {
  type Category, type EntryField, type LineEntry, type SupplyChainRole, type WorkbenchRow,
} from '@/services/supplyChainService';
import {
  bulkFields, planBulk, runBulk, summarizeBulk, type BulkField, type BulkProblem,
} from './bulkEdit';
import { fieldLabel, textProblem } from './entryEdit';
import { lineCount } from './rowFormat';
import { useReportProblem } from './reportProblemContext';

/** Problems listed under a finished run before "and N more". */
const MAX_LISTED = 8;

/** The Category menu's "nothing chosen yet", as opposed to '' which means "clear the category". */
const NO_CATEGORY_CHOSEN = '__none';

type Phase =
  | { kind: 'idle' }
  /** Asking "are you sure?". `keys` are the lines the question was asked about: the run never goes beyond them. */
  | { kind: 'confirm'; field: BulkField; value: string; keys: ReadonlySet<string> }
  | { kind: 'running'; done: number; total: number }
  | { kind: 'done'; summary: string; problems: BulkProblem[] };

/**
 * Sets Category or Details on the ticked lines of this page. There is no bulk call on the server: each line is saved
 * on its own, the same careful way as a single edit (checked against what the line showed, audited, refused where
 * the role may not), one after another with progress and Cancel. A line someone else changed is skipped and listed,
 * never overwritten. Ticking again and applying is safe: lines that already have the value are left alone.
 *
 * `busy` pauses it while the list is reloading, so a run never starts from lines that are about to be replaced.
 */
export default function BulkBar({
  role, selected, division, categories, busy, onLineEntry, onRunningChange, onClearSelection,
}: {
  role: SupplyChainRole;
  selected: WorkbenchRow[];
  division: string;
  categories: Category[];
  busy: boolean;
  onLineEntry: (lineKey: string, field: EntryField, entry: LineEntry) => void;
  onRunningChange: (running: boolean) => void;
  onClearSelection: () => void;
}) {
  const [field, setField] = useState<BulkField>(bulkFields(role)[0] ?? 'category');
  const [categoryChoice, setCategoryChoice] = useState(NO_CATEGORY_CHOSEN);
  const [details, setDetails] = useState('');
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const controller = useRef<AbortController | null>(null);
  const reportProblem = useReportProblem();

  useEffect(() => () => controller.current?.abort(), []);

  const locked = phase.kind === 'running' || phase.kind === 'confirm';
  const value = field === 'category' ? (categoryChoice === NO_CATEGORY_CHOSEN ? null : categoryChoice) : details;
  const problem = field === 'details' ? textProblem('details', details) : null;
  const rowsOf = (keys: ReadonlySet<string>) => selected.filter(r => keys.has(r.lineKey));

  function ask(chosen: string) {
    const plan = planBulk(selected, division, field, chosen);
    if (plan.items.length === 0) {
      setPhase({ kind: 'done', summary: summarizeBulk({ saved: 0, unchanged: 0, problems: [], notTried: 0 }, plan.unchanged), problems: [] });
      return;
    }
    setPhase({ kind: 'confirm', field, value: chosen.trim(), keys: new Set(selected.map(r => r.lineKey)) });
  }

  async function run(confirmed: Extract<Phase, { kind: 'confirm' }>) {
    // Planned again now, from the lines as they are now, so what is checked is what the screen shows at this moment.
    const plan = planBulk(rowsOf(confirmed.keys), division, confirmed.field, confirmed.value);
    const abort = new AbortController();
    controller.current = abort;
    setPhase({ kind: 'running', done: 0, total: plan.items.length });
    onRunningChange(true);
    try {
      const result = await runBulk(plan, request => supplyChainService.saveEntry(request), {
        signal: abort.signal,
        onProgress: (done, total) => setPhase({ kind: 'running', done, total }),
        onEntry: (item, entry) => onLineEntry(item.lineKey, confirmed.field, entry),
      });
      setPhase({ kind: 'done', summary: summarizeBulk(result, plan.unchanged), problems: result.problems });
    } catch {
      setPhase({ kind: 'done', summary: 'The bulk edit stopped unexpectedly. Reload to see where it stands.', problems: [] });
    } finally {
      onRunningChange(false);
    }
  }

  const confirmPlan = phase.kind === 'confirm' ? planBulk(rowsOf(phase.keys), division, phase.field, phase.value) : null;

  return (
    <div className="space-y-sm rounded-md border border-primary-500 bg-surface p-md" role="region" aria-label="Bulk edit">
      <div className="flex flex-wrap items-end gap-md">
        <p className="pb-sm text-sm font-medium">{lineCount(selected.length)} selected on this page</p>

        <div className="w-40">
          <Select
            label="Set"
            value={field}
            disabled={locked}
            onChange={e => setField(e.target.value as BulkField)}
            options={bulkFields(role).map(f => ({ value: f, label: fieldLabel(f) }))}
          />
        </div>

        {field === 'category' ? (
          <div className="w-56">
            <Select
              label="To"
              value={categoryChoice}
              disabled={locked}
              onChange={e => setCategoryChoice(e.target.value)}
              options={[
                { value: NO_CATEGORY_CHOSEN, label: 'Choose a category…' },
                { value: '', label: '(clear the category)' },
                ...categories.map(c => ({ value: c.name, label: c.name })),
              ]}
            />
          </div>
        ) : (
          <div className="w-72">
            <Input label="To" value={details} error={problem ?? undefined} disabled={locked} onChange={e => setDetails(e.target.value)} />
          </div>
        )}

        <div className="flex gap-sm pb-xs">
          <Button
            size="sm"
            disabled={locked || busy || value === null || (field === 'details' && (!details.trim() || problem !== null))}
            onClick={() => ask(value ?? '')}
          >
            Apply to {lineCount(selected.length)}
          </Button>
          {field === 'details' && (
            <Button size="sm" variant="secondary" disabled={locked || busy} onClick={() => ask('')}>Clear Details</Button>
          )}
          <Button size="sm" variant="tertiary" disabled={phase.kind === 'running'} onClick={onClearSelection}>Clear selection</Button>
          {reportProblem && (
            <Button
              size="sm"
              variant="tertiary"
              onClick={() => reportProblem({ view: 'msp', division, rowKeys: selected.map(r => r.lineKey) })}
            >
              Report a problem with {selected.length === 1 ? 'this line' : 'these lines'}
            </Button>
          )}
        </div>
      </div>

      {phase.kind === 'confirm' && confirmPlan && (
        <div role="alert" className="flex flex-wrap items-center gap-md rounded-md border border-warning p-sm text-sm">
          <p>
            {phase.value === ''
              ? <>Clear <strong>{fieldLabel(phase.field)}</strong> on {lineCount(confirmPlan.items.length)}?</>
              : <>Set <strong>{fieldLabel(phase.field)}</strong> to <strong>“{phase.value}”</strong> on {lineCount(confirmPlan.items.length)}?</>}
            {confirmPlan.unchanged > 0 && <> {lineCount(confirmPlan.unchanged)} already {confirmPlan.unchanged === 1 ? 'has' : 'have'} it and will be left alone.</>}
            {' '}Each line is checked first, and one someone else changed is skipped.
          </p>
          <div className="flex gap-sm">
            <Button size="sm" disabled={busy || confirmPlan.items.length === 0} onClick={() => void run(phase)}>Yes, apply</Button>
            <Button size="sm" variant="secondary" onClick={() => setPhase({ kind: 'idle' })}>Cancel</Button>
          </div>
        </div>
      )}

      {phase.kind === 'running' && (
        <div role="status" className="flex flex-wrap items-center gap-md text-sm">
          <p>Saving {phase.done} of {phase.total}…</p>
          <Button size="sm" variant="secondary" onClick={() => controller.current?.abort()}>Cancel</Button>
        </div>
      )}

      {phase.kind === 'done' && (
        <div role="status" className="space-y-xs text-sm">
          <p>{phase.summary}</p>
          {phase.problems.length > 0 && (
            <ul className="list-disc pl-lg text-xs text-error">
              {phase.problems.slice(0, MAX_LISTED).map(p => <li key={p.lineKey}>{p.label}: {p.message}</li>)}
              {phase.problems.length > MAX_LISTED && <li>and {phase.problems.length - MAX_LISTED} more</li>}
            </ul>
          )}
          <Button size="sm" variant="tertiary" onClick={() => setPhase({ kind: 'idle' })}>Dismiss</Button>
        </div>
      )}
    </div>
  );
}
