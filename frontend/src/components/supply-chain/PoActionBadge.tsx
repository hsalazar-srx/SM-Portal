// src/components/supply-chain/PoActionBadge.tsx
// Uses skill: architecture/ui-ux-best-practices
import { Badge } from '@/components/ui/badge';
import type { PoActionCode } from '@/services/supplyChainService';
import { poActionVariant } from './rowFormat';

/**
 * The weekly supplier action report's action, in its own words, with MRP's new required date under it when there is
 * one. When MOVEX holds more than one MRP entry for the line the earliest is shown, and the badge says so.
 */
export default function PoActionBadge({
  action, name, newRequiredDate, otherMrpEntries = 0,
}: {
  action: PoActionCode;
  name: string;
  newRequiredDate?: string | null;
  otherMrpEntries?: number;
}) {
  return (
    <span className="flex flex-col items-start gap-xs">
      <Badge size="sm" variant={poActionVariant(action)}>{name}</Badge>
      {newRequiredDate && <span className="whitespace-nowrap text-xs text-text-weak">MRP wants {newRequiredDate}</span>}
      {otherMrpEntries > 0 && (
        <span className="text-xs text-text-weak"
          title="MOVEX holds more than one MRP entry for this PO line; the one with the earliest date is shown.">
          +{otherMrpEntries} more MRP {otherMrpEntries === 1 ? 'entry' : 'entries'}
        </span>
      )}
    </span>
  );
}
