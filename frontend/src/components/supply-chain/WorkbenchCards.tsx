// src/components/supply-chain/WorkbenchCards.tsx
// Uses skill: architecture/ui-ux-best-practices
import { StatsCard } from '@/components/ui/stats';
import type { CardKey, Summary } from '@/services/supplyChainService';
import { cn } from '@/lib/utils';
import { CARDS, cardValue, openLinesValue } from './cards';
import { DAILY_MARK, DAILY_TITLE } from './rowFormat';

const BUTTON =
  'block w-full text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2';
// h-full makes every card as tall as the tallest in its row; the label is given two lines of height so that a
// one-line label ("NG") and a two-line one ("Overdue to order") put their numbers at the same height.
const CARD = 'h-full [&_p:first-child]:min-h-[2rem]';
const SELECTED = `${CARD} ring-2 ring-primary-600 shadow-md`;

/**
 * The cards, in one of two modes. In `filter` mode (the Workbench) each is a one-click filter on the list below: the
 * first shows every open line, and clicking the active card again goes back to it (`active` says which is on). In
 * `navigate` mode (the Dashboard) there is no list below, so no card is "on" and a click just opens the Workbench on
 * that card. A count shows a dash while the summary loads, or when MOVEX could not be read.
 */
export default function WorkbenchCards(props: {
  summary: Summary | null;
  onToggle: (card: CardKey) => void;
  onShowAll: () => void;
} & (
  | { mode?: 'filter'; /** The card that is on, or null for none. */ active: CardKey | null }
  | { mode: 'navigate' }
)) {
  const { summary, onToggle, onShowAll } = props;
  const filtering = props.mode !== 'navigate';
  const active = props.mode === 'navigate' ? null : props.active;
  const pressed = (is: boolean) => (filtering ? is : undefined);

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-md items-stretch">
      <button type="button" className={BUTTON} aria-pressed={pressed(active === null)} onClick={onShowAll}
        title="Every open line you can see">
        <StatsCard label="All open lines" value={openLinesValue(summary)} color="primary"
          className={filtering && active === null ? SELECTED : CARD} />
      </button>

      {CARDS.map(card => (
        <button key={card.key} type="button" className={cn(BUTTON, 'relative')} aria-pressed={pressed(active === card.key)}
          onClick={() => onToggle(card.key)} title={card.daily ? `${card.hint}. ${DAILY_TITLE}` : card.hint}>
          <StatsCard label={card.label} value={cardValue(summary, card.key)} color={card.color}
            className={filtering && active === card.key ? SELECTED : CARD} />
          {card.daily && (
            <>
              <span aria-hidden="true" className="absolute right-sm top-sm text-xs text-text-weak">{DAILY_MARK}</span>
              <span className="sr-only">(daily, from the MSP file)</span>
            </>
          )}
        </button>
      ))}
    </div>
  );
}
