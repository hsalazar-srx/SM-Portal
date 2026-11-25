// src/components/supply-chain/WorkbenchTab.tsx
// Uses skill: architecture/ui-ux-best-practices
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import supplyChainService, { type Category, type SupplyChainRole } from '@/services/supplyChainService';
import MspLinesView from './MspLinesView';
import PlannedBuysView from './PlannedBuysView';
import PoActionsView from './PoActionsView';
import { DEFAULT_DIVISION, ROW_TYPES, defaultRowType, type RowType, type WorkbenchPreset } from './workbenchState';

/**
 * The Workbench: one place for the three kinds of row a buyer works from, chosen at the top. PPW planned buys
 * (Stargile's PPW), MSP lines (the daily MSP file) and Open PO actions (the weekly supplier action report). Buyers open
 * on planned buys, where their day starts; planners and managers on MSP lines; a click on the Dashboard opens MSP
 * lines. Notes written on any row are kept in the Workbench, not in copies of exports.
 *
 * Each list loads when first shown and then stays, with its filters, while another is looked at, as the sheets of
 * one Excel workbook do. `initial` is what a click on the Dashboard asked it to open on (a card, a buyer); it is read
 * once, and the page remounts the tab for a new click.
 */
export default function WorkbenchTab({ role, initial }: { role: SupplyChainRole; initial?: WorkbenchPreset }) {
  const [rowType, setRowType] = useState<RowType>(() => defaultRowType(role, initial));
  const [opened, setOpened] = useState<ReadonlySet<RowType>>(() => new Set([rowType]));
  const [categories, setCategories] = useState<Category[]>([]);

  useEffect(() => {
    supplyChainService.getCategories().then(setCategories).catch(() => setCategories([]));
  }, []);

  function show(type: RowType) {
    setRowType(type);
    setOpened(o => (o.has(type) ? o : new Set(o).add(type)));
  }

  return (
    <div className="space-y-md">
      <div role="radiogroup" aria-label="What to show" className="inline-flex flex-wrap rounded-md border border-outline p-xs gap-xs">
        {ROW_TYPES.map(t => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={rowType === t.id}
            onClick={() => show(t.id)}
            className={cn(
              'rounded-sm px-md py-xs text-sm font-medium transition-colors duration-normal',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
              rowType === t.id ? 'bg-primary-600 text-white' : 'text-text-weak hover:text-text hover:bg-surface',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {opened.has('ppw') && (
        <div hidden={rowType !== 'ppw'}>
          <PlannedBuysView role={role} division={DEFAULT_DIVISION} categories={categories} active={rowType === 'ppw'} />
        </div>
      )}
      {opened.has('msp') && (
        <div hidden={rowType !== 'msp'}>
          <MspLinesView role={role} initial={initial} categories={categories} active={rowType === 'msp'} />
        </div>
      )}
      {opened.has('po') && (
        <div hidden={rowType !== 'po'}>
          <PoActionsView role={role} division={DEFAULT_DIVISION} categories={categories} active={rowType === 'po'} />
        </div>
      )}
    </div>
  );
}
