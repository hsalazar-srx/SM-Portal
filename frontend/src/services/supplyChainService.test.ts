import { afterEach, describe, expect, it, vi } from 'vitest';
import supplyChainService, { EntryConflictError, SupplyChainError } from './supplyChainService';

// The portal's own endpoint (SupplyChainController). The role comes from the person's AD groups on the server,
// so the browser only ever reads it: it must be treated as untrusted input and checked before it is used.

function json(status: number, body: unknown, statusText = ''): Response {
  return new Response(JSON.stringify(body), {
    status,
    statusText,
    headers: { 'Content-Type': 'application/json' },
  });
}

function stubFetch(respond: () => Promise<Response>) {
  const fetchMock = vi.fn(respond);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('supplyChainService.getAccess', () => {
  it('asks the portal who the person is, sending their Windows credentials', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(200, { allowed: true, role: 'buyer' })));

    await supplyChainService.getAccess();

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/supply-chain\/access$/);
    expect(init.method).toBe('GET');
    expect(init.credentials).toBe('include');
  });

  it.each(['buyer', 'planner', 'manager'] as const)('returns the %s role', async role => {
    stubFetch(() => Promise.resolve(json(200, { allowed: true, role })));

    expect(await supplyChainService.getAccess()).toEqual({ allowed: true, role });
  });

  it('returns no access for a person with no role', async () => {
    stubFetch(() => Promise.resolve(json(200, { allowed: false, role: null })));

    expect(await supplyChainService.getAccess()).toEqual({ allowed: false, role: null });
  });

  it.each([
    ['an unknown role', { allowed: true, role: 'admin' }],
    ['a missing role', { allowed: true }],
    ['a role in the wrong case', { allowed: true, role: 'Manager' }],
    ['allowed as text', { allowed: 'true', role: 'manager' }],
  ])('treats %s as no access, never as a guess', async (_label, body) => {
    stubFetch(() => Promise.resolve(json(200, body)));

    expect(await supplyChainService.getAccess()).toEqual({ allowed: false, role: null });
  });

  it('throws the server\'s own message when the check fails', async () => {
    stubFetch(() => Promise.resolve(json(502, { error: 'The Workbench is temporarily unavailable.' }, 'Bad Gateway')));

    await expect(supplyChainService.getAccess()).rejects.toThrow('The Workbench is temporarily unavailable.');
  });

  it('falls back to the HTTP status when the failure has no message', async () => {
    stubFetch(() => Promise.resolve(new Response('<html>oops</html>', { status: 500, statusText: 'Server Error' })));

    await expect(supplyChainService.getAccess()).rejects.toThrow('HTTP 500: Server Error');
  });

  it('lets a network failure through, so the page can say the check could not be made', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));

    await expect(supplyChainService.getAccess()).rejects.toThrow('Failed to fetch');
  });
});

