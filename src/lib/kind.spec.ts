import { describe, expect, it } from 'vitest';
import { hackUrl, hostOf, kindOf, redditAppUrl, youtubeAppUrl, youtubeId } from './kind.ts';

describe('kindOf', () => {
	it('knows video sites, with or without www', () => {
		expect(kindOf('https://www.youtube.com/watch?v=abc')).toBe('video');
		expect(kindOf('https://youtu.be/abc')).toBe('video');
		expect(kindOf('https://m.youtube.com/watch?v=abc')).toBe('video');
		expect(kindOf('https://player.vimeo.com/video/1')).toBe('video');
	});
	it('takes [video] in the title to mean a video', () => {
		expect(kindOf('https://news.ycombinator.com/item?id=1', 'A talk [video] | Hacker News')).toBe(
			'video'
		);
		expect(kindOf('https://example.com/a', 'A talk [Video]')).toBe('video');
		expect(kindOf('https://example.com/a', 'Video games')).toBe('article');
	});
	it('treats everything else as an article', () => {
		expect(kindOf('https://news.ycombinator.com/item?id=1')).toBe('article');
		expect(kindOf('https://notyoutube.com/x')).toBe('article');
		expect(kindOf('not a url')).toBe('article');
	});
});

describe('hostOf', () => {
	it('drops www', () => {
		expect(hostOf('https://www.theverge.com/a')).toBe('theverge.com');
	});
});

describe('youtubeId', () => {
	it('finds the video in each kind of link', () => {
		expect(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42')).toBe('dQw4w9WgXcQ');
		expect(youtubeId('https://m.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
		expect(youtubeId('https://youtu.be/dQw4w9WgXcQ?si=x')).toBe('dQw4w9WgXcQ');
		expect(youtubeId('https://youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
		expect(youtubeId('https://www.youtube.com/live/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
	});
	it('is null for channels, other sites and nonsense', () => {
		expect(youtubeId('https://www.youtube.com/@bread')).toBeNull();
		expect(youtubeId('https://www.youtube.com/watch')).toBeNull();
		expect(youtubeId('https://vimeo.com/1234567')).toBeNull();
		expect(youtubeId('not a url')).toBeNull();
	});
});

describe('hackUrl', () => {
	it('turns a Hacker News thread into a Hack link', () => {
		expect(hackUrl('https://news.ycombinator.com/item?id=37620043')).toBe(
			'hack://item?id=37620043'
		);
	});
	it('is null for other Hacker News pages, other sites and nonsense', () => {
		expect(hackUrl('https://news.ycombinator.com/news')).toBeNull();
		expect(hackUrl('https://example.com/item?id=1')).toBeNull();
		expect(hackUrl('not a url')).toBeNull();
	});
});

describe('redditAppUrl', () => {
	it('turns Reddit post, comment and subreddit links into Reddit app links', () => {
		expect(redditAppUrl('https://www.reddit.com/r/rust/comments/abc123/some_title/')).toBe(
			'reddit://www.reddit.com/r/rust/comments/abc123/some_title/'
		);
		expect(
			redditAppUrl('https://old.reddit.com/r/rust/comments/abc123/title/def456/?context=3#def456')
		).toBe('reddit://www.reddit.com/r/rust/comments/abc123/title/def456/?context=3#def456');
		expect(redditAppUrl('https://reddit.com/r/rust/')).toBe('reddit://www.reddit.com/r/rust/');
		expect(redditAppUrl('https://m.reddit.com/r/rust/hot')).toBe(
			'reddit://www.reddit.com/r/rust/hot'
		);
		expect(redditAppUrl('https://np.reddit.com/r/rust/comments/abc123/title/')).toBe(
			'reddit://www.reddit.com/r/rust/comments/abc123/title/'
		);
		expect(redditAppUrl('http://www.reddit.com/r/rust/s/AbC123')).toBe(
			'reddit://www.reddit.com/r/rust/s/AbC123'
		);
		expect(redditAppUrl('https://www.reddit.com')).toBe('reddit://www.reddit.com/');
	});
	it('turns redd.it short links into post links', () => {
		expect(redditAppUrl('https://redd.it/abc123')).toBe('reddit://www.reddit.com/comments/abc123');
		expect(redditAppUrl('https://redd.it/abc123/')).toBe('reddit://www.reddit.com/comments/abc123');
		expect(redditAppUrl('https://redd.it/abc123?context=1#top')).toBe(
			'reddit://www.reddit.com/comments/abc123?context=1#top'
		);
	});
	it('is null for media hosts, bare redd.it, non-http schemes, other sites and nonsense', () => {
		expect(redditAppUrl('https://redd.it/')).toBeNull();
		expect(redditAppUrl('https://redd.it/a/b')).toBeNull();
		expect(redditAppUrl('https://i.redd.it/abc123.jpg')).toBeNull();
		expect(redditAppUrl('https://v.redd.it/abc123')).toBeNull();
		expect(redditAppUrl('https://oauth.reddit.com/r/rust')).toBeNull();
		expect(redditAppUrl('https://notreddit.com/r/rust')).toBeNull();
		expect(redditAppUrl('https://reddit.com.evil.com/r/rust')).toBeNull();
		expect(redditAppUrl('https://example.com/r/rust')).toBeNull();
		expect(redditAppUrl('reddit://www.reddit.com/r/rust')).toBeNull();
		expect(redditAppUrl('not a url')).toBeNull();
	});
});

describe('youtubeAppUrl', () => {
	it('builds a YouTube app link for a video id', () => {
		expect(youtubeAppUrl('dQw4w9WgXcQ')).toBe('youtube://www.youtube.com/watch?v=dQw4w9WgXcQ');
	});
	it('includes the timestamp once 10 seconds in', () => {
		expect(youtubeAppUrl('dQw4w9WgXcQ', 0)).toBe('youtube://www.youtube.com/watch?v=dQw4w9WgXcQ');
		expect(youtubeAppUrl('dQw4w9WgXcQ', 9.9)).toBe('youtube://www.youtube.com/watch?v=dQw4w9WgXcQ');
		expect(youtubeAppUrl('dQw4w9WgXcQ', 10)).toBe(
			'youtube://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10'
		);
		expect(youtubeAppUrl('dQw4w9WgXcQ', 65.7)).toBe(
			'youtube://www.youtube.com/watch?v=dQw4w9WgXcQ&t=65'
		);
		expect(youtubeAppUrl('dQw4w9WgXcQ', -5)).toBe('youtube://www.youtube.com/watch?v=dQw4w9WgXcQ');
		expect(youtubeAppUrl('dQw4w9WgXcQ', Number.NaN)).toBe(
			'youtube://www.youtube.com/watch?v=dQw4w9WgXcQ'
		);
	});
});
