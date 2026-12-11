import { expect, test } from '@playwright/test';
import { open, pull, swipe } from './helpers.ts';

test('feed entries, unread only by default, and saving one for later', async ({ page }) => {
	await open(page, '/');
	await expect(page.getByRole('link', { name: /^All about oolong/ })).toBeVisible();
	await expect(page.getByRole('link', { name: /^Sourdough in a day/ })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Manage' })).toHaveAttribute(
		'href',
		'/settings/feeds'
	);

	// Unread ones only, unless the Unread chip is turned off.
	await expect(page.getByRole('link', { name: /^Bagels/ })).toBeHidden();
	await page.getByRole('link', { name: 'Unread', exact: true }).click();
	await expect(page.getByRole('link', { name: /^Bagels/ })).toBeVisible();
	await page.getByRole('link', { name: 'Unread', exact: true }).click();

	// Swiping left saves it and marks it read; it stays put until the list is refreshed.
	const row = () => page.getByRole('listitem').filter({ hasText: 'Sourdough in a day' });
	const saved = page.waitForResponse((r) => r.url().includes('/save'));
	await swipe(page, row(), -150);
	await expect(page.getByRole('status')).toContainText('In Later: Sourdough in a day');
	await expect(row()).toContainText('In Later');
	await expect(row().getByLabel('Unread')).toBeHidden();
	await saved;
	await open(page, '/later?kind=video');
	await expect(page.getByRole('link', { name: /^Sourdough in a day/ })).toBeVisible();

	// With read ones shown it's there, read and in Later. Taking it out and
	// marking it unread leaves things as the other tests expect.
	await open(page, '/?all=1');
	await expect(row()).toContainText('In Later');
	await expect(row().getByLabel('Unread')).toBeHidden();
	await swipe(page, row(), -150);
	await expect(row()).not.toContainText('In Later');
	const unread = page.waitForResponse((r) => r.url().includes('/read'));
	await swipe(page, row(), 150);
	await unread;
	await open(page, '/');
	await expect(row().getByLabel('Unread')).toBeVisible();
});

test('swiping right marks an entry read or unread, in place', async ({ page }) => {
	await open(page, '/');
	const row = page.getByRole('listitem').filter({ hasText: 'Green tea, cold' });
	await expect(row.getByLabel('Unread')).toBeVisible();
	// A short swipe does nothing, and opens nothing.
	await swipe(page, row, 40);
	await expect(row.getByLabel('Unread')).toBeVisible();
	const tab = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Feeds/ });
	const before = Number((await tab.textContent())!.match(/(\d+) unread/)![1]);
	const read = page.waitForResponse((r) => r.url().includes('/read'));
	await swipe(page, row, 150);
	// The tab's count drops straight away.
	await expect(tab).toContainText(`${before - 1} unread`);
	await read;
	await expect(row.getByLabel('Unread')).toBeHidden();
	// Saving another reloads the list, and this one stays.
	await swipe(page, page.getByRole('listitem').filter({ hasText: 'All about oolong' }), -150);
	await expect(page.getByRole('status')).toContainText('In Later: All about oolong');
	await expect(row).toBeVisible();
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(row).toBeVisible();

	// Pulling down from the top refreshes the list, and it's gone.
	await pull(page);
	await expect(row).toHaveCount(0);
	await expect(page.getByRole('link', { name: /^All about oolong/ })).toBeVisible();

	await open(page, '/?all=1');
	const unread = page.waitForResponse((r) => r.url().includes('/read'));
	await swipe(page, row, 150);
	await unread;
	await open(page, '/');
	await expect(row.getByLabel('Unread')).toBeVisible();
});

test('opening an entry marks it read', async ({ page, context }) => {
	await open(page, '/');
	const row = page.getByRole('listitem').filter({ hasText: 'Green tea, cold' });
	await expect(row.getByLabel('Unread')).toBeVisible();
	const popup = context.waitForEvent('page');
	const read = page.waitForResponse((r) => r.url().includes('/read'));
	await row.getByRole('link').click();
	await (await popup).close();
	await read;
	await expect(row.getByLabel('Unread')).toBeHidden();
	await open(page, '/?all=1');
	await expect(
		page.getByRole('listitem').filter({ hasText: 'Green tea, cold' }).getByLabel('Unread')
	).toBeHidden();
});

