import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { i18n } from '@i18n/i18n';

import { mediafireFetch } from '../../helpers/mediafireFetch';
import { FileLink } from './FileLink';

globalThis.fetch = vi.fn() as Mock;

vi.mock('../../helpers/mediafireFetch', () => ({
	mediafireFetch: vi.fn((...args: Parameters<typeof fetch>) => fetch(...args)),
}));

const links = [
	'https://www.mediafire.com/file/v91fqemfiau67jr/please_read_me_%25F0%259F%2591%2589%25F0%259F%2591%2588%25F0%259F%25A5%25BA.txt/file',
	'https://www.mediafire.com/file/yk4df25tarcjvd7/pack.png/file',
	'http://www.mediafire.com/?fp2vb9mlfu6xmd3',
];
const directLink = 'https://download1.mediafire.com/token/yk4df25tarcjvd7/pack.png';
const hash = 'cbad2af572c1bc565fc397f2d3c8fe9b27475ebcc8bf66f8ae4e13d22dcab3cd';
const detailsError = `${i18n.__('errors.extractDetails')}: ${links[1]}`;

const createPage = ({ button = `href="${directLink}"`, name = 'title="pack.png"' } = {}) =>
	new Response(`
      <a aria-label="Download file" ${button}></a>
      <div class="dl-btn-label" ${name}></div>
      <div>Download (15.2MB)</div>
    `);
const redirectTo = (location: string, status = 302) => new Response(null, { status, headers: { location } });
const createApiAnswer = () =>
	Response.json({ response: { result: 'Success', file_info: { filename: 'pack.png', hash: hash.toUpperCase(), size: '29787' } } });
const answer = (...responses: Response[]) => {
	for (const response of responses) (fetch as Mock).mockResolvedValueOnce(response);
};
const getRequestedLinks = () => (fetch as Mock).mock.calls.map(([url]) => url);