describe('supplyChainService.getRows', () => {
  const PAGE = { rows: [], total: 0, page: 1, pageSize: 50, liveAvailable: true, correlationId: 'c1' };

  it('asks for the page with the filters as query parameters, sending Windows credentials', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(200, PAGE)));

    await supplyChainService.getRows({ division: 'D', card: 'noPo', page: '2', search: 'R&D 50%' });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const parsed = new URL(url);
    expect(parsed.pathname).toMatch(/\/supply-chain\/rows$/);
    expect(parsed.searchParams.get('division')).toBe('D');
    expect(parsed.searchParams.get('card')).toBe('noPo');
    expect(parsed.searchParams.get('page')).toBe('2');
    expect(parsed.searchParams.get('search')).toBe('R&D 50%');   // encoded and decoded intact
    expect(init.credentials).toBe('include');
  });

  it('can be cancelled: the signal goes to the request', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(200, PAGE)));
    const controller = new AbortController();

    await supplyChainService.getRows({ division: 'D' }, controller.signal);

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.signal).toBe(controller.signal);
  });

  it('returns the page as the portal sent it', async () => {
    stubFetch(() => Promise.resolve(json(200, { ...PAGE, total: 1234, liveAvailable: false })));

    const page = await supplyChainService.getRows({ division: 'D' });

    expect(page.total).toBe(1234);
    expect(page.liveAvailable).toBe(false);
  });

  it('shows Reporting-Service\'s own explanation for a rejected request', async () => {
    // Reporting-Service answers { code, message }; the portal's own faults answer { error }. Both read well to a person.
    stubFetch(() => Promise.resolve(json(400, { code: 'PARAMETER_VALIDATION_FAILED', message: 'card must be one of: noPo, ng.' })));

    await expect(supplyChainService.getRows({ division: 'D', card: 'x' })).rejects.toThrow('card must be one of: noPo, ng.');
  });

  it('shows the portal\'s message when Reporting-Service is unavailable', async () => {
    stubFetch(() => Promise.resolve(json(502, { error: 'The Workbench is temporarily unavailable. Please try again shortly.' })));

    await expect(supplyChainService.getRows({ division: 'D' })).rejects.toThrow('temporarily unavailable');
  });
});

describe('supplyChainService.getSummary', () => {
  it('asks for the cards and backlog of a division', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(200, { openLines: 3, cards: {}, backlog: [], liveAvailable: true })));

    const summary = await supplyChainService.getSummary({ division: 'D', refresh: 'true' });

    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    const parsed = new URL(url);
    expect(parsed.pathname).toMatch(/\/supply-chain\/summary$/);
    expect(parsed.searchParams.get('refresh')).toBe('true');
    expect(summary.openLines).toBe(3);
  });
});

describe('supplyChainService.getTrend', () => {
  it('asks for the daily figures of a division over a number of weeks', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(200, { days: [], correlationId: 'c' })));

    await supplyChainService.getTrend({ division: 'D', weeks: '12' });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const parsed = new URL(url);
    expect(parsed.pathname).toMatch(/\/supply-chain\/trend$/);
    expect(parsed.searchParams.get('division')).toBe('D');
    expect(parsed.searchParams.get('weeks')).toBe('12');
    expect(init.credentials).toBe('include');
  });

  it('returns the days as the portal sent them, oldest first, with a null where MOVEX could not be read', async () => {
    stubFetch(() => Promise.resolve(json(200, {
      days: [
        { date: '2026-11-12', openLines: 100, cards: { noPo: 10, ng: null } },
        { date: '2026-11-13', openLines: 98, cards: { noPo: 9, ng: 40 } },
      ],
      correlationId: 'c',
    })));

    const trend = await supplyChainService.getTrend({ division: 'D' });

    expect(trend.days.map(d => d.date)).toEqual(['2026-11-12', '2026-11-13']);
    expect(trend.days[0].cards.ng).toBeNull();
    expect(trend.days[1].cards.ng).toBe(40);
  });

  it('keeps the MSP range of each day when the server sends it, and leaves it out when it does not', async () => {
    stubFetch(() => Promise.resolve(json(200, {
      days: [
        { date: '2026-11-05', openLines: 6441, cards: {}, rangeMonths: 6 },
        { date: '2026-11-06', openLines: 9464, cards: {}, rangeMonths: 12 },
        { date: '2026-11-09', openLines: 9280, cards: {}, rangeMonths: null },
        { date: '2026-11-10', openLines: 9232, cards: {} },
      ],
      correlationId: 'c',
    })));

    const trend = await supplyChainService.getTrend({ division: 'D' });

    expect(trend.days.map(d => d.rangeMonths)).toEqual([6, 12, null, undefined]);
  });

  it('shows the server\'s own words when it refuses', async () => {
    stubFetch(() => Promise.resolve(json(400, { code: 'PARAMETER_VALIDATION_FAILED', message: 'weeks must be 1 to 52.' })));

    await expect(supplyChainService.getTrend({ division: 'D', weeks: '99' })).rejects.toThrow('weeks must be 1 to 52.');
  });
});