test('filtering by feed via the feed picker and marking all read with undo', async ({ page }) => {
	await open(page, '/');
	await page.getByRole('button', { name: 'All feeds' }).click();
	const picker = page.getByRole('dialog', { name: 'Filter by feed' });
	await picker.getByRole('link', { name: /Tea Blog/ }).click();
	await expect(picker).toBeHidden();
	await expect(page.getByRole('link', { name: /^All about oolong/ })).toBeVisible();
	await expect(page.getByRole('link', { name: /^Sourdough in a day/ })).toBeHidden();

	const mark = page.waitForResponse((r) => r.url().includes('/markAllRead'));
	await page.getByRole('button', { name: 'Mark all read' }).click();
	await expect(page.getByRole('status')).toContainText('Marked Tea Blog read');
	await mark;

	const undo = page.waitForResponse((r) => r.url().includes('/undoMarkAllRead'));
	await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
	await undo;
	await expect(
		page.getByRole('listitem').filter({ hasText: 'All about oolong' }).getByLabel('Unread')
	).toBeVisible();

	await page.getByRole('button', { name: 'Tea Blog' }).click();
	await page
		.getByRole('dialog', { name: 'Filter by feed' })
		.getByRole('link', { name: /All feeds/ })
		.click();
	await expect(page.getByRole('link', { name: /^Sourdough in a day/ })).toBeVisible();
});

test('a feed’s page shows its sync log and entries', async ({ page }) => {
	await open(page, '/settings/feeds');
	await page.getByRole('link', { name: /Bread Channel/ }).click();
	// Read ones too, and just this feed's.
	await expect(page.getByRole('link', { name: /^Bagels/ })).toBeVisible();
	await expect(page.getByRole('link', { name: /^Sourdough in a day/ })).toBeVisible();
	await expect(page.getByRole('link', { name: /^All about oolong/ })).toHaveCount(0);

	await open(page, '/settings/feeds');
	await page.getByRole('link', { name: /Tea Blog/ }).click();
	await expect(page.getByRole('heading', { name: 'Sync log' })).toBeVisible();
	const log = page.locator('section').filter({ hasText: 'Sync log' }).getByRole('list');
	await expect(log.getByRole('listitem').first()).toContainText(/Failed\s*· HTTP 503/);
	await expect(log.getByRole('listitem').last()).toContainText('OK, +2');
});

test('adding a feed: pick the kind first, and Reddit shows its feed as it’s set up', async ({
	page
}) => {
	await open(page, '/settings/feeds');
	await page.getByRole('button', { name: '+ Add feed' }).click();
	await expect(page.getByRole('switch', { name: 'Include Shorts' })).toBeChecked();
	await page.getByRole('textbox').fill('veritasium');
	await expect(page.getByRole('button', { name: 'Search' })).toBeVisible();

	await page.getByText('Reddit', { exact: true }).click();
	await page.getByLabel('Subreddit').fill('rust');
	await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeVisible();
	await expect(page.getByText('https://www.reddit.com/r/rust/.rss')).toBeVisible();
	await page.getByText('top', { exact: true }).click();
	await page.getByText('this week').click();
	await page.getByRole('spinbutton').fill('10');
	await expect(
		page.getByText('https://www.reddit.com/r/rust/top/.rss?t=week&limit=10')
	).toBeVisible();

	await page.getByText('RSS', { exact: true }).click();
	await page.getByRole('textbox').fill('daringfireball.net');
	await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeVisible();
});

test.describe('on a computer', () => {
	test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

	test('buttons do what swipes do', async ({ page }) => {
		await open(page, '/?all=1');
		const row = page.getByRole('listitem').filter({ hasText: 'Sourdough in a day' });
		await row.hover();
		await row.getByRole('button', { name: 'Later' }).click();
		await expect(page.getByRole('status')).toContainText('In Later: Sourdough in a day');
		await page.getByRole('button', { name: 'Undo' }).click();
		await expect(row.getByText('In Later')).toBeHidden();
		await row.hover();
		const read = page.waitForResponse((r) => r.url().includes('/read'));
		await row.getByRole('button', { name: /^(Read|Unread)$/ }).click();
		await read;
	});
});
