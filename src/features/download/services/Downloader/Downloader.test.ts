import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { i18n } from '@i18n/i18n.ts';

import { PartialFile } from '../PartialFile';
import { Downloader } from './Downloader.ts';
import type { IDownloaderConfig, IDownloaderResult } from './Downloader.types.ts';

const CHUNKS = 4;
const CHUNK_SIZE = 5000;
const FILE_SIZE = CHUNKS * CHUNK_SIZE;

const CONTENT = new Uint8Array(FILE_SIZE);
const SHA256 = createHash('sha256').update(CONTENT).digest('hex');
const MD5 = createHash('md5').update(CONTENT).digest('hex');

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Total time of a "slow" file: CHUNKS * 400 ms, more than 1 second
const createBody = (name: string) =>
	new ReadableStream({
		async start(controller) {
			for (let index = 0; index < CHUNKS; index++) {
				await wait(name === 'slow' ? 400 : 1);
				if (name === 'cut' && index === 2) {
					controller.error(new Error('connection lost'));
					return;
				}
				controller.enqueue(new Uint8Array(CHUNK_SIZE));
			}
			controller.close();
		},
	});

const fakeFetch = async (url: string, options: RequestInit = {}) => {
	if (url.includes('get_content')) {
		await wait(50);
		const files = [{ links: { normal_download: 'https://www.mediafire.com/file/slow' } }];
		return Response.json({ response: { folder_content: { files, folders: [] } } });
	}
	const name = path.basename(url);
	if (url.includes('/file/')) {
		if (name === 'broken') return new Response('<html></html>');
		return new Response(null, { status: 302, headers: { location: `https://download1.mediafire.com/${name}` } });
	}
	const headers = { 'Content-Disposition': `attachment; filename="${name}.bin"`, 'Content-Length': String(FILE_SIZE) };
	if (new Headers(options.headers).has('Range')) throw new Error('connection lost');
	return new Response(options.method === 'HEAD' ? null : createBody(name), { headers });
};

