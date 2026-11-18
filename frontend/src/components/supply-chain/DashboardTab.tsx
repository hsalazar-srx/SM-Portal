// src/components/supply-chain/DashboardTab.tsx
// Uses skill: architecture/ui-ux-best-practices
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { Caption } from '@/components/ui/typography';
import supplyChainService, { type Summary, type Trend } from '@/services/supplyChainService';
import BacklogTable from './BacklogTable';
import TrendTable from './TrendTable';
import { labelOf, rangeChanges, rangeNotice, TREND_CHART_HEIGHT, TREND_METRICS, type TrendMetric } from './trendData';
import WorkbenchCards from './WorkbenchCards';
import { DEFAULT_DIVISION, type WorkbenchPreset } from './workbenchState';

// The chart library is the heaviest thing on the page and only this tab uses it: load it when the tab opens, so the
// Workbench itself is no bigger or slower for having a Dashboard.
const TrendChart = lazy(() => import('./TrendChart'));

const WEEK_OPTIONS = [4, 8, 12, 26] as const;
const DEFAULT_WEEKS = 8;

type View = 'chart' | 'table';

const errorText = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/** Room kept for the chart while it loads, so the page does not jump when it arrives. */
function ChartPlaceholder({ children }: { children: string }) {
  return <div style={{ height: TREND_CHART_HEIGHT }} className="text-sm text-text-weak">{children}</div>;
}

function LoadError({ title, message, onRetry }: { title: string; message: string; onRetry: () => void }) {
  return (
    <Alert kind="danger" title={title}>
      <p>{message}</p>
      <Button variant="secondary" size="sm" className="mt-sm" onClick={onRetry}>Try again</Button>
    </Alert>
  );
}

/** A row of buttons of which one is chosen. */
function Segmented<T extends string | number>({
  label, options, value, onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-xs pb-xs">
      {options.map(o => (
        <Button
          key={o.value}
          size="sm"
          variant={o.value === value ? 'primary' : 'secondary'}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </Button>
      ))}
    </div>
  );
}

const WEEK_CHOICES = WEEK_OPTIONS.map(w => ({ value: w as number, label: `${w} weeks` }));
const VIEW_CHOICES: readonly { value: View; label: string }[] = [
  { value: 'chart', label: 'Chart' },
  { value: 'table', label: 'Table' },
];

/**
 * The Dashboard: where things stand now (the cards, and the backlog per buyer) and how they have moved (the trend).
 * Everything here is a way into the Workbench: a card, a buyer or a figure in the table opens the lines behind it.
 * Reporting-Service decides what the person may see, so a buyer sees only their own figures.
 *
 * The figures and the trend load separately and each keeps what it showed while it reloads (faded, not replaced), so
 * changing the range or the figure does not make the page jump.
 */
export default function DashboardTab({ onOpen }: { onOpen: (preset: WorkbenchPreset) => void }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [trend, setTrend] = useState<Trend | null>(null);
  const [trendError, setTrendError] = useState<string | null>(null);
  const [trendLoading, setTrendLoading] = useState(true);
  const [metric, setMetric] = useState<TrendMetric>('ng');
  const [weeks, setWeeks] = useState<number>(DEFAULT_WEEKS);
  const [view, setView] = useState<View>('chart');
  const latestTrend = useRef(0);

  const loadSummary = useCallback(() => {
    setSummaryError(null);
    supplyChainService.getSummary({ division: DEFAULT_DIVISION })
      .then(setSummary)
      .catch((err: unknown) => {
        setSummary(null);
        setSummaryError(errorText(err, 'The figures could not be loaded. Please try again.'));
      });
  }, []);

  // A newer request always wins over an older one still in flight, and the last trend stays on screen while it loads.
  const loadTrend = useCallback((weeksBack: number) => {
    const id = ++latestTrend.current;
    setTrendLoading(true);
    setTrendError(null);
    supplyChainService.getTrend({ division: DEFAULT_DIVISION, weeks: String(weeksBack) })
      .then(result => { if (id === latestTrend.current) setTrend(result); })
      .catch((err: unknown) => {
        if (id === latestTrend.current) setTrendError(errorText(err, 'The trend could not be loaded. Please try again.'));
      })
      .finally(() => { if (id === latestTrend.current) setTrendLoading(false); });
  }, []);

  useEffect(() => { loadSummary(); }, [loadSummary]);
  useEffect(() => { loadTrend(weeks); }, [loadTrend, weeks]);

  const days = trend?.days ?? [];
  const backlog = summary?.backlog ?? [];
  const rangeNote = rangeNotice(rangeChanges(days));

  return (
    <div className="space-y-md">
      <WorkbenchCards mode="navigate" summary={summary} onToggle={card => onOpen({ card })} onShowAll={() => onOpen({})} />

      {summaryError && <LoadError title="Could not load the figures" message={summaryError} onRetry={loadSummary} />}

      {summary && !summary.liveAvailable && (
        <Alert kind="warning" title="MOVEX could not be read">
          The NG and Awaiting confirmation figures cannot be counted right now and show a dash.
        </Alert>
      )}

      <Card>
        <CardBody>
          <div className="mb-sm">
            <h3 className="text-lg font-semibold">Backlog by buyer</h3>
            <Caption>Click a buyer or a figure to open those lines in the Workbench.</Caption>
          </div>
          {summary && backlog.length === 0 && <p className="text-sm text-text-weak">No lines to show.</p>}
          {backlog.length > 0 && <BacklogTable rows={backlog} onOpen={onOpen} />}
          {!summary && !summaryError && <p className="text-sm text-text-weak">Loading the figures…</p>}
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <h3 className="text-lg font-semibold">Trend: {labelOf(metric)}</h3>

          <div className="my-sm flex flex-wrap items-end gap-md">
            <div className="w-56">
              <Select
                label="Show"
                value={metric}
                onChange={e => setMetric(e.target.value as TrendMetric)}
                options={TREND_METRICS.map(m => ({ value: m.key, label: m.label }))}
              />
            </div>
            <Segmented label="How far back" options={WEEK_CHOICES} value={weeks} onChange={setWeeks} />
            <Segmented label="Chart or table" options={VIEW_CHOICES} value={view} onChange={setView} />
          </div>

          {trendError && <LoadError title="Could not load the trend" message={trendError} onRetry={() => loadTrend(weeks)} />}

          {!trend && trendLoading && <ChartPlaceholder>Loading the trend…</ChartPlaceholder>}

          {trend && days.length === 0 && (
            <p className="text-sm text-text-weak">No figures recorded yet. The trend builds up as the daily sync runs.</p>
          )}

          {trend && days.length > 0 && (
            <>
              {view === 'chart' ? (
                <Suspense fallback={<ChartPlaceholder>Loading the chart…</ChartPlaceholder>}>
                  <TrendChart days={days} metric={metric} dimmed={trendLoading} />
                </Suspense>
              ) : (
                <TrendTable days={days} metric={metric} dimmed={trendLoading} />
              )}
              {rangeNote && (
                <Alert kind="info" title="The MSP range changed" className="mt-sm">
                  <p>{rangeNote}</p>
                </Alert>
              )}
              {days.length < 3 && (
                <Caption className="mt-sm block">
                  Only {days.length} {days.length === 1 ? 'day has' : 'days have'} figures so far. The trend builds up as the daily sync runs.
                </Caption>
              )}
            </>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
