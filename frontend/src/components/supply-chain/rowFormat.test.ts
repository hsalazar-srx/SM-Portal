import { describe, expect, it } from 'vitest';
import {
  DAILY_MARK,
  buyStatusVariant,
  dateText,
  freshnessCaption,
  etaText,
  lineCorrections,
  formatNumber,
  lineCount,
  mspFileText,
  okNgDisplay,
  poActionOrder,
  poActionVariant,
  poStatusText,
  updatedText,
  utcText,
} from './rowFormat';

describe('poActionVariant', () => {
  it('marks what needs doing soonest in red and the quiet ones in grey', () => {
    expect(poActionVariant('CANCEL')).toBe('error');
    expect(poActionVariant('BRING_FORWARD')).toBe('error');
    expect(poActionVariant('CONFIRM')).toBe('warning');
    expect(poActionVariant('DEFER')).toBe('info');
    expect(poActionVariant('NO_ACTION')).toBe('neutral');
    expect(poActionVariant('NOTE_NO_ACTION')).toBe('neutral');
  });

  it('shows a PO not yet sent as information: there is nothing for the supplier to act on yet', () => {
    expect(poActionVariant('NOT_SENT')).toBe('info');
  });
});

describe('poActionOrder', () => {
  it('sorts the actions in the supplier report\'s order, then POs not yet sent, and no action as empty', () => {
    const codes = ['NOT_SENT', 'DEFER', 'CANCEL', 'NO_ACTION', 'CONFIRM'] as const;

    expect([...codes].sort((a, b) => poActionOrder(a)! - poActionOrder(b)!))
      .toEqual(['CANCEL', 'CONFIRM', 'DEFER', 'NO_ACTION', 'NOT_SENT']);
    expect(poActionOrder(null)).toBeNull();
    expect(poActionOrder(undefined)).toBeNull();
  });
});

describe('lineCorrections', () => {
  const raised = { poLine: '5311696.1.0', status: '15', entered: '2026-12-03T10:30:00' };

  it('has nothing to say about a line MOVEX agrees with', () => {
    expect(lineCorrections({ poCancelled: false, poRaisedSinceFile: null })).toEqual([]);
    expect(lineCorrections({})).toEqual([]);   // a Reporting-Service older than the fields
  });

  it('says when the PO was cancelled in MOVEX, in red, and why the line is back in No PO', () => {
    const [cancelled] = lineCorrections({ poCancelled: true });

    expect(cancelled.label).toBe('PO cancelled in MOVEX');
    expect(cancelled.variant).toBe('error');
    expect(cancelled.title).toMatch(/No PO/);
  });

  it('names the PO raised since the file and when, without claiming it covers this MO', () => {
    const [shown] = lineCorrections({ poRaisedSinceFile: raised });

    expect(shown.label).toBe('PO raised since the MSP file: 5311696.1.0');
    expect(shown.title).toContain('2026-12-03 10:30');
    expect(shown.title).toMatch(/not yet sent/i);
    expect(shown.title).toMatch(/by item/);
  });

  it('shows both when a cancelled PO has been replaced', () => {
    expect(lineCorrections({ poCancelled: true, poRaisedSinceFile: raised }).map(c => c.label))
      .toEqual(['PO cancelled in MOVEX', 'PO raised since the MSP file: 5311696.1.0']);
  });
});
import type { LiveFields } from '@/services/supplyChainService';

const live = (over: Partial<LiveFields> = {}): LiveFields =>
  ({ state: 'Found', poStatus: '35', eta: '2026-11-27', requestedDate: '2026-11-03', ...over });

describe('okNgDisplay', () => {
  it('shows OK in green and NG in red', () => {
    expect(okNgDisplay('OK')).toMatchObject({ label: 'OK', variant: 'success' });
    expect(okNgDisplay('NG')).toMatchObject({ label: 'NG', variant: 'error' });
  });

  it('shows a question mark, with the reason, when it cannot be known: never a guessed NG', () => {
    const d = okNgDisplay(null);

    expect(d).toMatchObject({ label: '?', variant: 'neutral' });
    expect(d.title).toMatch(/MOVEX could not be read/);
  });
});

describe('buyStatusVariant', () => {
  it.each([
    ['No purchase order', 'error'],
    ['Now Overdue', 'error'],
    ['Late Order', 'warning'],
    ['Unconfirmed PO', 'warning'],
    ['Order not printed', 'warning'],
    ['OK', 'success'],
    ['At QC inspection', 'success'],
  ])('colours MSP\'s "%s" as %s', (status, variant) => {
    expect(buyStatusVariant(status)).toBe(variant);
  });

  it('leaves an unknown or missing status neutral rather than guessing', () => {
    expect(buyStatusVariant('Something new')).toBe('neutral');
    expect(buyStatusVariant(null)).toBe('neutral');
  });
});

describe('etaText', () => {
  it('shows the confirmed date when MOVEX has one', () => {
    expect(etaText(live())).toBe('2026-11-27');
  });

  it('says there is no date yet when the line is in MOVEX but has no confirmed date', () => {
    expect(etaText(live({ eta: null, poStatus: '20' }))).toBe('No date yet');
  });

  it('says the PO line is not in MOVEX', () => {
    expect(etaText(live({ state: 'NotInMovex', eta: null, poStatus: null }))).toBe('Not in MOVEX');
  });

  it('shows a dash for a line with no PO line, and a question mark when MOVEX could not be read', () => {
    expect(etaText(live({ state: 'None', eta: null, poStatus: null }))).toBe('—');
    expect(etaText(live({ state: 'Unavailable', eta: null, poStatus: null }))).toBe('?');
  });
});

