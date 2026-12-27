import { describe, expect, it } from 'vitest';
import { convertInstapaperCsv, parseCsv } from './import-instapaper.ts';

const NOW = new Date('2026-12-27T12:00:00.000Z');
const HEADER = 'URL,Title,Selection,Folder,Timestamp,Tags';

describe('parseCsv', () => {
	it('parses basic LF and CRLF lines and strips UTF-8 BOM', () => {
		const input = '\uFEFFa,b,c\r\n1,2,3\n4,5,6\r\n';
		expect(parseCsv(input)).toEqual([
			['a', 'b', 'c'],
			['1', '2', '3'],
			['4', '5', '6']
		]);
	});

	it('handles quoted fields, escaped quotes, embedded commas, and embedded newlines', () => {
		const input = `${HEADER}\r\nhttps://example.com,"Say ""hello"", world","line 1\r\nline 2, with ""quotes""",Unread,1700000000,"[""tag1""]"\r\n`;
		expect(parseCsv(input)).toEqual([
			['URL', 'Title', 'Selection', 'Folder', 'Timestamp', 'Tags'],
			[
				'https://example.com',
				'Say "hello", world',
				'line 1\r\nline 2, with "quotes"',
				'Unread',
				'1700000000',
				'["tag1"]'
			]
		]);
	});

	it('skips blank lines and returns empty array for empty input', () => {
		expect(parseCsv('')).toEqual([]);
		expect(parseCsv('\uFEFF\r\n\n')).toEqual([]);
		expect(parseCsv('a,b\n\n1,2\n\n')).toEqual([
			['a', 'b'],
			['1', '2']
		]);
	});

	it('handles trailing empty field at EOF', () => {
		expect(parseCsv('a,b\n1,')).toEqual([
			['a', 'b'],
			['1', '']
		]);
	});

	it('handles lone CR line endings', () => {
		expect(parseCsv('a,b\r1,2\r')).toEqual([
			['a', 'b'],
			['1', '2']
		]);
	});
});

