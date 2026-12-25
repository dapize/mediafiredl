import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { i18n } from '@i18n/i18n.ts';

import { mediafireFetch } from '../../helpers/mediafireFetch';
import { FileLink } from './FileLink.ts';

globalThis.fetch = vi.fn() as Mock;

vi.mock('../../helpers/mediafireFetch', () => ({
	mediafireFetch: vi.fn((...args: Parameters<typeof fetch>) => fetch(...args)),
}));

const links = [
	'https://www.mediafire.com/file/v91fqemfiau67jr/please_read_me_%25F0%259F%2591%2589%25F0%259F%2591%2588%25F0%259F%25A5%25BA.txt/file',
	'https://www.mediafire.com/file/yk4df25tarcjvd7/pack.png/file',
	'http://www.mediafire.com/?fp2vb9mlfu6xmd3',
];

describe('FileLink Class Tests', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('Should verify file availability When the file is non-premium', async () => {
		(fetch as Mock).mockResolvedValueOnce({
			status: 200,
			headers: new Map(),
		});

		const fileLink = new FileLink(links[0]);
		const isAvailable = await fileLink.isAvailable();

		expect(isAvailable).toBe(true);
		expect(fetch).toHaveBeenCalledWith(links[0], {
			method: 'HEAD',
			redirect: 'manual',
		});
	});

	it('Should fail file availability When the location headers is missing', async () => {
		(fetch as Mock).mockResolvedValueOnce({
			status: 301,
			headers: new Map(),
		});

		const fileLink = new FileLink(links[0]);
		const isAvailable = await fileLink.isAvailable();

		expect(isAvailable).toBe(false);
	});

	it('Should fail file availability When the location headers is error.php', async () => {
		const fakeHeaders = new Map();
		fakeHeaders.set('location', 'https://www.mediafire.com/error.php?errno=320&origin=download');
		(fetch as Mock).mockResolvedValueOnce({
			status: 302,
			headers: fakeHeaders,
		});

		const fileLink = new FileLink(links[0]);
		const isAvailable = await fileLink.isAvailable();

		expect(isAvailable).toBe(false);
	});

	it('Should verify file is unavailable When the file does not exist', async () => {
		(fetch as Mock).mockResolvedValueOnce({
			status: 404,
		});

		const fileLink = new FileLink(links[1]);
		const isAvailable = await fileLink.isAvailable();

		expect(isAvailable).toBe(false);
	});

	it('Should verify file availability When there is a premium redirect', async () => {
		(fetch as Mock).mockResolvedValueOnce({
			status: 302,
			headers: {
				get: vi.fn().mockReturnValue('https://premium-link.com/download'),
			},
		});

		const fileLink = new FileLink(links[2]);
		const isAvailable = await fileLink.isAvailable();

		expect(isAvailable).toBe(true);
		expect(fetch).toHaveBeenCalledWith(links[2], {
			method: 'HEAD',
			redirect: 'manual',
		});
	});

	it('Should extract details When the file is non-premium', async () => {
		const mockHtml = `
      <a aria-label="Download file" href="https://cdn.mediafire.com/download/pack.png"></a>
      <div class="dl-btn-label" title="pack.png"></div>
      <div>Download (15.2MB)</div>
    `;
		(fetch as Mock).mockResolvedValueOnce({
			text: vi.fn().mockResolvedValueOnce(mockHtml),
		});

		const fileLink = new FileLink(links[1]);
		const details = await fileLink.getDetails();

		expect(details).toEqual({
			fileName: 'pack.png',
			url: 'https://cdn.mediafire.com/download/pack.png',
			size: 15938355.2,
		});
	});

	it('Should identify as a browser from the first request When the file is non-premium', async () => {
		(fetch as Mock).mockResolvedValueOnce(new Response('<div></div>'));

		await expect(new FileLink(links[1]).getDetails()).rejects.toThrow();

		const { headers } = (fetch as Mock).mock.calls[0][1];
		expect(headers['User-Agent']).toMatch(/Firefox|Edg/);
		expect(headers).toHaveProperty('Sec-Fetch-Mode');
	});

	it.each([
		['the availability', (fileLink: FileLink) => fileLink.isAvailable()],
		['the details', (fileLink: FileLink) => fileLink.getDetails()],
	])('Should report the block When Cloudflare asks for a verification in %s', async (_case, request) => {
		(fetch as Mock).mockResolvedValueOnce(new Response('Just a moment...', { status: 403, headers: { 'cf-mitigated': 'challenge' } }));

		await expect(request(new FileLink(links[1]))).rejects.toThrow(`${i18n.__('errors.cloudflareBlocked')}: ${links[1]}`);
	});

	it.each([
		['the availability', (fileLink: FileLink) => fileLink.isAvailable()],
		['the details', (fileLink: FileLink) => fileLink.getDetails()],
		['the hash', (fileLink: FileLink) => fileLink.getFileInfo()],
	])('Should avoid the block of Cloudflare When it requests %s', async (_case, request) => {
		(fetch as Mock).mockResolvedValueOnce(new Response('<div></div>'));

		await request(new FileLink(links[1])).catch(() => null);

		expect(mediafireFetch).toHaveBeenCalledTimes(1);
	});

	it('Should fail extract directLink When the file is non-premium and HTML link change', async () => {
		const mockHtml = '<div></div>';
		(fetch as Mock).mockResolvedValueOnce({
			text: vi.fn().mockResolvedValueOnce(mockHtml),
		});

		const fileLink = new FileLink(links[1]);
		await expect(fileLink.getDetails()).rejects.toThrow(`${i18n.__('errors.extractDetails')}: ${links[1]}`);
	});

	it('Should extract directLink When the file is non-premium and HTML link is a javascript code', async () => {
		const testLink = 'https://static.mediafire.com/images/backgrounds/header/mf_logo_mono_reversed.svg';
		const mockHtml = `
      <a aria-label="Download file" href="javascript:void(0)" data-scrambled-url="${btoa(testLink)}"></a>
      <div class="dl-btn-label" title="mf_logo_mono_reversed.svg"></div>
      <div>Download (15.2MB)</div>
    `;
		(fetch as Mock).mockResolvedValueOnce({
			text: vi.fn().mockResolvedValueOnce(mockHtml),
		});

		const fileLink = new FileLink(links[1]);
		const details = await fileLink.getDetails();

		expect(details).toEqual({
			fileName: 'mf_logo_mono_reversed.svg',
			url: testLink,
			size: 15938355.2,
		});
	});

	it('Should fail extract file Name When the file is non-premium and HTML was changed and the link is a javascript code', async () => {
		const testLink = 'https://static.mediafire.com/images/backgrounds/header/mf_logo_mono_reversed.svg';
		const mockHtml = `
      <a aria-label="Download file" href="javascript:void(0)" data-scrambled-url="${btoa(testLink)}"></a>
      <div></div>
      <div>Download (15.2MB)</div>
    `;
		(fetch as Mock).mockResolvedValueOnce({
			text: vi.fn().mockResolvedValueOnce(mockHtml),
		});

		const fileLink = new FileLink(links[1]);
		await expect(fileLink.getDetails()).rejects.toThrow(`${i18n.__('errors.extractDetails')}: ${links[1]}`);
	});

	it('Should fail extract data-scrambled-url When the file is non-premium and HTML was changed and the link is a javascript code', async () => {
		const mockHtml = `
      <a aria-label="Download file" href="javascript:void(0)"></a>
      <div></div>
      <div>Download (15.2MB)</div>
    `;
		(fetch as Mock).mockResolvedValueOnce({
			text: vi.fn().mockResolvedValueOnce(mockHtml),
		});

		const fileLink = new FileLink(links[1]);
		await expect(fileLink.getDetails()).rejects.toThrow(`${i18n.__('errors.extractDetails')}: ${links[1]}`);
	});

	it('Should extract details When the file is non-premium and is setted scraping headers', async () => {
		(fetch as Mock)
			.mockResolvedValueOnce({
				text: vi.fn().mockResolvedValueOnce(`
      <a aria-label="Download file" href="#"></a>
      <div class="dl-btn-label" title="pack.png"></div>
      <div>Download (15.2MB)</div>
    `),
			})
			.mockResolvedValueOnce({
				text: vi.fn().mockResolvedValueOnce(`
      <a aria-label="Download file" href="https://cdn.mediafire.com/download/pack.png"></a>
      <div class="dl-btn-label" title="pack.png"></div>
      <div>Download (15.2MB)</div>
    `),
			});

		const fileLink = new FileLink(links[1]);
		const details = await fileLink.getDetails();

		expect(details).toEqual({
			fileName: 'pack.png',
			url: 'https://cdn.mediafire.com/download/pack.png',
			size: 15938355.2,
		});
	});

	it('Should fail extract details When the file is non-premium and the link is # for ever', async () => {
		(fetch as Mock).mockResolvedValue({
			text: vi.fn().mockResolvedValue(`
      <a aria-label="Download file" href="#"></a>
      <div class="dl-btn-label" title="pack.png"></div>
      <div>Download (15.2MB)</div>
    `),
		});

		const fileLink = new FileLink(links[1]);
		await expect(fileLink.getDetails()).rejects.toThrow(`${i18n.__('errors.extractDetails')}: ${links[1]}`);
	});

	it('Should extract details When the file is premium', async () => {
		(fetch as Mock).mockResolvedValueOnce({
			status: 200,
			ok: true,
			headers: {
				get: vi.fn().mockImplementation((header) => {
					if (header === 'Content-Disposition') {
						return 'attachment; filename="please_read_me.txt"';
					}
					if (header === 'Content-Length') return '123456';
					return null;
				}),
			},
		});

		const fileLink = new FileLink(links[0]);
		fileLink['directLink'] = 'https://cdn.mediafire.com/download/please_read_me.txt';
		fileLink['isPremium'] = true;

		const details = await fileLink.getDetails();

		expect(details).toEqual({
			fileName: 'please_read_me.txt',
			url: 'https://cdn.mediafire.com/download/please_read_me.txt',
			size: 123456,
		});
	});

	it('Should fail extract details When the file is premium but the fetch response is not ok', async () => {
		const statusText = 'something here';
		(fetch as Mock).mockResolvedValueOnce({
			status: 301,
			headers: new Map(),
			ok: false,
			statusText,
		});

		const fileLink = new FileLink(links[0]);
		fileLink['isPremium'] = true;
		await expect(fileLink.getDetails()).rejects.toThrow(i18n.__('errors.fetchPureLink', { statusText }));
	});

	it('Should get the name from the link When the file is premium and the header does not include it', async () => {
		(fetch as Mock).mockResolvedValueOnce({
			status: 301,
			headers: {
				get: vi.fn().mockImplementation((header) => {
					if (header === 'Content-Disposition') {
						return 'attachment;';
					}
					if (header === 'Content-Length') return '123456';
					return null;
				}),
			},
			ok: true,
		});

		const fileLink = new FileLink(links[0]);
		fileLink['directLink'] = 'https://cdn.mediafire.com/download/please_read_me.txt';
		fileLink['isPremium'] = true;

		const details = await fileLink.getDetails();

		expect(details).toEqual({
			fileName: 'please_read_me.txt',
			url: 'https://cdn.mediafire.com/download/please_read_me.txt',
			size: 123456,
		});
	});

	it('Should decode the file name When the page has it with HTML entities', async () => {
		(fetch as Mock).mockResolvedValueOnce(
			new Response(`
      <a aria-label="Download file" href="https://download1.mediafire.com/song.wav"></a>
      <div class="dl-btn-label" title="Jman &amp; Killa P - Don&#039;t.wav"></div>
      <div>Download (15.2MB)</div>
    `),
		);

		expect((await new FileLink(links[1]).getDetails()).fileName).toBe("Jman & Killa P - Don't.wav");
	});

	it('Should follow the redirect When it goes to the file page', async () => {
		(fetch as Mock)
			.mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: links[1] } }))
			.mockResolvedValueOnce(new Response(null, { status: 200 }));

		const fileLink = new FileLink(links[2]);

		expect(await fileLink.isAvailable()).toBe(true);
		expect(fetch).toHaveBeenLastCalledWith(links[1], { method: 'HEAD', redirect: 'manual' });
		expect(fileLink['isPremium']).toBe(false);
	});

	it('Should get the name, the exact size and the hash When the API has them', async () => {
		const hash = 'cbad2af572c1bc565fc397f2d3c8fe9b27475ebcc8bf66f8ae4e13d22dcab3cd';
		(fetch as Mock).mockResolvedValueOnce(
			Response.json({ response: { result: 'Success', file_info: { filename: 'pack.png', hash: hash.toUpperCase(), size: '29787' } } }),
		);

		expect(await new FileLink(links[1]).getFileInfo()).toEqual({
			fileName: 'pack.png',
			size: 29787,
			hash: { algorithm: 'sha256', value: hash },
		});
		expect((fetch as Mock).mock.calls[0][0]).toBe(
			'https://www.mediafire.com/api/1.5/file/get_info.php?quick_key=yk4df25tarcjvd7&response_format=json',
		);
	});

	it.each([
		['fails', () => Promise.reject(new Error('timeout'))],
		['does not return JSON', () => Promise.resolve(new Response('<html></html>'))],
		['does not know the file', () => Promise.resolve(Response.json({ response: { result: 'Error' } }, { status: 404 }))],
		['returns empty data', () => Promise.resolve(Response.json({ response: { result: 'Success', file_info: { hash: '', size: '' } } }))],
	])('Should have no information When the API %s', async (_case, answer) => {
		(fetch as Mock).mockImplementationOnce(answer);

		expect(await new FileLink(links[1]).getFileInfo()).toBeNull();
	});

	it.each([
		['sends it', { 'Content-Length': '29787' }, 29787],
		['does not send it', undefined, 29788],
	])('Should get the exact size of the direct link When the server %s', async (_case, headers, expected) => {
		(fetch as Mock).mockResolvedValueOnce(new Response(null, { headers }));
		const details = { url: 'https://cdn.mediafire.com/download/pack.png', fileName: 'pack.png', size: 29788 };

		expect(await new FileLink(links[1]).getExactSize(details)).toBe(expected);
		expect(fetch).toHaveBeenCalledWith(details.url, { method: 'HEAD' });
	});

	it('Should not wait for the API When it takes too long', async () => {
		(fetch as Mock).mockImplementationOnce(
			(_url: string, options?: RequestInit) =>
				new Promise((_resolve, reject) => options?.signal?.addEventListener('abort', () => reject(new Error('timeout')))),
		);

		const fileLink = new FileLink(links[1]);
		fileLink['apiTimeout'] = 20;

		expect(await fileLink.getFileInfo()).toBeNull();
	});

	it('Should not ask the API When the link has no key', async () => {
		expect(await new FileLink('https://www.mediafire.com/').getFileInfo()).toBeNull();
		expect(fetch).not.toHaveBeenCalled();
	});

	it.each([
		['100% real.zip', '100% real.zip'],
		['../../outside.zip', '....outside.zip'],
	])('Should get a safe file name When the server sends "%s"', async (serverName, expected) => {
		(fetch as Mock).mockResolvedValueOnce(
			new Response(null, { headers: { 'Content-Disposition': `attachment; filename="${serverName}"` } }),
		);

		const fileLink = new FileLink(links[0]);
		fileLink['directLink'] = 'https://download1.mediafire.com/file.zip';
		fileLink['isPremium'] = true;

		expect((await fileLink.getDetails()).fileName).toBe(expected);
	});
});