describe('supplyChainService.getPlannedBuys', () => {
  it('asks for the planned buys of a division with the filters as query parameters, and can be cancelled', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(200, {
      rows: [], total: 0, page: 1, pageSize: 50, windowDays: 14, liveAvailable: true, correlationId: 'c',
    })));
    const controller = new AbortController();

    const page = await supplyChainService.getPlannedBuys({ division: 'D', withinWindowOnly: 'true' }, controller.signal);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const parsed = new URL(url);
    expect(parsed.pathname).toMatch(/\/supply-chain\/planned-buys$/);
    expect(parsed.searchParams.get('withinWindowOnly')).toBe('true');
    expect(init.credentials).toBe('include');
    expect(init.signal).toBe(controller.signal);
    expect(page.windowDays).toBe(14);
  });

  it('shows the server\'s own words when it refuses', async () => {
    stubFetch(() => Promise.resolve(json(400, { code: 'PARAMETER_VALIDATION_FAILED', message: 'Division X has no PPW window configured' })));

    await expect(supplyChainService.getPlannedBuys({ division: 'X' })).rejects.toThrow('Division X has no PPW window configured');
  });
});

describe('supplyChainService.getPoActions', () => {
  it('asks for the open PO lines of a division with the action codes, and returns the action types for the filter', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(200, {
      rows: [], total: 0, page: 1, pageSize: 50, liveAvailable: true, correlationId: 'c',
      actionTypes: [{ code: 'DEFER', name: 'Goods to be Deferred', hint: null }],
    })));

    const page = await supplyChainService.getPoActions({ division: 'D', actions: 'DEFER,CONFIRM' });

    const [url] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const parsed = new URL(url);
    expect(parsed.pathname).toMatch(/\/supply-chain\/po-actions$/);
    expect(parsed.searchParams.get('actions')).toBe('DEFER,CONFIRM');
    expect(page.actionTypes[0].name).toBe('Goods to be Deferred');
  });
});

describe('supplyChainService.getCategories', () => {
  it('returns the Category menu', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(200, [{ name: 'Received', example: null }, { name: 'Expediting', example: 'DHL' }])));

    const menu = await supplyChainService.getCategories();

    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(new URL(url).pathname).toMatch(/\/supply-chain\/categories$/);
    expect(menu.map(c => c.name)).toEqual(['Received', 'Expediting']);
  });
});

