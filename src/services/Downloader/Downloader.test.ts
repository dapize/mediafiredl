import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { Downloader } from './Downloader.ts';
import type { IDownloaderResult } from './Downloader.types.ts';

const CHUNKS = 4;
const CHUNK_SIZE = 1000;
const FILE_SIZE = CHUNKS * CHUNK_SIZE;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// "slow" files take longer than the 1 second that used to be enough to cut them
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
	return new Response(options.method === 'HEAD' ? null : createBody(name), { headers });
};

describe('Downloader', () => {
	let output: string;

	const download = (links: string[]) =>
		new Promise<IDownloaderResult>((resolve) => {
			const downloader = new Downloader({ concurrencyLimit: 2, bufferSize: 1 });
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

	it('Should report the link and delete the partial file When the connection is lost', async () => {
		const cutLink = 'https://www.mediafire.com/file/cut';
		const { downloadedFiles, failedLinks } = await download([cutLink]);

		expect(downloadedFiles).toBe(0);
		expect(failedLinks.get(cutLink)).toBe('connection lost');
		expect(fs.readdirSync(output)).toEqual([]);
	});
});
