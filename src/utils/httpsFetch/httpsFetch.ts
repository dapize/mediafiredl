import http, { type IncomingMessage } from 'node:http';
import https, { type RequestOptions } from 'node:https';
import { buffer } from 'node:stream/consumers';

import type { IHttpsFetchOptions } from './httpsFetch.types.ts';

const maxRedirects = 10;
const defaultTimeout = 60_000;

// The cipher suites of a browser: Cloudflare blocks the requests with the default ones of Node.js
const browserCiphers = [
	'TLS_AES_128_GCM_SHA256',
	'TLS_AES_256_GCM_SHA384',
	'TLS_CHACHA20_POLY1305_SHA256',
	'ECDHE-ECDSA-AES128-GCM-SHA256',
	'ECDHE-RSA-AES128-GCM-SHA256',
	'ECDHE-ECDSA-AES256-GCM-SHA384',
	'ECDHE-RSA-AES256-GCM-SHA384',
	'ECDHE-ECDSA-CHACHA20-POLY1305',
	'ECDHE-RSA-CHACHA20-POLY1305',
	'ECDHE-RSA-AES128-SHA',
	'ECDHE-RSA-AES256-SHA',
	'AES128-GCM-SHA256',
	'AES256-GCM-SHA384',
	'AES128-SHA',
	'AES256-SHA',
].join(':');

const sendRequest = (url: URL, options: RequestOptions): Promise<IncomingMessage> => {
	const { request } = url.protocol === 'http:' ? http : https;
	return new Promise((resolve, reject) => {
		request(url, options, resolve).on('error', reject).end();
	});
};

const toResponse = async (message: IncomingMessage, method: string): Promise<Response> => {
	const headers = new Headers();
	for (const [name, values = []] of Object.entries(message.headersDistinct)) {
		for (const value of values) headers.append(name, value);
	}
	const content = await buffer(message);
	const hasBody = method !== 'HEAD' && content.length > 0;
	return new Response(hasBody ? new Uint8Array(content) : null, {
		status: message.statusCode,
		statusText: message.statusMessage,
		headers,
	});
};

// The part of "fetch" that the requests to MediaFire need, made with the HTTPS module of Node.js
export const httpsFetch = async (link: string, options: IHttpsFetchOptions = {}): Promise<Response> => {
	const { method = 'GET', headers, redirect = 'follow', signal = AbortSignal.timeout(defaultTimeout) } = options;
	let url = new URL(link);

	for (let redirects = 0; redirects <= maxRedirects; redirects++) {
		const message = await sendRequest(url, { method, headers, signal, ciphers: browserCiphers });
		const response = await toResponse(message, method);
		const location = response.headers.get('location');
		const isRedirect = response.status >= 300 && response.status < 400 && location;
		if (!isRedirect || redirect === 'manual') return response;
		url = new URL(location, url);
	}

	throw new Error(`Too many redirects: ${link}`);
};
