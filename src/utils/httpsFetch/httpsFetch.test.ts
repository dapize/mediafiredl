import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import https from 'node:https';
import type { AddressInfo } from 'node:net';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { httpsFetch } from './httpsFetch.ts';

describe('httpsFetch Utility Function', () => {
	let server: Server;
	let baseUrl: string;
	let lastHeaders: IncomingHttpHeaders;

	beforeAll(async () => {
		server = createServer((request, response) => {
			lastHeaders = request.headers;
			if (request.url === '/slow') return;
			if (request.url === '/loop') return response.writeHead(302, { location: '/loop' }).end();
			if (request.url === '/old') return response.writeHead(302, { location: '/page' }).end();
			if (request.url === '/blocked') return response.writeHead(403, { 'cf-mitigated': 'challenge' }).end('Just a moment...');
			return response.writeHead(200, { 'set-cookie': ['a=1', 'b=2'] }).end('página');
		});
		await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
		baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	});

	afterAll(() => {
		server.closeAllConnections();
		server.close();
	});

	it('Should send the headers and return the content', async () => {
		const response = await httpsFetch(`${baseUrl}/page`, { headers: { 'User-Agent': 'browser', 'Sec-Fetch-Mode': 'navigate' } });

		expect(response.status).toBe(200);
		expect(await response.text()).toBe('página');
		expect(response.headers.getSetCookie()).toEqual(['a=1', 'b=2']);
		expect(lastHeaders).toMatchObject({ 'user-agent': 'browser', 'sec-fetch-mode': 'navigate' });
	});

	it('Should use the cipher suites of a browser When the link is HTTPS', async () => {
		const request = vi.spyOn(https, 'request').mockImplementationOnce(() => {
			throw new Error('not sent');
		});

		await expect(httpsFetch('https://www.mediafire.com/')).rejects.toThrow('not sent');
		expect(request.mock.calls[0][1]).toMatchObject({ ciphers: expect.stringMatching(/^TLS_AES_128_GCM_SHA256:/) });
		request.mockRestore();
	});

	it('Should follow the redirects by default', async () => {
		const response = await httpsFetch(`${baseUrl}/old`);

		expect(response.status).toBe(200);
		expect(await response.text()).toBe('página');
	});

	it('Should return the redirect When it is manual', async () => {
		const response = await httpsFetch(`${baseUrl}/old`, { method: 'HEAD', redirect: 'manual' });

		expect(response.status).toBe(302);
		expect(response.headers.get('location')).toBe('/page');
	});

	it('Should return the response without body When the method is HEAD', async () => {
		const response = await httpsFetch(`${baseUrl}/page`, { method: 'HEAD' });

		expect(response.status).toBe(200);
		expect(response.body).toBeNull();
	});

	it('Should return the response When the server answers with an error', async () => {
		const response = await httpsFetch(`${baseUrl}/blocked`);

		expect(response.status).toBe(403);
		expect(response.headers.get('cf-mitigated')).toBe('challenge');
	});

	it('Should fail When the redirects never end', async () => {
		await expect(httpsFetch(`${baseUrl}/loop`)).rejects.toThrow('Too many redirects');
	});

	it('Should fail When the signal is aborted', async () => {
		await expect(httpsFetch(`${baseUrl}/slow`, { signal: AbortSignal.timeout(20) })).rejects.toThrow();
	});
});