describe('Downloader', () => {
	let output: string;

	const download = (links: string[], config: Partial<IDownloaderConfig> = {}, prepare?: (downloader: Downloader) => void) =>
		new Promise<IDownloaderResult>((resolve) => {
			const downloader = new Downloader({ concurrencyLimit: 2, bufferSize: 1, retryDelay: 1, ...config });
			prepare?.(downloader);
			downloader.on('completed', resolve);
			downloader.addLinks(links, output);
			downloader.startProcessing();
		});

	beforeEach(() => {
		globalThis.fetch = vi.fn(fakeFetch) as Mock;
		output = fs.mkdtempSync(path.join(os.tmpdir(), 'mediafiredl-'));
	});

	afterEach(() => {
		fs.rmSync(output, { recursive: true, force: true });
	});

	it('Should wait for the files of a folder When a single file finishes first', async () => {
		const { downloadedFiles } = await download(['https://www.mediafire.com/file/fast', 'https://www.mediafire.com/folder/abc123/Pack']);

		expect(downloadedFiles).toBe(2);
		expect(fs.statSync(path.join(output, 'Pack', 'slow.bin')).size).toBe(FILE_SIZE);
	});

	it('Should download the other links When one of them fails', async () => {
		const brokenLink = 'https://www.mediafire.com/file/broken';
		const { downloadedFiles, failedLinks } = await download([
			brokenLink,
			'https://www.mediafire.com/file/one',
			'https://www.mediafire.com/file/two',
		]);

		expect(downloadedFiles).toBe(2);
		expect([...failedLinks.keys()]).toEqual([brokenLink]);
	});

	it('Should report the link and keep the partial file When the connection is lost', async () => {
		const cutLink = 'https://www.mediafire.com/file/cut';
		const { downloadedFiles, failedLinks } = await download([cutLink]);

		expect(downloadedFiles).toBe(0);
		expect(failedLinks.get(cutLink)).toBe(i18n.__('errors.connectionLost', { reason: 'connection lost' }));
		expect(fs.readdirSync(output)).toEqual(['cut.bin.mfdl']);
	});

	it('Should continue the partial file When the same link is downloaded again', async () => {
		const cutLink = 'https://www.mediafire.com/file/cut';
		await download([cutLink]);
		const partialPath = path.join(output, 'cut.bin.mfdl');
		const { size: downloaded } = fs.statSync(partialPath);
		expect(PartialFile.open(partialPath)?.metadata.link).toBe(cutLink);

		const ranges: (string | null)[] = [];
		globalThis.fetch = vi.fn(async (url: string, options: RequestInit = {}) => {
			if (url.includes('/file/') || options.method === 'HEAD') return fakeFetch(url, options);
			const range = new Headers(options.headers).get('Range');
			ranges.push(range);
			const [start, end] = (range as string).slice('bytes='.length).split('-').map(Number);
			const content = CONTENT.slice(start, end ? end + 1 : FILE_SIZE);
			return new Response(content, { status: 206, headers: { 'Content-Range': `bytes ${range}/${FILE_SIZE}` } });
		}) as Mock;
		const { downloadedFiles } = await download([cutLink]);

		expect(downloadedFiles).toBe(1);
		expect(ranges).toEqual(['bytes=0-4095', `bytes=${downloaded}-`]);
		expect(fs.readdirSync(output)).toEqual(['cut.bin']);
		expect(fs.statSync(path.join(output, 'cut.bin')).size).toBe(FILE_SIZE);
	});

	it('Should not continue a partial file When it belongs to another link', async () => {
		const cutLink = 'https://www.mediafire.com/file/cut';
		await download([cutLink]);
		// Another link whose file has the same name
		globalThis.fetch = vi.fn((url: string, options: RequestInit = {}) => {
			if (url.includes('/file/')) return fakeFetch(cutLink, options);
			return options.method === 'HEAD' ? fakeFetch(url, options) : new Response(CONTENT);
		}) as Mock;
		const { downloadedFiles } = await download(['https://www.mediafire.com/file/other']);

		expect(downloadedFiles).toBe(1);
		expect(fs.readdirSync(output).sort()).toEqual(['cut (1).bin', 'cut.bin.mfdl']);
	});

	it('Should draw the bars before stopping them When they are active', () => {
		const downloader = new Downloader({ concurrencyLimit: 1, bufferSize: 1 });
		const { multiBar } = downloader['progressBar'];
		const calls: string[] = [];
		vi.spyOn(multiBar, 'update').mockImplementation(() => calls.push('update'));
		vi.spyOn(multiBar, 'stop').mockImplementation(() => calls.push('stop'));

		downloader.stopProgress();
		expect(calls).toEqual([]);

		multiBar.isActive = true;
		downloader.stopProgress();
		expect(calls).toEqual(['update', 'stop']);
	});

	describe('Integrity', () => {
		const link = 'https://www.mediafire.com/file/pack';
		const filePath = () => path.join(output, 'pack.bin');

		// Each item of the lists is the answer to one request, and the last one is used for the remaining requests
		const mockServer = ({
			hashes,
			bodies = [CONTENT],
			size = FILE_SIZE,
		}: {
			hashes: (string | Error)[];
			bodies?: Uint8Array<ArrayBuffer>[];
			size?: number;
		}) => {
			const requests = { api: 0, file: 0 };
			globalThis.fetch = vi.fn(async (url: string, options: RequestInit = {}) => {
				if (url.includes('get_info')) {
					const hash = hashes[Math.min(requests.api++, hashes.length - 1)];
					if (hash instanceof Error) throw hash;
					return Response.json({ response: { result: 'Success', file_info: { hash, size: String(size) } } });
				}
				if (url === link || options.method === 'HEAD') return fakeFetch(url, options);
				return new Response(bodies[Math.min(requests.file++, bodies.length - 1)]);
			}) as Mock;
			return requests;
		};

		const corrupted = new Uint8Array(FILE_SIZE);
		corrupted[10] = 1;

		it.each([
			['SHA256', SHA256],
			['MD5', MD5],
		])('Should verify the file When MediaFire has its %s', async (_algorithm, hash) => {
			const requests = mockServer({ hashes: [hash] });
			const { downloadedFiles, verifiedFiles, unverifiedFiles } = await download([link]);

			expect({ downloadedFiles, verifiedFiles, unverified: unverifiedFiles.size }).toEqual({
				downloadedFiles: 1,
				verifiedFiles: 1,
				unverified: 0,
			});
			expect(requests).toEqual({ api: 1, file: 1 });
			expect(fs.statSync(filePath()).size).toBe(FILE_SIZE);
		});

		it.each([
			['is altered', corrupted],
			['is too long', new Uint8Array(FILE_SIZE + 1)],
		])('Should download the file again When the first one %s', async (_case, firstBody) => {
			const requests = mockServer({ hashes: [SHA256], bodies: [firstBody, CONTENT] });
			const { downloadedFiles, verifiedFiles, failedLinks } = await download([link]);

			expect({ downloadedFiles, verifiedFiles, failed: failedLinks.size }).toEqual({ downloadedFiles: 1, verifiedFiles: 1, failed: 0 });
			expect(requests).toEqual({ api: 2, file: 2 });
			expect(createHash('sha256').update(fs.readFileSync(filePath())).digest('hex')).toBe(SHA256);
		});

		it('Should keep and verify both files When two links have the same file name', async () => {
			const contents: Record<string, Uint8Array<ArrayBuffer>> = { first: CONTENT, second: new Uint8Array(100).fill(1) };
			const getHash = (content: Uint8Array) => createHash('sha256').update(content).digest('hex');
			globalThis.fetch = vi.fn(async (url: string, options: RequestInit = {}) => {
				const name = url.includes('first') ? 'first' : 'second';
				if (url.includes('get_info')) {
					return Response.json({ response: { result: 'Success', file_info: { hash: getHash(contents[name]) } } });
				}
				if (url.includes('/file/')) return fakeFetch(url, options);
				return new Response(options.method === 'HEAD' ? null : contents[name], {
					headers: { 'Content-Disposition': 'attachment; filename="pack.bin"' },
				});
			}) as Mock;

			const { verifiedFiles } = await download(['https://www.mediafire.com/file/first', 'https://www.mediafire.com/file/second']);

			expect(verifiedFiles).toBe(2);
			expect(fs.readdirSync(output).sort()).toEqual(['pack (1).bin', 'pack.bin']);
			const savedHashes = fs.readdirSync(output).map((name) => getHash(fs.readFileSync(path.join(output, name))));
			expect(savedHashes.sort()).toEqual([getHash(contents.first), getHash(contents.second)].sort());
		});

		it('Should delete the file and report the link When it is corrupted twice', async () => {
			const requests = mockServer({ hashes: [SHA256], bodies: [corrupted] });
			const { downloadedFiles, verifiedFiles, failedLinks } = await download([link]);

			expect({ downloadedFiles, verifiedFiles }).toEqual({ downloadedFiles: 0, verifiedFiles: 0 });
			expect(failedLinks.get(link)).toBe(i18n.__('errors.hashMismatch', { fileName: 'pack.bin' }));
			expect(requests.file).toBe(2);
			expect(fs.readdirSync(output)).toEqual([]);
		});

		it('Should use the first hash When the API fails in the second attempt', async () => {
			mockServer({ hashes: [SHA256, new Error('timeout')], bodies: [corrupted] });
			const { downloadedFiles, unverifiedFiles, failedLinks } = await download([link]);

			expect({ downloadedFiles, unverified: unverifiedFiles.size }).toEqual({ downloadedFiles: 0, unverified: 0 });
			expect([...failedLinks.keys()]).toEqual([link]);
			expect(fs.readdirSync(output)).toEqual([]);
		});

		it.each([
			['is intact', [SHA256], [CONTENT], [{ status: 'verified', algorithm: 'sha256' }]],
			['has no hash', [''], [CONTENT], [{ status: 'unverified' }]],
			['is intact the second time', [SHA256], [corrupted, CONTENT], [{ status: 'retrying' }, { status: 'verified', algorithm: 'sha256' }]],
			['is corrupted twice', [SHA256], [corrupted], [{ status: 'retrying' }, { status: 'corrupted' }]],
		])('Should show the status in the bar When the file %s', async (_case, hashes, bodies, expected) => {
			mockServer({ hashes, bodies });
			const updates: unknown[][] = [];
			await download([link], {}, (downloader) => {
				const { multiBar } = downloader['progressBar'];
				const createBar = multiBar.create.bind(multiBar);
				vi.spyOn(multiBar, 'create').mockImplementation((...args) => {
					const bar = createBar(...args);
					vi.spyOn(bar, 'update').mockImplementation((...payload: unknown[]) => updates.push(payload));
					return bar;
				});
			});

			// The status is the only update that does not have the progress as its first argument
			expect(updates.map(([first]) => first).filter((first) => typeof first === 'object')).toEqual(expected);
		});

		it.each([
			['fails', new Error('timeout')],
			['has no hash', ''],
		])('Should keep the file as not verified When the API %s', async (_case, hash) => {
			const requests = mockServer({ hashes: [hash] });
			const { downloadedFiles, verifiedFiles, unverifiedFiles, failedLinks } = await download([link]);

			expect({ downloadedFiles, verifiedFiles, failed: failedLinks.size }).toEqual({ downloadedFiles: 1, verifiedFiles: 0, failed: 0 });
			expect([...unverifiedFiles]).toEqual([link]);
			expect(requests.file).toBe(1);
			expect(fs.statSync(filePath()).size).toBe(FILE_SIZE);
		});

		it('Should not ask for the hash When the verification is disabled', async () => {
			const requests = mockServer({ hashes: [SHA256], bodies: [corrupted] });
			const { downloadedFiles, verifiedFiles, unverifiedFiles } = await download([link], { verify: false });

			expect({ downloadedFiles, verifiedFiles, unverified: unverifiedFiles.size }).toEqual({
				downloadedFiles: 1,
				verifiedFiles: 0,
				unverified: 0,
			});
			expect(requests).toEqual({ api: 0, file: 1 });
		});

		it.each([
			['has it', SHA256, { hash: SHA256, hashAlgorithm: 'sha256' }],
			['does not have it', '', { hash: null, hashAlgorithm: null }],
		])('Should show the hash without downloading the file When it is inspected and MediaFire %s', async (_case, hash, expected) => {
			const size = FILE_SIZE + 1;
			const requests = mockServer({ hashes: [hash], size });
			const log = vi.spyOn(console, 'log').mockImplementation(() => {});
			await download([link], { inspect: true, verify: false });
			const [text] = log.mock.calls[0];
			log.mockRestore();

			expect(JSON.parse(text)).toMatchObject({ link, size, ...expected });
			expect(requests).toEqual({ api: 1, file: 0 });
			expect(fs.readdirSync(output)).toEqual([]);
		});
	});
});
