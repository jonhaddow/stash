import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testDb } from './test-db.ts';
import type { DB } from './db/index.ts';
import { listPositions, setPosition, startedVideos } from './positions.ts';

let db: DB;
beforeEach(async () => {
	db = await testDb();
});
afterEach(() => vi.useRealTimers());

describe('positions', () => {
	it('saves, updates and forgets a video’s position', async () => {
		await setPosition(db, 'dQw4w9WgXcQ', 42.7);
		await setPosition(db, 'abcdefghijk', 10);
		expect(await listPositions(db)).toEqual({ dQw4w9WgXcQ: 42, abcdefghijk: 10 });
		await setPosition(db, 'dQw4w9WgXcQ', 90);
		await setPosition(db, 'abcdefghijk', null);
		expect(await listPositions(db)).toEqual({ dQw4w9WgXcQ: 90 });
	});

	it('lists started videos, last watched first', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-11-01T10:00:00Z'));
		await setPosition(db, 'aaaaaaaaaaa', 10);
		vi.setSystemTime(new Date('2026-11-02T10:00:00Z'));
		await setPosition(db, 'bbbbbbbbbbb', 20);
		vi.setSystemTime(new Date('2026-11-03T10:00:00Z'));
		await setPosition(db, 'aaaaaaaaaaa', 30);
		expect(await startedVideos(db)).toEqual(['aaaaaaaaaaa', 'bbbbbbbbbbb']);
	});
});