describe('convertInstapaperCsv', () => {
	it('maps Unread (case-insensitive) to Later and everything else to Archive', () => {
		const csv = [
			HEADER,
			'https://example.com/1,One,,Unread,1700000000,',
			'https://example.com/2,Two,,unread,1700000100,',
			'https://example.com/3,Three,,UNREAD,1700000200,',
			'https://example.com/4,Four,,Archive,1700000300,',
			'https://example.com/5,Five,,Reading List,1700000400,',
			'https://example.com/6,Six,,,1700000500,'
		].join('\n');

		const res = convertInstapaperCsv(csv, NOW);
		expect(res.later).toBe(3);
		expect(res.archived).toBe(3);
		expect(res.skipped).toBe(0);
		expect(res.statements).toEqual([
			`INSERT INTO stash_saved (url, title, kind, added_at, archived_at) VALUES ('https://example.com/1', 'One', 'article', '2023-11-14T22:13:20.000Z', NULL) ON CONFLICT (url) DO NOTHING;`,
			`INSERT INTO stash_saved (url, title, kind, added_at, archived_at) VALUES ('https://example.com/2', 'Two', 'article', '2023-11-14T22:15:00.000Z', NULL) ON CONFLICT (url) DO NOTHING;`,
			`INSERT INTO stash_saved (url, title, kind, added_at, archived_at) VALUES ('https://example.com/3', 'Three', 'article', '2023-11-14T22:16:40.000Z', NULL) ON CONFLICT (url) DO NOTHING;`,
			`INSERT INTO stash_saved (url, title, kind, added_at, archived_at) VALUES ('https://example.com/4', 'Four', 'article', '2023-11-14T22:18:20.000Z', '2023-11-14T22:18:20.000Z') ON CONFLICT (url) DO NOTHING;`,
			`INSERT INTO stash_saved (url, title, kind, added_at, archived_at) VALUES ('https://example.com/5', 'Five', 'article', '2023-11-14T22:20:00.000Z', '2023-11-14T22:20:00.000Z') ON CONFLICT (url) DO NOTHING;`,
			`INSERT INTO stash_saved (url, title, kind, added_at, archived_at) VALUES ('https://example.com/6', 'Six', 'article', '2023-11-14T22:21:40.000Z', '2023-11-14T22:21:40.000Z') ON CONFLICT (url) DO NOTHING;`
		]);
	});

	it('escapes single quotes in titles and URLs', () => {
		const csv = [
			HEADER,
			`https://example.com/it's,"Bob's ""Great"" Post",,Unread,1700000000,`
		].join('\n');
		const res = convertInstapaperCsv(csv, NOW);
		expect(res.statements).toEqual([
			`INSERT INTO stash_saved (url, title, kind, added_at, archived_at) VALUES ('https://example.com/it''s', 'Bob''s "Great" Post', 'article', '2023-11-14T22:13:20.000Z', NULL) ON CONFLICT (url) DO NOTHING;`
		]);
	});

	it('detects videos via kindOf (video host and [video] title)', () => {
		const csv = [
			HEADER,
			'https://www.youtube.com/watch?v=abc123,A talk,,Unread,1700000000,',
			'https://news.ycombinator.com/item?id=1,My Talk [video],,Unread,1700000000,'
		].join('\n');
		const res = convertInstapaperCsv(csv, NOW);
		expect(res.statements[0]).toContain("'video'");
		expect(res.statements[1]).toContain("'video'");
	});

	it('strips URL hash fragments and falls back to hostname when title is empty', () => {
		const csv = [HEADER, 'https://www.example.com/post?a=1#section,   ,,Unread,1700000000,'].join(
			'\n'
		);
		const res = convertInstapaperCsv(csv, NOW);
		expect(res.statements).toEqual([
			`INSERT INTO stash_saved (url, title, kind, added_at, archived_at) VALUES ('https://www.example.com/post?a=1', 'www.example.com', 'article', '2023-11-14T22:13:20.000Z', NULL) ON CONFLICT (url) DO NOTHING;`
		]);
	});

	it('skips empty and invalid/non-http URLs', () => {
		const csv = [
			HEADER,
			',No URL,,Unread,1700000000,',
			'   ,Whitespace,,Unread,1700000000,',
			'not-a-url,Bad,,Unread,1700000000,',
			'javascript:alert(1),XSS,,Unread,1700000000,',
			'ftp://example.com/file,FTP,,Unread,1700000000,',
			'http://example.com/ok,OK,,Unread,1700000000,'
		].join('\n');
		const res = convertInstapaperCsv(csv, NOW);
		expect(res.later).toBe(1);
		expect(res.archived).toBe(0);
		expect(res.skipped).toBe(5);
		expect(res.statements).toHaveLength(1);
	});

	it('falls back to now when timestamp is missing or invalid', () => {
		const csv = [
			HEADER,
			'https://example.com/empty,Empty,,Unread,,',
			'https://example.com/bad,Bad,,Unread,not-a-number,',
			'https://example.com/zero,Zero,,Unread,0,',
			'https://example.com/neg,Neg,,Unread,-10,',
			'https://example.com/huge,Huge,,Unread,99999999999999999,'
		].join('\n');
		const res = convertInstapaperCsv(csv, NOW);
		expect(res.statements).toHaveLength(5);
		for (const stmt of res.statements) {
			expect(stmt).toContain(`'${NOW.toISOString()}'`);
		}
	});

	it('handles reordered columns, BOM, CRLF, and multiline selections', () => {
		const csv =
			'\uFEFFFolder,Timestamp,Selection,URL,Title\r\n' +
			'Archive,1700000000,"First line\r\n""quoted"", second line",https://example.com/a#top,"Title, with comma"\r\n' +
			'Unread,1700000001,,https://example.com/b,Second\r\n';
		const res = convertInstapaperCsv(csv, NOW);
		expect(res.later).toBe(1);
		expect(res.archived).toBe(1);
		expect(res.skipped).toBe(0);
		expect(res.statements).toEqual([
			`INSERT INTO stash_saved (url, title, kind, added_at, archived_at) VALUES ('https://example.com/a', 'Title, with comma', 'article', '2023-11-14T22:13:20.000Z', '2023-11-14T22:13:20.000Z') ON CONFLICT (url) DO NOTHING;`,
			`INSERT INTO stash_saved (url, title, kind, added_at, archived_at) VALUES ('https://example.com/b', 'Second', 'article', '2023-11-14T22:13:21.000Z', NULL) ON CONFLICT (url) DO NOTHING;`
		]);
	});

	it('returns empty result for empty CSV and throws when URL column is missing', () => {
		expect(convertInstapaperCsv('', NOW)).toEqual({
			statements: [],
			later: 0,
			archived: 0,
			skipped: 0
		});
		expect(() => convertInstapaperCsv('Title,Folder\nHi,Unread\n', NOW)).toThrow(/URL/);
	});
});
