// Turns an Instapaper CSV export into SQL that adds its saved links.
// Links already here are skipped. Unread links go to Later; everything else
// (Archive, custom folders) goes to the archive.
//
//   node scripts/import-instapaper.ts instapaper-export.csv > /tmp/import.sql
//   wrangler d1 execute household --remote --file /tmp/import.sql
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kindOf } from '../src/lib/kind.ts';

const sql = (s: string | null) => (s === null ? 'NULL' : `'${s.replaceAll("'", "''")}'`);

/** Parses RFC 4180 CSV text (BOM, CRLF/LF/CR, quoted fields, escaped quotes, embedded newlines). */
export function parseCsv(input: string): string[][] {
	const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
	const rows: string[][] = [];
	let row: string[] = [];
	let field = '';
	let inQuotes = false;

	for (let i = 0; i < text.length; i++) {
		const ch = text[i];

		if (inQuotes) {
			if (ch === '"') {
				if (text[i + 1] === '"') {
					field += '"';
					i++;
				} else {
					inQuotes = false;
				}
			} else {
				field += ch;
			}
			continue;
		}

		if (ch === '"' && field === '') {
			inQuotes = true;
		} else if (ch === ',') {
			row.push(field);
			field = '';
		} else if (ch === '\r' || ch === '\n') {
			if (ch === '\r' && text[i + 1] === '\n') i++;
			row.push(field);
			field = '';
			if (!(row.length === 1 && row[0] === '')) rows.push(row);
			row = [];
		} else {
			field += ch;
		}
	}

	if (field !== '' || row.length > 0) {
		row.push(field);
		if (!(row.length === 1 && row[0] === '')) rows.push(row);
	}

	return rows;
}

function cleanUrl(raw: string): string | null {
	const trimmed = raw.trim();
	if (!trimmed) return null;
	try {
		const url = new URL(trimmed);
		if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
		url.hash = '';
		return url.href;
	} catch {
		return null;
	}
}

function timestampToIso(raw: string, fallback: string): string {
	const trimmed = raw.trim();
	if (!trimmed) return fallback;
	const seconds = Number(trimmed);
	if (!Number.isFinite(seconds) || seconds <= 0) return fallback;
	const date = new Date(seconds * 1000);
	return Number.isNaN(date.getTime()) ? fallback : date.toISOString();
}

export interface ImportResult {
	statements: string[];
	later: number;
	archived: number;
	skipped: number;
}

export function convertInstapaperCsv(csv: string, now: Date = new Date()): ImportResult {
	const rows = parseCsv(csv);
	if (rows.length === 0) return { statements: [], later: 0, archived: 0, skipped: 0 };

	const header = rows[0].map((col) => col.trim().toLowerCase());
	const urlIdx = header.indexOf('url');
	if (urlIdx === -1) throw new Error('Missing URL column in CSV header');
	const titleIdx = header.indexOf('title');
	const folderIdx = header.indexOf('folder');
	const timestampIdx = header.indexOf('timestamp');

	const fallback = now.toISOString();
	const statements: string[] = [];
	let later = 0;
	let archived = 0;
	let skipped = 0;

	for (const row of rows.slice(1)) {
		const url = cleanUrl(row[urlIdx] ?? '');
		if (!url) {
			skipped++;
			continue;
		}
		const title = (titleIdx === -1 ? '' : (row[titleIdx] ?? '')).trim() || new URL(url).hostname;
		const kind = kindOf(url, title);
		const addedAt = timestampToIso(timestampIdx === -1 ? '' : (row[timestampIdx] ?? ''), fallback);
		const folder = (folderIdx === -1 ? '' : (row[folderIdx] ?? '')).trim().toLowerCase();
		const archivedAt = folder === 'unread' ? null : addedAt;

		statements.push(
			`INSERT INTO stash_saved (url, title, kind, added_at, archived_at) VALUES (` +
				`${sql(url)}, ${sql(title)}, ${sql(kind)}, ${sql(addedAt)}, ${sql(archivedAt)}` +
				`) ON CONFLICT (url) DO NOTHING;`
		);
		if (archivedAt === null) later++;
		else archived++;
	}

	return { statements, later, archived, skipped };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const file = process.argv[2];
	if (!file) {
		console.error('Usage: node scripts/import-instapaper.ts <export.csv>');
		process.exit(1);
	}
	const csv = readFileSync(file, 'utf8');
	const { statements, later, archived, skipped } = convertInstapaperCsv(csv);
	if (statements.length) console.log(statements.join('\n'));
	console.error(`${later} later, ${archived} archived${skipped ? `, ${skipped} skipped` : ''}`);
}
