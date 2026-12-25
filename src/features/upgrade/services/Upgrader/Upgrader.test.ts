import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { stripVTControlCharacters } from 'node:util';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { i18n } from '@i18n/i18n';

import { getProgramName } from '@shared/helpers/getProgramName';

import { UpgradeError } from './UpgradeError';
import { Upgrader } from './Upgrader';

vi.mock('@shared/helpers/getProgramName');

describe('Upgrader', () => {
	const assetName = 'mediafiredl_linux';
	const content = 'new binary';
	const asset = {
		url: `https://github.com/dapize/mediafiredl/releases/download/v0.7.0/${assetName}`,
		size: content.length,
		digest: `sha256:${createHash('sha256').update(content).digest('hex')}`,
	};
	const githubRelease = {
		tag_name: 'v0.7.0',
		html_url: 'https://github.com/dapize/mediafiredl/releases/tag/v0.7.0',
		assets: [
			{ name: 'mediafiredl_linux-legacy', size: 1, digest: 'sha256:other', browser_download_url: 'https://github.com/other' },
			{ name: assetName, size: asset.size, digest: asset.digest, browser_download_url: asset.url },
		],
	};

	let folder: string;
	let binaryPath: string;
	let upgrader: Upgrader;

	const getError = async (action: () => unknown) => {
		try {
			await action();
		} catch (error) {
			if (!(error instanceof UpgradeError)) throw error;
			return { message: stripVTControlCharacters(error.message), hint: stripVTControlCharacters(error.hint) };
		}
		return null;
	};

	beforeEach(() => {
		vi.mocked(getProgramName).mockReturnValue('./mediafiredl');
		folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mediafiredl-'));
		binaryPath = path.join(folder, 'mediafiredl');
		fs.writeFileSync(binaryPath, 'current binary');
		upgrader = new Upgrader({ binaryPath, assetName });
	});

	afterEach(() => {
		vi.restoreAllMocks();
		fs.rmSync(folder, { recursive: true });
	});

	describe('Latest release', () => {
		it('Should return the version and the asset of the running binary', async () => {
			const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(githubRelease));

			expect(await upgrader.getLatestRelease()).toEqual({ version: '0.7.0', notesUrl: githubRelease.html_url, asset });
			expect(fetchSpy.mock.calls[0][0]).toBe('https://api.github.com/repos/dapize/mediafiredl/releases/latest');
		});

		it('Should fail without asking GitHub When it is not a compiled binary', async () => {
			const fetchSpy = vi.spyOn(globalThis, 'fetch');
			const sourceCode = new Upgrader({ binaryPath, assetName: null });

			await expect(sourceCode.getLatestRelease()).rejects.toThrow(i18n.__('errors.notOfficialBinary'));
			expect(fetchSpy).not.toHaveBeenCalled();
		});

		it('Should fail When the release does not have the binary', async () => {
			vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ ...githubRelease, assets: [] }));

			await expect(upgrader.getLatestRelease()).rejects.toThrow(i18n.__('errors.notOfficialBinary'));
		});

		it('Should report the reason When there is no connection', async () => {
			vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));

			const error = await getError(() => upgrader.getLatestRelease());

			expect(error).toMatchObject({ message: i18n.__('errors.githubConnection'), hint: 'fetch failed' });
		});

		it('Should report when to try again When the request limit is reached', async () => {
			const reset = new Date(2026, 11, 24, 15, 40);
			const headers = { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset.getTime() / 1000) };
			vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 403, headers }));

			const error = await getError(() => upgrader.getLatestRelease());

			expect(error).toMatchObject({ message: i18n.__('errors.githubRateLimit'), hint: expect.stringMatching(/\d{1,2}:40/) });
		});

		it('Should report the status When GitHub fails', async () => {
			vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 503, statusText: 'Service Unavailable' }));

			await expect(upgrader.getLatestRelease()).rejects.toThrow('503 Service Unavailable');
		});
	});

	describe('Installation', () => {
		it('Should replace the binary and report the progress When the download is intact', async () => {
			vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(content));
			const onProgress = vi.fn();

			upgrader.createNewBinary();
			await upgrader.download(asset, onProgress);
			upgrader.verify(asset);
			upgrader.install();

			expect(fs.readFileSync(binaryPath, 'utf-8')).toBe(content);
			expect(onProgress).toHaveBeenLastCalledWith(asset.size);
		});

		it('Should keep the current binary When the download is corrupted', async () => {
			vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('altered'));

			upgrader.createNewBinary();
			await upgrader.download(asset, vi.fn());

			expect(() => upgrader.verify(asset)).toThrow(i18n.__('errors.corruptedUpgrade'));
			upgrader.discard();
			expect(fs.readdirSync(folder)).toEqual(['mediafiredl']);
			expect(fs.readFileSync(binaryPath, 'utf-8')).toBe('current binary');
		});

		it('Should report the reason When the download is interrupted', async () => {
			const body = new ReadableStream({
				pull: (controller) => controller.error(Object.assign(new Error('The socket connection was closed'), { code: 'ECONNRESET' })),
			});
			vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(body));

			const error = await getError(() => upgrader.download(asset, vi.fn()));

			expect(error).toMatchObject({
				message: i18n.__('errors.interruptedUpgrade', { reason: 'ECONNRESET' }),
				hint: `${i18n.__('hints.tryAgain')} ./mediafiredl upgrade`,
			});
		});

		it('Should report the message When the connection stops responding', async () => {
			const body = new ReadableStream({
				pull: (controller) => controller.error(new DOMException('The operation timed out.', 'TimeoutError')),
			});
			vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(body));

			const error = await getError(() => upgrader.download(asset, vi.fn()));

			expect(error?.message).toBe(i18n.__('errors.interruptedUpgrade', { reason: 'The operation timed out.' }));
		});

		it('Should create the new binary with execution permission', () => {
			const writeFileSpy = vi.spyOn(fs, 'writeFileSync');

			upgrader.createNewBinary();

			expect(writeFileSpy).toHaveBeenCalledWith(`${binaryPath}.new`, '', { mode: 0o755 });
		});

		it('Should fail When the response has no content', async () => {
			vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null));

			await expect(upgrader.download(asset, vi.fn())).rejects.toThrow(i18n.__('errors.emptyResponse'));
		});

		it.each([
			['linux', `${i18n.__('hints.tryWith')} sudo ./mediafiredl upgrade`],
			['win32', i18n.__('hints.useAdmin')],
		] as const)('Should suggest how to get the permission When the folder is not writable on %s', async (platform, hint) => {
			vi.spyOn(process, 'platform', 'get').mockReturnValue(platform);
			vi.spyOn(fs, 'writeFileSync').mockImplementationOnce(() => {
				throw new Error('EACCES');
			});

			const error = await getError(() => upgrader.createNewBinary());

			expect(error).toMatchObject({ message: i18n.__('errors.noWritePermission', { folder }), hint });
		});
	});
});
