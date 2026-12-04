import { describe, expect, it } from 'vitest';
import {
  MAX_CONTEXT, MAX_RESPONSE, MAX_ROWS, MAX_TEXT, buildContext, contextLines, feedbackParams, feedbackTextProblem, kindLabel,
  parseContext, responseProblem, statusLabel, statusVariant,
} from './feedback';

const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0';
const ENV = { browser: BROWSER, versions: { app: '0.2.0+4af23a7' } };

describe('buildContext', () => {
  it('says which tab the person was on, which build of the page they had, and which browser', () => {
    expect(buildContext('dashboard', null, ENV)).toEqual({ tab: 'dashboard', app: '0.2.0+4af23a7', browser: BROWSER });
  });

  it('adds the portal and Reporting-Service builds when they are known', () => {
    const context = buildContext('feedback', null, {
      browser: BROWSER, versions: { app: '0.2.0+4af23a7', portal: '1.0.0+4af23a7', reporting: null },
    });

    expect(context).toEqual({ tab: 'feedback', app: '0.2.0+4af23a7', portal: '1.0.0+4af23a7', browser: BROWSER });
  });

  it('attaches the list, division and lines the feedback was raised from', () => {
    const context = buildContext('workbench', { view: 'msp', division: 'D', rowKeys: ['9118010|ITEM1|1'] }, ENV);

    expect(context).toEqual({
      tab: 'workbench', view: 'msp', division: 'D', rows: ['9118010|ITEM1|1'], app: '0.2.0+4af23a7', browser: BROWSER,
    });
  });

  it(`keeps at most ${MAX_ROWS} lines, and says how many more there were`, () => {
    const keys = Array.from({ length: MAX_ROWS + 5 }, (_, i) => `MO${i}|ITEM|1`);

    const context = buildContext('workbench', { view: 'msp', rowKeys: keys }, ENV);

    expect(context.rows).toEqual(keys.slice(0, MAX_ROWS));
    expect(context.moreRows).toBe(5);
  });

  it(`never exceeds the server's ${MAX_CONTEXT}-character limit, even with long keys and a long browser name`, () => {
    const keys = Array.from({ length: MAX_ROWS }, (_, i) => `${'X'.repeat(300)}${i}`);

    const context = buildContext('workbench', { view: 'msp', rowKeys: keys }, { ...ENV, browser: 'B'.repeat(5000) });

    expect(JSON.stringify(context).length).toBeLessThanOrEqual(MAX_CONTEXT);
    expect((context.rows as string[]).length).toBeGreaterThan(0);
    expect(context.moreRows).toBe(MAX_ROWS - (context.rows as string[]).length);
    expect(context.app).toBe('0.2.0+4af23a7');   // the build is never dropped to make room
  });

  it('leaves out an empty list of lines', () => {
    expect(buildContext('workbench', { view: 'ppw', rowKeys: [] }, ENV)).not.toHaveProperty('rows');
  });
});

describe('contextLines', () => {
  it('lists what will be sent in words the person reads, in a fixed order', () => {
    const lines = contextLines({
      tab: 'workbench', view: 'msp', division: 'D', rows: ['A|1|1', 'B|2|1'], moreRows: 3,
      app: '0.2.0+4af23a7', portal: '1.0.0+4af23a7', reporting: '1.0.0+d7bfb3d', browser: BROWSER,
    });

    expect(lines).toEqual([
      ['Tab', 'Workbench'],
      ['List', 'MSP lines'],
      ['Division', 'D'],
      ['Lines', 'A|1|1, B|2|1 and 3 more'],
      ['Versions', 'Page 0.2.0+4af23a7 · Portal 1.0.0+4af23a7 · Reporting 1.0.0+d7bfb3d'],
      ['Browser', BROWSER],
    ]);
  });

  it('lists only the versions it has', () => {
    expect(contextLines({ app: '0.2.0+4af23a7' })).toEqual([['Versions', 'Page 0.2.0+4af23a7']]);
  });

  it('shows only what is there', () => {
    expect(contextLines({ tab: 'feedback', browser: BROWSER })).toEqual([['Tab', 'Feedback'], ['Browser', BROWSER]]);
  });

  it('shows an unknown tab or list by its code rather than hiding it', () => {
    expect(contextLines({ tab: 'later', view: 'other' })).toEqual([['Tab', 'later'], ['List', 'other']]);
  });
});

describe('parseContext', () => {
  it('reads a stored context back', () => {
    expect(parseContext('{"tab":"workbench","rows":["A|1|1"]}')).toEqual({ tab: 'workbench', rows: ['A|1|1'] });
  });

  it.each([null, '', 'not json', '[1,2]', '"text"'])('reads %j as no context', text => {
    expect(parseContext(text)).toBeNull();
  });
});

describe('feedbackTextProblem', () => {
  it('asks for some text', () => {
    expect(feedbackTextProblem('   ')).toMatch(/write/i);
  });

  it('accepts text up to the limit', () => {
    expect(feedbackTextProblem('x'.repeat(MAX_TEXT))).toBeNull();
  });

  it('refuses text over the limit and says how long it is', () => {
    expect(feedbackTextProblem('x'.repeat(MAX_TEXT + 1))).toMatch(/4,000.*4,001/);
  });
});

describe('responseProblem', () => {
  it('accepts no answer at all', () => {
    expect(responseProblem('')).toBeNull();
  });

  it('refuses an answer over the limit', () => {
    expect(responseProblem('x'.repeat(MAX_RESPONSE + 1))).toMatch(/2,000/);
  });
});

describe('labels', () => {
  // The stored codes stay bug, idea, question, fixed and wont-fix; only what people read changes (2026-12-04).
  it.each([['bug', 'Issue'], ['idea', 'Improvement'], ['question', 'Question']])('names the %s kind', (kind, label) => {
    expect(kindLabel(kind)).toBe(label);
  });

  it.each([
    ['new', 'New', 'info'],
    ['in-progress', 'In progress', 'warning'],
    ['fixed', 'Done', 'success'],
    ['wont-fix', 'Not planned', 'neutral'],
    ['answered', 'Answered', 'success'],
  ] as const)('names the %s status and colours it', (status, label, variant) => {
    expect(statusLabel(status)).toBe(label);
    expect(statusVariant(status)).toBe(variant);
  });

  it('shows an unknown kind or status by its code, in neutral', () => {
    expect(kindLabel('praise')).toBe('praise');
    expect(statusLabel('parked')).toBe('parked');
    expect(statusVariant('parked')).toBe('neutral');
  });
});

describe('feedbackParams', () => {
  it('sends nothing for every item from everyone', () => {
    expect(feedbackParams({ status: '', mine: false })).toEqual({});
  });

  it('sends the status and "mine" when chosen', () => {
    expect(feedbackParams({ status: 'new', mine: true })).toEqual({ status: 'new', mine: 'true' });
  });
});