describe('poStatusText', () => {
  it('shows the PO line status, a dash when there is none, and a question mark when unknown', () => {
    expect(poStatusText(live())).toBe('35');
    expect(poStatusText(live({ state: 'None', poStatus: null }))).toBe('—');
    expect(poStatusText(live({ state: 'Unavailable', poStatus: null }))).toBe('?');
  });
});

describe('formatNumber', () => {
  it.each([
    [1180, '1,180'],
    [590.5, '590.5'],
    [0.21, '0.21'],
    [0.05, '0.05'],
    [0, '0'],
  ])('shows %f as %s', (n, text) => {
    expect(formatNumber(n)).toBe(text);
  });

  it('shows a dash when there is no number', () => {
    expect(formatNumber(null)).toBe('—');
    expect(formatNumber(undefined)).toBe('—');
  });
});

describe('dateText', () => {
  it('shows an ISO date as it is, and a dash for none', () => {
    expect(dateText('2026-11-27')).toBe('2026-11-27');
    expect(dateText(null)).toBe('—');
  });
});

describe('lineCount', () => {
  it('says how many lines, singular for one, with thousands separators', () => {
    expect(lineCount(0)).toBe('0 lines');
    expect(lineCount(1)).toBe('1 line');
    expect(lineCount(2)).toBe('2 lines');
    expect(lineCount(1234)).toBe('1,234 lines');
  });
});

describe('utcText', () => {
  it('shows a UTC stamp to the minute, saying it is UTC', () => {
    expect(utcText('2026-11-12T00:30:45')).toBe('2026-11-12 00:30 UTC');
    expect(utcText('2026-11-12T00:30:00.1234567')).toBe('2026-11-12 00:30 UTC');
  });
});

describe('mspFileText', () => {
  it('names the time the MSP file was written, as written: server time, no zone conversion', () => {
    expect(mspFileText({ fileName: 'MSP-20261109.xlsx', writtenAt: '2026-11-09T05:50:00' }))
      .toBe('MSP file of 2026-11-09 05:50');
  });

  it('says so when no MSP file has been applied for the division yet', () => {
    expect(mspFileText(null)).toBe('no MSP file loaded yet');
    expect(mspFileText(undefined)).toBe('no MSP file loaded yet');
  });
});

describe('freshnessCaption', () => {
  const file = { fileName: 'MSP-20261109.xlsx', writtenAt: '2026-11-09T05:50:00' };

  it('names the MSP file behind the marked columns, then when MOVEX was read and what is live', () => {
    expect(freshnessCaption({ mspFile: file }, '10:42')).toBe(
      `${DAILY_MARK} Daily columns: MSP file of 2026-11-09 05:50. Updated 10:42. `
      + 'PO status, ETA, OK/NG, PO action and POs raised or cancelled since the file are read live from MOVEX '
      + 'and kept for up to a minute.');
  });

  it('says when POs raised since the file could not be looked for, so No PO is the file\'s view', () => {
    expect(freshnessCaption({ mspFile: file, newPosChecked: false }, '10:42'))
      .toMatch(/POs raised since the file could not be checked, so No PO is as the file says\.$/);
    expect(freshnessCaption({ mspFile: file, newPosChecked: true }, '10:42')).not.toMatch(/could not be checked/);
    expect(freshnessCaption({ mspFile: file }, '10:42')).not.toMatch(/could not be checked/);   // older service
  });

  it('says no file is loaded for a division never synced, rather than leaving the marked columns unexplained', () => {
    expect(freshnessCaption({ mspFile: null }, '10:42')).toMatch(/^◷ Daily columns: no MSP file loaded yet\. Updated 10:42\./);
  });

  it('claims nothing about the file while the list is still loading', () => {
    expect(freshnessCaption(null, null)).toBe('PO status, ETA, OK/NG, PO action and POs raised or cancelled since '
      + 'the file are read live from MOVEX and kept for up to a minute.');
  });
});

describe('updatedText', () => {
  const changed = (updatedBy: string | null) =>
    ({ category: null, details: null, plannersNotes: null, updatedBy, updatedUtc: '2026-11-10T01:00:00' });

  it('drops the domain from a Windows account name', () => {
    expect(updatedText(changed(String.raw`SRXGLOBAL\ypkhor10`))).toBe('ypkhor10 · 2026-11-10');
    expect(updatedText(changed('plain'))).toBe('plain · 2026-11-10');
    expect(updatedText(changed(null))).toBe(' · 2026-11-10');
  });

  it('says "never" for a line nobody has changed', () => {
    expect(updatedText({ category: null, details: null, plannersNotes: null, updatedBy: null, updatedUtc: null })).toBe('never');
  });

  it('shows who last changed it and the day', () => {
    const entry = { category: 'Received', details: null, plannersNotes: null,
      updatedBy: String.raw`SRXGLOBAL\ypkhor10`, updatedUtc: '2026-11-10T01:00:00' };

    expect(updatedText(entry)).toBe('ypkhor10 · 2026-11-10');
  });
});
