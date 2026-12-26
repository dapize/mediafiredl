import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { i18n } from '@i18n/i18n';

import { Connection } from '../Connection';
import type { IFileMetadata } from '../FileLink';
import { DirectLink } from './DirectLink';
import { LostConnectionError } from './LostConnectionError';
import { OutdatedFileError } from './OutdatedFileError';
import { RetryableError } from './RetryableError';
import { TooManyRequestsError } from './TooManyRequestsError';

describe('DirectLink', () => {
	const range = 'bytes=0-99';
	const metadata: IFileMetadata = {
		url: 'https://download1.mediafire.com/old',
		fileName: 'pack.bin',
		size: 1000,
		hash: { algorithm: 'sha256', value: 'one' },
	};
	const renewed = { ...metadata, url: 'https://download1.mediafire.com/new' };
	const realFetch = globalThis.fetch;
	let request: Mock;
	let getMetadata: Mock<() => Promise<IFileMetadata | null>>;
	let directLink: DirectLink;

	const createResponse = (status: number, size?: number) => {
		return new Response('data', { status, headers: size === undefined ? {} : { 'Content-Range': `bytes 0-99/${size}` } });
	};
	const send = (sentRange: string | null = range) => directLink.request(sentRange, new Connection(1000));

	beforeEach(() => {
		request = vi.fn(async () => createResponse(206, 1000));
		globalThis.fetch = request as unknown as typeof fetch;
		getMetadata = vi.fn(async () => renewed);
		directLink = new DirectLink({ metadata, headers: { 'User-Agent': 'test' }, getMetadata });
	});

	afterEach(() => {
		globalThis.fetch = realFetch;
	});

	it('Should request the range with the headers', async () => {
		expect((await send()).status).toBe(206);
		expect(request).toHaveBeenCalledWith(metadata.url, expect.objectContaining({ headers: { 'User-Agent': 'test', Range: range } }));
	});

	it('Should request the whole file When there is no range', async () => {
		request.mockResolvedValue(createResponse(200));
		expect((await send(null)).status).toBe(200);
		expect(request).toHaveBeenCalledWith(metadata.url, expect.objectContaining({ headers: { 'User-Agent': 'test' } }));
	});

	it('Should renew the link once and make the others wait When several connections find it expired', async () => {
		request.mockImplementation(async (url: string) =>
			createResponse(url === metadata.url ? 200 : 206, url === metadata.url ? undefined : 1000),
		);
		const renewal = Promise.withResolvers<IFileMetadata>();
		getMetadata.mockReturnValue(renewal.promise);
		const first = [send(), send(), send()];
		await vi.waitUntil(() => getMetadata.mock.calls.length);
		// Starts during the renewal, so it does not try the expired link
		const last = send();
		renewal.resolve(renewed);
		for (const { status } of await Promise.all([...first, last])) expect(status).toBe(206);
		expect(getMetadata).toHaveBeenCalledTimes(1);
		expect(request.mock.calls.filter(([url]) => url === metadata.url)).toHaveLength(3);
		expect(directLink.metadata.url).toBe(renewed.url);
	});

	it('Should not renew the link When there are too many connections', async () => {
		request.mockResolvedValue(createResponse(429));
		await expect(send()).rejects.toBeInstanceOf(TooManyRequestsError);
		expect(request).toHaveBeenCalledTimes(1);
		expect(getMetadata).not.toHaveBeenCalled();
	});

	it.each([
		['the response has another one', 206, 2000],
		['the range is after its end', 416, 50],
		['the file is empty now', 416, 0],
	])('Should give the new size without renewing the link When %s', async (_case, status, size) => {
		request.mockResolvedValue(createResponse(status, size));
		const error = await send().catch((reason: unknown) => reason);
		expect(error).toBeInstanceOf(OutdatedFileError);
		expect((error as OutdatedFileError).changes).toEqual({ size });
		expect(getMetadata).not.toHaveBeenCalled();
	});

	it('Should give the new file When its hash changed', async () => {
		request.mockResolvedValue(createResponse(404));
		const current: IFileMetadata = { ...renewed, hash: { algorithm: 'sha256', value: 'two' } };
		getMetadata.mockResolvedValue(current);
		const error = await send().catch((reason: unknown) => reason);
		expect((error as OutdatedFileError).changes).toEqual(current);
	});

	it.each([
		[503, true],
		[404, false],
	])('Should allow the retry only if it is temporary When the new link answers with %i', async (status, isRetryable) => {
		request.mockResolvedValue(createResponse(status));
		const error = await send().catch((reason: unknown) => reason);
		expect(error).toBeInstanceOf(Error);
		expect((error as Error).message).toContain(String(status));
		expect(error instanceof RetryableError).toBe(isRetryable);
		expect(getMetadata).toHaveBeenCalledTimes(1);
	});

	it('Should allow the retry When the connection or the renewal fails', async () => {
		request.mockRejectedValueOnce(new Error('ECONNRESET'));
		await expect(send()).rejects.toBeInstanceOf(LostConnectionError);
		request.mockResolvedValue(createResponse(404));
		getMetadata.mockRejectedValue(new Error('timeout'));
		await expect(send()).rejects.toBeInstanceOf(RetryableError);
	});

	it('Should fail When the file is no longer available', async () => {
		request.mockResolvedValue(createResponse(404));
		getMetadata.mockResolvedValue(null);
		await expect(send()).rejects.toThrow(i18n.__('errors.linkUnavailable'));
		await expect(directLink.refresh()).rejects.toThrow(i18n.__('errors.linkUnavailable'));
	});

	it('Should keep the previous hash When it is refreshed and the new one is unknown', async () => {
		getMetadata.mockResolvedValue({ ...renewed, size: 5, hash: null });
		await directLink.refresh();
		expect(directLink.metadata).toEqual({ ...renewed, size: 5, hash: metadata.hash });
	});
});
