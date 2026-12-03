// src/components/supply-chain/FeedbackTab.tsx
// Uses skill: architecture/ui-ux-best-practices
// Every item of feedback, newest first, for everyone with a Workbench role: the team is small, so a duplicate is
// spotted and nobody wonders whether their report arrived. Managers (IT included, through pur-admin) set the status
// and answer.
import { useEffect, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, Textarea } from '@/components/ui/input';
import { LoadingState } from '@/components/ui/spinner';
import supplyChainService, {
  type FeedbackItem, type FeedbackList, type SupplyChainRole,
} from '@/services/supplyChainService';
import {
  contextLines, feedbackParams, kindLabel, parseContext, responseProblem, statusLabel, statusVariant,
} from './feedback';
import { shortUser, utcText } from './rowFormat';

type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; list: FeedbackList };

function StatusEditor({ item, statuses, onSaved }: {
  item: FeedbackItem;
  statuses: string[];
  onSaved: (item: FeedbackItem) => void;
}) {
  const [status, setStatus] = useState(item.status);
  const [response, setResponse] = useState(item.response ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problem = responseProblem(response);
  const answerChanged = response.trim() !== (item.response ?? '');
  const changed = status !== item.status || answerChanged;

  async function save() {
    setSaving(true);
    setError(null);
    try {
      // The answer goes only when it was changed: left out, the server keeps the one given before.
      onSaved(await supplyChainService.updateFeedback(
        item.id, answerChanged ? { status, response: response.trim() } : { status }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It could not be saved. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-sm rounded-md bg-surface p-sm" role="group" aria-label={`Answer item ${item.id}`}>
      <div className="flex flex-wrap items-end gap-md">
        <div className="w-44">
          <Select
            label="Status"
            value={status}
            disabled={saving}
            onChange={e => setStatus(e.target.value)}
            options={statuses.map(s => ({ value: s, label: statusLabel(s) }))}
          />
        </div>
        <Button size="sm" className="mb-xs" disabled={saving || !changed || problem !== null} onClick={() => void save()}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
      </div>
      <Textarea
        label="Answer (shown to everyone)"
        value={response}
        rows={3}
        disabled={saving}
        onChange={e => setResponse(e.target.value)}
        error={problem ?? error ?? undefined}
      />
    </div>
  );
}

function FeedbackEntry({ item, statuses, canManage, onSaved }: {
  item: FeedbackItem;
  statuses: string[];
  canManage: boolean;
  onSaved: (item: FeedbackItem) => void;
}) {
  const context = parseContext(item.context);
  const lines = context ? contextLines(context) : [];

  return (
    <li className="space-y-sm rounded-md border border-outline p-md">
      <div className="flex flex-wrap items-center gap-sm text-sm">
        <Badge variant="neutral">{kindLabel(item.kind)}</Badge>
        <Badge variant={statusVariant(item.status)}>{statusLabel(item.status)}</Badge>
        <span className="text-text-weak">
          Item {item.id} · {shortUser(item.createdBy)} ({item.role}) · {utcText(item.createdUtc)}
        </span>
      </div>

      <p className="whitespace-pre-wrap break-words text-sm text-text">{item.text}</p>

      {lines.length > 0 && (
        <details className="text-xs text-text-weak">
          <summary className="cursor-pointer">Sent with it</summary>
          <dl className="mt-xs space-y-xs">
            {lines.map(([term, value]) => (
              <div key={term} className="flex gap-sm">
                <dt className="w-20 shrink-0">{term}</dt>
                <dd className="break-words">{value}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}

      {item.response && (
        <div className="rounded-md border-l-4 border-primary-500 bg-surface px-md py-sm text-sm">
          <p className="whitespace-pre-wrap break-words">{item.response}</p>
          {item.statusBy && item.statusUtc && (
            <p className="mt-xs text-xs text-text-weak">{shortUser(item.statusBy)} · {utcText(item.statusUtc)}</p>
          )}
        </div>
      )}

      {canManage && <StatusEditor key={`${item.status}|${item.response ?? ''}`} item={item} statuses={statuses} onSaved={onSaved} />}
    </li>
  );
}

/** `refreshKey` changes when the person sends an item, so the list shows it straight away. */
export default function FeedbackTab({ role, refreshKey }: { role: SupplyChainRole; refreshKey: number }) {
  const [filter, setFilter] = useState({ status: '', mine: false });
  const [state, setState] = useState<ListState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    supplyChainService.getFeedback(feedbackParams(filter))
      .then(list => { if (!cancelled) setState({ status: 'ready', list }); })
      .catch((err: unknown) => {
        if (!cancelled) {
          setState({ status: 'error', message: err instanceof Error ? err.message : 'The list could not be loaded.' });
        }
      });
    return () => { cancelled = true; };
  }, [filter, refreshKey, attempt]);

  const statuses = state.status === 'ready' ? state.list.statuses : [];

  function replace(saved: FeedbackItem) {
    setState(s => (s.status !== 'ready' ? s : {
      status: 'ready',
      // An item that no longer matches the status filter leaves the list.
      list: {
        ...s.list,
        items: s.list.items
          .map(i => (i.id === saved.id ? saved : i))
          .filter(i => !filter.status || i.status === filter.status),
      },
    }));
  }

  return (
    <div className="space-y-md">
      <p className="text-sm text-text-weak">
        Problems, ideas and questions about the Workbench, newest first. Use <strong>Feedback or a problem</strong> above to
        add one; managers set the status and answer here.
      </p>

      <div className="flex flex-wrap items-end gap-md">
        <div className="w-48">
          <Select
            label="Status"
            value={filter.status}
            onChange={e => setFilter(f => ({ ...f, status: e.target.value }))}
            options={[{ value: '', label: 'Any status' }, ...statuses.map(s => ({ value: s, label: statusLabel(s) }))]}
          />
        </div>
        <label className="flex items-center gap-sm pb-sm text-sm">
          <input type="checkbox" checked={filter.mine} onChange={e => setFilter(f => ({ ...f, mine: e.target.checked }))} />
          Only mine
        </label>
        <Button size="sm" variant="secondary" className="mb-xs" onClick={() => setAttempt(n => n + 1)}>Refresh</Button>
      </div>

      <LoadingState isLoading={state.status === 'loading'} message="Loading feedback…" />

      {state.status === 'error' && (
        <Alert kind="danger" title="Could not load the feedback">
          <p>{state.message}</p>
          <Button variant="secondary" size="sm" className="mt-sm" onClick={() => setAttempt(n => n + 1)}>Try again</Button>
        </Alert>
      )}

      {state.status === 'ready' && state.list.items.length === 0 && (
        <Alert kind="info" title="Nothing here yet">
          {filter.status || filter.mine ? 'No item matches these filters.' : 'No feedback has been sent yet.'}
        </Alert>
      )}

      {state.status === 'ready' && state.list.items.length > 0 && (
        <ul className="space-y-sm" aria-label="Feedback items">
          {state.list.items.map(item => (
            <FeedbackEntry
              key={item.id}
              item={item}
              statuses={statuses}
              canManage={role === 'manager'}
              onSaved={replace}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
