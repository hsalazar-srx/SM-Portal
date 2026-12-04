// src/components/supply-chain/FeedbackDrawer.tsx
// Uses skill: architecture/ui-ux-best-practices
// The feedback form, in a side panel like the reports' help: the kind, the text, and what is sent with it, shown
// before sending. Any Workbench role may send, test accounts included: it is how UAT findings reach IT.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Drawer, DrawerContent, DrawerHeader, DrawerBody, DrawerFooter } from '@/components/ui/drawer';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Textarea } from '@/components/ui/input';
import { Caption } from '@/components/ui/typography';
import { BUILD, buildVersion } from '@/lib/buildInfo';
import { cn } from '@/lib/utils';
import supplyChainService, { type FeedbackItem, type FeedbackKind } from '@/services/supplyChainService';
import { getServerVersions, type ServerVersions } from '@/services/versionService';
import {
  KIND_OPTIONS, MAX_TEXT, buildContext, contextLines, feedbackTextProblem, type FeedbackAttach,
} from './feedback';
import { formatNumber } from './rowFormat';

const PROMPTS: Record<FeedbackKind, string> = {
  bug: 'What happened, and what did you expect to see?',
  idea: 'What would you change, and how would it help you?',
  question: 'What would you like to know?',
};

function FeedbackForm({
  tab, attach, onClose, onSent,
}: {
  tab: string;
  attach: FeedbackAttach | null;
  onClose: () => void;
  onSent: (item: FeedbackItem) => void;
}) {
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<FeedbackItem | null>(null);
  const [servers, setServers] = useState<ServerVersions | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  // What is shown is what is sent. The servers' builds join it when they arrive; sending before then is fine.
  const context = useMemo(
    () => buildContext(tab, attach, {
      browser: navigator.userAgent,
      versions: { app: buildVersion(BUILD), portal: servers?.portal, reporting: servers?.reporting },
    }),
    [tab, attach, servers],
  );
  const problem = text.length > MAX_TEXT ? feedbackTextProblem(text) : null;

  useEffect(() => { closeButton.current?.focus(); }, []);

  useEffect(() => {
    let cancelled = false;
    void getServerVersions().then(v => { if (!cancelled) setServers(v); });
    return () => { cancelled = true; };
  }, []);

  async function send() {
    const why = feedbackTextProblem(text);
    if (why) { setError(why); return; }
    setSending(true);
    setError(null);
    try {
      const item = await supplyChainService.submitFeedback({ kind, text: text.trim(), context });
      setSent(item);
      onSent(item);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It could not be sent. Please try again.');
    } finally {
      setSending(false);
    }
  }

  return (
    <DrawerContent className="flex flex-col">
      <DrawerHeader>
        <div className="flex items-start justify-between gap-md">
          <div>
            <Caption className="uppercase tracking-wide">Supply Chain Workbench</Caption>
            <h2 className="text-lg font-semibold text-text">
              {attach?.rowKeys?.length
                ? `Feedback on ${attach.rowKeys.length === 1 ? 'this line' : 'these lines'}`
                : 'Share feedback'}
            </h2>
          </div>
          <Button ref={closeButton} variant="tertiary" size="sm" onClick={onClose} aria-label="Close feedback">
            Close
          </Button>
        </div>
      </DrawerHeader>

      <DrawerBody className="flex-1 space-y-lg overflow-y-auto">
        {sent ? (
          <Alert kind="success" title={`Thank you: sent as item ${sent.id}`}>
            <p>You can follow it, and see the answer, in the Feedback tab.</p>
          </Alert>
        ) : (
          <>
            <fieldset className="space-y-sm">
              <legend className="text-sm font-medium text-text">What would you like to share?</legend>
              <div role="radiogroup" className="grid gap-sm sm:grid-cols-3">
                {KIND_OPTIONS.map(option => (
                  <label
                    key={option.value}
                    className={cn(
                      'cursor-pointer rounded-md border p-sm text-sm transition-colors duration-normal',
                      'focus-within:ring-2 focus-within:ring-primary-500',
                      kind === option.value ? 'border-primary-500 bg-primary-50' : 'border-outline hover:bg-surface',
                    )}
                  >
                    <input
                      type="radio"
                      name="feedback-kind"
                      value={option.value}
                      checked={kind === option.value}
                      onChange={() => setKind(option.value)}
                      className="sr-only"
                    />
                    <span className="block font-medium">{option.label}</span>
                    <span className="block text-xs text-text-weak">{option.hint}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <Textarea
              label={PROMPTS[kind]}
              value={text}
              rows={7}
              disabled={sending}
              onChange={e => setText(e.target.value)}
              error={problem ?? undefined}
              helperText={`${formatNumber(text.trim().length)} of ${formatNumber(MAX_TEXT)} characters`}
            />

            <section className="space-y-sm" aria-labelledby="feedback-context-heading">
              <h3 id="feedback-context-heading" className="text-sm font-medium text-text">Sent with it</h3>
              <p className="text-xs text-text-weak">
                So IT can see where you were and which version you had. Your name and role come from your sign-in.
                Nothing else from the screen is sent.
              </p>
              <dl className="divide-y divide-outline rounded-md border border-outline text-sm">
                {contextLines(context).map(([term, value]) => (
                  <div key={term} className="grid grid-cols-[6rem_1fr] gap-sm px-md py-xs">
                    <dt className="text-text-weak">{term}</dt>
                    <dd className="break-words text-text">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            {error && <Alert kind="danger" title="Not sent">{error}</Alert>}
          </>
        )}
      </DrawerBody>

      <DrawerFooter>
        {sent ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <div className="flex gap-sm">
            <Button onClick={() => void send()} disabled={sending || !text.trim() || problem !== null}>
              {sending ? 'Sending…' : 'Send'}
            </Button>
            <Button variant="secondary" onClick={onClose} disabled={sending}>Cancel</Button>
          </div>
        )}
      </DrawerFooter>
    </DrawerContent>
  );
}

/**
 * The feedback panel. `attach` is where it was opened from (the lines ticked), or null from the Feedback button. The
 * form is mounted only while open, so each opening starts empty and nothing off-screen can take keyboard focus.
 */
export default function FeedbackDrawer({
  isOpen, tab, attach, onClose, onSent,
}: {
  isOpen: boolean;
  tab: string;
  attach: FeedbackAttach | null;
  onClose: () => void;
  onSent: (item: FeedbackItem) => void;
}) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  return (
    <Drawer
      isOpen={isOpen}
      onOpenChange={open => { if (!open) onClose(); }}
      side="right"
      className="w-full sm:w-[32rem]"
      role="dialog"
      aria-modal="true"
      aria-label="Feedback"
      aria-hidden={!isOpen}
    >
      {isOpen && <FeedbackForm tab={tab} attach={attach} onClose={onClose} onSent={onSent} />}
    </Drawer>
  );
}