describe('FileLink Class Tests', () => {
	beforeEach(() => {
		(fetch as Mock).mockReset();
		vi.mocked(mediafireFetch).mockClear();
	});

	describe('Page of the file', () => {
		it('Should get its details in a single request When it is needed several times', async () => {
			answer(createPage());
			const fileLink = new FileLink(links[1]);
			const details = { url: directLink, fileName: 'pack.png', size: 15938355.2 };

			expect(await Promise.all([fileLink.getDetails(), fileLink.getDetails()])).toEqual([details, details]);
			expect(await fileLink.getDetails()).toEqual(details);
			expect(getRequestedLinks()).toEqual([links[1]]);
		});

		it('Should get the direct link When the button has it scrambled', async () => {
			answer(createPage({ button: `href="javascript:void(0)" data-scrambled-url="${btoa(directLink)}"` }));
			expect(await new FileLink(links[1]).getDetails()).toMatchObject({ url: directLink });
		});

		it('Should decode the file name When it has HTML entities', async () => {
			answer(createPage({ name: 'title="Jman &amp; Killa P - Don&#039;t.wav"' }));
			expect(await new FileLink(links[1]).getDetails()).toMatchObject({ fileName: "Jman & Killa P - Don't.wav" });
		});

		it.each([
			['the button', new Response('<div></div>')],
			['the scrambled link', createPage({ button: 'href="javascript:void(0)"' })],
			['the file name', createPage({ name: '' })],
		])('Should fail When MediaFire removes %s', async (_case, page) => {
			answer(page);
			await expect(new FileLink(links[1]).getDetails()).rejects.toThrow(detailsError);
		});

		it('Should open it again When its direct link is "#"', async () => {
			answer(createPage({ button: 'href="#"' }), createPage());
			expect(await new FileLink(links[1]).getDetails()).toMatchObject({ url: directLink });
		});

		it('Should fail When its direct link is always "#"', async () => {
			(fetch as Mock).mockImplementation(async () => createPage({ button: 'href="#"' }));
			await expect(new FileLink(links[1]).getDetails()).rejects.toThrow(detailsError);
			expect(fetch).toHaveBeenCalledTimes(3);
		});

		it.each([
			['is not found', new Response(null, { status: 404 })],
			['redirects to the error page', redirectTo('https://www.mediafire.com/error.php?errno=320&origin=download')],
			['redirects to nowhere', new Response(null, { status: 301 })],
		])('Should have no details When it %s', async (_case, response) => {
			answer(response);
			expect(await new FileLink(links[1]).getDetails()).toBeNull();
			expect(fetch).toHaveBeenCalledOnce();
		});
	});

	describe('Redirects', () => {
		it.each([
			['has the old format', links[2], [redirectTo(links[1], 301)], [links[1]]],
			[
				'has two redirects',
				links[2],
				[redirectTo('/view/yk4df25tarcjvd7'), redirectTo(links[1])],
				['http://www.mediafire.com/view/yk4df25tarcjvd7', links[1]],
			],
			['needs a check', links[1], [redirectTo(`${links[1]}?action=check`)], [`${links[1]}?action=check`]],
			['needs a check with another status', links[1], [redirectTo(`${links[1]}?action=check`, 307)], [`${links[1]}?action=check`]],
		])('Should get the details from the last page When the link %s', async (_case, link, redirects, targets) => {
			answer(...redirects.map((redirect) => redirect.clone()), createPage());
			expect(await new FileLink(link).getDetails()).toMatchObject({ url: directLink });
			expect(getRequestedLinks()).toEqual([link, ...targets]);
		});

		it('Should fail with the original link When the redirects never end', async () => {
			(fetch as Mock).mockImplementation(async () => redirectTo(`${links[1]}?action=check`));
			await expect(new FileLink(links[1]).getDetails()).rejects.toThrow(new Error(detailsError));
			expect(fetch).toHaveBeenCalledTimes(11);
		});
	});

	describe('Cloudflare', () => {
		it('Should identify as a browser in all the requests of the page', async () => {
			answer(redirectTo(links[1]), createPage());
			await new FileLink(links[2]).getDetails();

			for (const [, options] of (fetch as Mock).mock.calls) {
				expect(options.headers['User-Agent']).toMatch(/Firefox|Edg/);
				expect(options.headers).toHaveProperty('Sec-Fetch-Mode');
				expect(options.redirect).toBe('manual');
			}
		});

		it('Should report the block When it asks for a verification', async () => {
			const blocked = new Response('Just a moment...', { status: 403, headers: { 'cf-mitigated': 'challenge' } });
			answer(redirectTo(`${links[1]}?action=check`), blocked);
			await expect(new FileLink(links[1]).getDetails()).rejects.toThrow(new Error(`${i18n.__('errors.cloudflareBlocked')}: ${links[1]}`));
		});

		it.each([
			['the page', (fileLink: FileLink) => fileLink.getDetails()],
			['the info', (fileLink: FileLink) => fileLink.getFileInfo()],
		])('Should avoid its block When it requests %s', async (_case, request) => {
			answer(new Response('<div></div>'));
			await request(new FileLink(links[1])).catch(() => null);
			expect(mediafireFetch).toHaveBeenCalledTimes(1);
		});
	});

	describe('Premium file', () => {
		const getPremiumDetails = (headers: Record<string, string>, status = 200, statusText = '') => {
			answer(redirectTo(directLink), new Response(null, { status, statusText, headers }));
			return new FileLink(links[0]).getDetails();
		};

		it.each([
			['the header includes it', 'attachment; filename="please_read_me.txt"', 'please_read_me.txt'],
			['only the link includes it', 'attachment;', 'pack.png'],
			['it has a percentage', 'attachment; filename="100% real.zip"', '100% real.zip'],
			['it is not safe', 'attachment; filename="../../outside.zip"', '....outside.zip'],
		])('Should get the file name When %s', async (_case, disposition, fileName) => {
			const details = await getPremiumDetails({ 'Content-Disposition': disposition, 'Content-Length': '123456' });
			expect(details).toEqual({ url: directLink, fileName, size: 123456 });
			expect(fetch).toHaveBeenLastCalledWith(directLink, { method: 'HEAD' });
		});

		it('Should fail When the direct link does not work', async () => {
			const statusText = 'something here';
			await expect(getPremiumDetails({}, 500, statusText)).rejects.toThrow(i18n.__('errors.fetchPureLink', { statusText }));
		});
	});

	describe('Info of the API', () => {
		it('Should get the name, the exact size and the hash in a single request When it is needed several times', async () => {
			answer(createApiAnswer());
			const fileLink = new FileLink(links[1]);
			const info = { fileName: 'pack.png', size: 29787, hash: { algorithm: 'sha256', value: hash } };

			expect(await Promise.all([fileLink.getFileInfo(), fileLink.getFileInfo()])).toEqual([info, info]);
			expect(getRequestedLinks()).toEqual([
				'https://www.mediafire.com/api/1.5/file/get_info.php?quick_key=yk4df25tarcjvd7&response_format=json',
			]);
		});

		it.each([
			['fails', () => Promise.reject(new Error('timeout'))],
			['does not return JSON', () => Promise.resolve(new Response('<html></html>'))],
			['does not know the file', () => Promise.resolve(Response.json({ response: { result: 'Error' } }, { status: 404 }))],
			['returns empty data', () => Promise.resolve(Response.json({ response: { result: 'Success', file_info: { hash: '', size: '' } } }))],
		])('Should have no information nor ask again When the API %s', async (_case, request) => {
			(fetch as Mock).mockImplementationOnce(request);
			const fileLink = new FileLink(links[1]);

			expect(await fileLink.getFileInfo()).toBeNull();
			expect(await fileLink.getFileInfo()).toBeNull();
			expect(fetch).toHaveBeenCalledOnce();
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

		it('Should only be requested after the page When the link has no key', async () => {
			const fileLink = new FileLink('https://www.mediafire.com/listen/yk4df25tarcjvd7/song.mp3');
			expect(await fileLink.getFileInfo()).toBeNull();
			expect(fetch).not.toHaveBeenCalled();

			answer(redirectTo('/file/yk4df25tarcjvd7'), createPage(), createApiAnswer());
			await fileLink.getDetails();
			expect(await fileLink.getFileInfo()).toMatchObject({ hash: { value: hash } });
		});
	});

	it.each([
		['sends it', { 'Content-Length': '29787' }, 29787],
		['does not send it', undefined, 29788],
	])('Should get the exact size of the direct link When the server %s', async (_case, headers, expected) => {
		answer(new Response(null, { headers }));
		const details = { url: directLink, fileName: 'pack.png', size: 29788 };

		expect(await new FileLink(links[1]).getExactSize(details)).toBe(expected);
		expect(fetch).toHaveBeenCalledWith(details.url, { method: 'HEAD' });
	});
});