describe('supplyChainService.saveEntry', () => {
  const REQUEST = {
    division: 'D', lineKey: '9100001|ITEM-0001|1', category: 'Expediting', expected: { category: null },
  };
  const SAVED_ENTRY = {
    category: 'Expediting', details: null, plannersNotes: null, updatedBy: String.raw`SRXGLOBAL\hsalazar`, updatedUtc: '2026-11-12T01:00:00',
  };

  it('sends the change as a JSON PATCH with Windows credentials', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(200, { status: 'Saved', entry: SAVED_ENTRY, correlationId: 'c1' })));

    await supplyChainService.saveEntry(REQUEST);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/supply-chain\/entry$/);
    expect(init.method).toBe('PATCH');
    expect(init.credentials).toBe('include');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body as string)).toEqual(REQUEST);   // exactly what was given: nothing added, nothing dropped
  });

  it('keeps a null in "expected": it means the screen showed the field empty, and is not the same as leaving it out', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(200, { status: 'Saved', entry: SAVED_ENTRY })));

    await supplyChainService.saveEntry(REQUEST);

    const sent = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(sent.expected).toEqual({ category: null });
  });

  it('returns whether it was saved and the line\'s entry afterwards', async () => {
    stubFetch(() => Promise.resolve(json(200, { status: 'Saved', entry: SAVED_ENTRY })));

    const saved = await supplyChainService.saveEntry(REQUEST);

    expect(saved.status).toBe('Saved');
    expect(saved.entry.category).toBe('Expediting');
    expect(saved.entry.updatedBy).toBe(String.raw`SRXGLOBAL\hsalazar`);
  });

  it('reports "NoChange" when the server found the value already there', async () => {
    stubFetch(() => Promise.resolve(json(200, { status: 'NoChange', entry: SAVED_ENTRY })));

    expect((await supplyChainService.saveEntry(REQUEST)).status).toBe('NoChange');
  });

  it('turns a 409 into an EntryConflictError that says who changed it, when, and what it holds now', async () => {
    const theirs = { ...SAVED_ENTRY, category: 'Received' };
    stubFetch(() => Promise.resolve(json(409, {
      code: 'EDIT_CONFLICT', message: 'Category was changed by SRXGLOBAL\\ypkhor10 since it was loaded.',
      field: 'Category', changedBy: String.raw`SRXGLOBAL\ypkhor10`, changedUtc: '2026-11-12T00:30:00', entry: theirs,
    })));

    const error = await supplyChainService.saveEntry(REQUEST).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(EntryConflictError);
    const conflict = error as EntryConflictError;
    expect(conflict.field).toBe('category');                 // the server names the field in PascalCase; the screen uses camelCase
    expect(conflict.changedBy).toBe(String.raw`SRXGLOBAL\ypkhor10`);
    expect(conflict.changedUtc).toBe('2026-11-12T00:30:00');
    expect(conflict.entry.category).toBe('Received');
    expect(conflict.message).toContain('was changed by');
  });

  it('copes with a conflict that does not know who changed it', async () => {
    stubFetch(() => Promise.resolve(json(409, { code: 'EDIT_CONFLICT', message: 'changed', field: 'Details', changedBy: null, changedUtc: null, entry: SAVED_ENTRY })));

    const conflict = await supplyChainService.saveEntry(REQUEST).catch((e: unknown) => e) as EntryConflictError;

    expect(conflict.field).toBe('details');
    expect(conflict.changedBy).toBeNull();
  });

  it('treats a conflict that names a field this screen does not know as an ordinary error, still with its message', async () => {
    stubFetch(() => Promise.resolve(json(409, { code: 'EDIT_CONFLICT', message: 'Something else changed.', field: 'Colour', entry: SAVED_ENTRY })));

    const error = await supplyChainService.saveEntry(REQUEST).catch((e: unknown) => e);

    expect(error).not.toBeInstanceOf(EntryConflictError);
    expect((error as Error).message).toBe('Something else changed.');
  });

  it.each([
    [400, { code: 'INVALID_CATEGORY', message: '\'Foo\' is not on the Category menu.' }, 'not on the Category menu'],
    [403, { code: 'FIELD_NOT_ALLOWED', message: 'planner may not change Category on this line.' }, 'may not change Category'],
    [404, { code: 'LINE_NOT_FOUND', message: 'No such line, or it is not one of yours.' }, 'No such line'],
    [503, { code: 'STORE_BUSY', message: 'The Workbench is busy saving someone else\'s change.' }, 'busy saving'],
    [502, { error: 'The Workbench is temporarily unavailable. Please try again shortly.' }, 'temporarily unavailable'],
  ])('shows the server\'s own explanation for a %i, which is not a conflict', async (status, body, text) => {
    stubFetch(() => Promise.resolve(json(status, body)));

    const error = await supplyChainService.saveEntry(REQUEST).catch((e: unknown) => e);

    expect(error).not.toBeInstanceOf(EntryConflictError);
    expect((error as Error).message).toContain(text);
  });

  it('says which HTTP status refused it, and how long the server asked to wait, so a caller can tell "busy" from "no"', async () => {
    stubFetch(() => Promise.resolve(new Response(JSON.stringify({ code: 'STORE_BUSY', message: 'The Workbench is busy.' }), {
      status: 503, headers: { 'Content-Type': 'application/json', 'Retry-After': '3' },
    })));

    const error = await supplyChainService.saveEntry(REQUEST).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(SupplyChainError);
    expect(error).toMatchObject({ message: 'The Workbench is busy.', status: 503, retryAfter: 3 });
  });

  it('has no wait to report when the server did not ask for one', async () => {
    stubFetch(() => Promise.resolve(json(400, { code: 'X', message: 'no' })));

    const error = await supplyChainService.saveEntry(REQUEST).catch((e: unknown) => e);

    expect(error).toMatchObject({ status: 400, retryAfter: null });
  });

  it('lets a network failure through, so the cell can say the change was not saved', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));

    await expect(supplyChainService.saveEntry(REQUEST)).rejects.toThrow('Failed to fetch');
  });
});

describe('supplyChainService feedback', () => {
  const ITEM = {
    id: 7, createdUtc: '2026-12-04T01:02:03Z', createdBy: String.raw`SRXGLOBAL\someone`, role: 'buyer', kind: 'bug',
    text: 'The ETA is blank', context: '{"tab":"workbench"}', status: 'new', statusBy: null, statusUtc: null, response: null,
  };

  it('lists items with the status and "mine" as query parameters', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(200, {
      items: [ITEM], kinds: ['bug', 'idea', 'question'], statuses: ['new', 'fixed'], correlationId: 'c',
    })));

    const list = await supplyChainService.getFeedback({ status: 'new', mine: 'true' });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const parsed = new URL(url);
    expect(parsed.pathname).toMatch(/\/supply-chain\/feedback$/);
    expect(parsed.searchParams.get('status')).toBe('new');
    expect(parsed.searchParams.get('mine')).toBe('true');
    expect(init.credentials).toBe('include');
    expect(list.items[0].id).toBe(7);
  });

  it('raises an item as a JSON POST, sending the context as an object', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(201, { item: ITEM, correlationId: 'c' })));
    const request = { kind: 'bug' as const, text: 'The ETA is blank', context: { tab: 'workbench', rows: ['A|1|1'] } };

    const saved = await supplyChainService.submitFeedback(request);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/supply-chain\/feedback$/);
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body as string)).toEqual(request);
    expect(saved.id).toBe(7);
  });

  it('changes an item\'s status as a JSON PATCH to the item', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(200, { item: { ...ITEM, status: 'fixed' }, correlationId: 'c' })));

    const saved = await supplyChainService.updateFeedback(7, { status: 'fixed', response: 'Fixed in today\'s release' });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/supply-chain\/feedback\/7$/);
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body as string)).toEqual({ status: 'fixed', response: 'Fixed in today\'s release' });
    expect(saved.status).toBe('fixed');
  });

  it('shows the server\'s own words when it refuses', async () => {
    stubFetch(() => Promise.resolve(json(403, { code: 'FEEDBACK_MANAGERS_ONLY', message: 'Only managers change the status of feedback.' })));

    await expect(supplyChainService.updateFeedback(7, { status: 'fixed' })).rejects.toThrow('Only managers');
  });
});

describe('supplyChainService.canAccess', () => {
  it('is true for a person with a role', async () => {
    stubFetch(() => Promise.resolve(json(200, { allowed: true, role: 'planner' })));

    expect(await supplyChainService.canAccess()).toBe(true);
  });

  it('is false for a person with no role', async () => {
    stubFetch(() => Promise.resolve(json(200, { allowed: false, role: null })));

    expect(await supplyChainService.canAccess()).toBe(false);
  });

  it('is false, not an error, when the check fails: the Welcome tile just stays off', async () => {
    stubFetch(() => Promise.resolve(json(502, { error: 'down' })));
    expect(await supplyChainService.canAccess()).toBe(false);

    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(await supplyChainService.canAccess()).toBe(false);
  });
});
