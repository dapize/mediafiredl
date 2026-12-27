import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { i18n } from '@i18n/i18n';

import { headerSize, type IPartialMetadata, serializeHeader } from '../../helpers/partialFormat';
import { NewerPartialError, PartialFile } from '../PartialFile';
import { SpeedLimiter } from '../SpeedLimiter';
import { Downloader } from './Downloader';
import type { IDownloaderConfig, IDownloaderResult } from './Downloader.types';

const CHUNKS = 4;
const CHUNK_SIZE = 5000;
const FILE_SIZE = CHUNKS * CHUNK_SIZE;

const CONTENT = new Uint8Array(FILE_SIZE);
const SHA256 = createHash('sha256').update(CONTENT).digest('hex');
const MD5 = createHash('md5').update(CONTENT).digest('hex');

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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
			const downloader = new Downloader({ concurrencyLimit: 2, connections: 4, bufferSize: 1, retryDelay: 1, ...config });
			prepare?.(downloader);
			downloader.on('completed', resolve);
			downloader.addLinks(links, output);
			downloader.startProcessing();
		});

	const setFreeSpace = (free: number) => {
		const stats = fs.statfsSync(output);
		return vi.spyOn(fs, 'statfsSync').mockReturnValue({ ...stats, bavail: free, bsize: 1 });
	};

	const watchBars = (onUpdate: (...changes: unknown[]) => void) => (downloader: Downloader) => {
		const { multiBar } = downloader['progressBar'];
		const createBar = multiBar.create.bind(multiBar);
		vi.spyOn(multiBar, 'create').mockImplementation((...args) => {
			const bar = createBar(...args);
			vi.spyOn(bar, 'update').mockImplementation(onUpdate);
			return bar;
		});
	};

	const watchFinishes = (onFinish: (fileName: string) => void) => (downloader: Downloader) => {
		const progressBar = downloader['progressBar'];
		const addFile = progressBar.addFile.bind(progressBar);
		vi.spyOn(progressBar, 'addFile').mockImplementation((fileName, size) => {
			const bar = addFile(fileName, size);
			vi.spyOn(bar, 'finish').mockImplementation(() => onFinish(fileName));
			return bar;
		});
	};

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

	describe('Order of the folders', () => {
		const root = 'https://www.mediafire.com/folder/root/Pack';
		const contents: Record<string, { files: string[]; folders: string[] }> = {
			root: { files: ['root1'], folders: ['a', 'b', 'c'] },
			a: { files: ['a1', 'a2'], folders: ['nested'] },
			nested: { files: ['nested1'], folders: [] },
			b: { files: ['b1'], folders: [] },
			c: { files: ['c1'], folders: [] },
		};
		const orderedFiles = ['root1', 'a1', 'a2', 'nested1', 'b1', 'c1'];
		let delays: Record<string, number>;
		let startedFiles: Set<string>;

		beforeEach(() => {
			delays = {};
			startedFiles = new Set();
			globalThis.fetch = vi.fn(async (url: string, options: RequestInit = {}) => {
				const { searchParams } = new URL(url);
				const quickKey = searchParams.get('quick_key');
				if (quickKey) startedFiles.add(quickKey);
				const folderKey = searchParams.get('folder_key');
				if (!folderKey) return fakeFetch(url, options);
				await wait(delays[folderKey] ?? 1);
				if (delays[folderKey] === 0) throw new Error('connection lost');
				const { files, folders } = contents[folderKey];
				const content = {
					files: files.map((name) => ({ links: { normal_download: `https://www.mediafire.com/file/${name}` } })),
					folders: folders.map((name) => ({
						folderkey: name,
						name,
						file_count: String(contents[name].files.length),
						folder_count: String(contents[name].folders.length),
					})),
				};
				return Response.json({ response: { folder_content: content } });
			}) as Mock;
		});

		it.each([
			[1, {}],
			[2, { a: 40 }],
			[7, { a: 40, b: 20 }],
			[7, { nested: 40 }],
		])(
			'Should start the files in the order of the folder When there are %i downloads and the delays are %j',
			async (concurrencyLimit, times) => {
				delays = times;
				const { downloadedFiles } = await download([root, 'https://www.mediafire.com/file/last'], { concurrencyLimit });
				expect(downloadedFiles).toBe(7);
				expect([...startedFiles]).toEqual([...orderedFiles, 'last']);
			},
		);

		it('Should scan all the folders during the first download When there is only one at a time', async () => {
			const answer = vi.mocked(globalThis.fetch).getMockImplementation() as unknown as typeof fakeFetch;
			const scannedFolders = new Set<string>();
			globalThis.fetch = vi.fn(async (url: string, options: RequestInit = {}) => {
				const folderKey = new URL(url).searchParams.get('folder_key');
				if (folderKey) scannedFolders.add(folderKey);
				// Leaves the first download without data until the request of the last folder
				if (url.includes('download1')) await vi.waitUntil(() => scannedFolders.has('c'));
				return answer(url, options);
			}) as Mock;
			expect((await download([root], { concurrencyLimit: 1 })).downloadedFiles).toBe(6);
		});

		it('Should start the first file When the rest of the folders are still being scanned', async () => {
			delays = { a: 100 };
			const filesDuringScan: string[][] = [];
			const { downloadedFiles } = await download([root], { concurrencyLimit: 1 }, (downloader) => {
				vi.spyOn(downloader['progressBar'], 'addScan').mockReturnValue({
					update: () => filesDuringScan.push([...startedFiles]),
					finish: () => {},
				});
			});
			expect(downloadedFiles).toBe(6);
			expect(filesDuringScan[1]).toContain('root1');
		});

		it.each([
			[false, [1, 3, 4, 5, 6], 1],
			[true, [], 0],
		])('Should show the total of files found until the end of the scan When the inspection is %s', async (inspect, totals, finishes) => {
			vi.spyOn(console, 'log').mockImplementation(() => {});
			const update = vi.fn();
			const finish = vi.fn();
			await download([root], { inspect }, (downloader) => {
				vi.spyOn(downloader['progressBar'], 'addScan').mockReturnValue({ update, finish });
			});
			expect([...new Set(update.mock.calls.flat())]).toEqual(totals);
			expect(finish).toHaveBeenCalledTimes(finishes);
			vi.restoreAllMocks();
		});

		describe('Several folders at the same time', () => {
			const link = 'https://www.mediafire.com/folder/wide/Pack';
			const names = Array.from({ length: 20 }, (_, index) => `w${index + 1}`);

			beforeEach(() => {
				contents.wide = { files: [], folders: names };
				names.forEach((name, index) => {
					contents[name] = { files: [`${name}a`, `${name}b`], folders: [] };
					delays[name] = 5 * (names.length - index);
				});
			});

			it('Should scan up to 8 and keep the order When the last ones answer first', async () => {
				const answer = vi.mocked(globalThis.fetch).getMockImplementation() as unknown as typeof fakeFetch;
				let scans = 0;
				let maxScans = 0;
				globalThis.fetch = vi.fn(async (url: string, options: RequestInit = {}) => {
					if (new URL(url).searchParams.get('content_type') !== 'files') return answer(url, options);
					scans += 1;
					maxScans = Math.max(maxScans, scans);
					const response = await answer(url, options);
					scans -= 1;
					return response;
				}) as Mock;
				const { downloadedFiles } = await download([link], { concurrencyLimit: 10 });
				expect(downloadedFiles).toBe(40);
				expect(maxScans).toBe(8);
				expect([...startedFiles]).toEqual(names.flatMap((name) => [`${name}a`, `${name}b`]));
			});

			it('Should share the limit of requests and skip the empty content When it scans them', async () => {
				const takes: Mock[] = [];
				await download([link], { concurrencyLimit: 10 }, (downloader) => {
					takes.push(vi.spyOn(downloader['requestLimiter'], 'take'));
				});
				// The files and the subfolders of the main folder, and only the files of its 20 subfolders
				expect(takes[0]).toHaveBeenCalledTimes(22);
			});
		});

		it('Should not show the scan When there are no folders', async () => {
			const spies: Mock[] = [];
			await download(['https://www.mediafire.com/file/one'], {}, (downloader) => {
				spies.push(vi.spyOn(downloader['progressBar'], 'addScan'));
			});
			expect(spies[0]).not.toHaveBeenCalled();
		});

		describe('Folder with several requests', () => {
			const link = 'https://www.mediafire.com/folder/many/Pack';
			let getSecondFiles: () => Promise<string[]>;

			beforeEach(() => {
				contents.many = { files: [], folders: [] };
				const answer = vi.mocked(globalThis.fetch).getMockImplementation() as unknown as typeof fakeFetch;
				globalThis.fetch = vi.fn(async (url: string, options: RequestInit = {}) => {
					const { searchParams } = new URL(url);
					if (searchParams.get('content_type') !== 'files') return answer(url, options);
					const isFirst = searchParams.get('chunk') === '1';
					const names = isFirst ? ['many1'] : await getSecondFiles();
					const files = names.map((name) => ({ links: { normal_download: `https://www.mediafire.com/file/${name}` } }));
					return Response.json({ response: { folder_content: { files, more_chunks: isFirst ? 'yes' : 'no' } } });
				}) as Mock;
			});

			it('Should start the first file When the rest are still being scanned', async () => {
				getSecondFiles = async () => {
					await vi.waitUntil(() => startedFiles.has('many1'));
					return ['many2'];
				};
				const { downloadedFiles, failedLinks } = await download([link]);
				expect({ downloadedFiles, failed: [...failedLinks] }).toEqual({ downloadedFiles: 2, failed: [] });
				expect([...startedFiles]).toEqual(['many1', 'many2']);
			});

			it('Should download the files found and report the folder When the next request fails', async () => {
				getSecondFiles = () => Promise.reject(new Error('connection lost'));
				const { downloadedFiles, failedLinks } = await download([link]);
				expect({ downloadedFiles, failed: [...failedLinks] }).toEqual({ downloadedFiles: 1, failed: [[link, 'connection lost']] });
			});
		});

		it('Should finish When the folder is empty', async () => {
			contents.empty = { files: [], folders: [] };
			const { downloadedFiles, failedLinks } = await download(['https://www.mediafire.com/folder/empty/Pack']);
			expect({ downloadedFiles, failed: failedLinks.size }).toEqual({ downloadedFiles: 0, failed: 0 });
		});

		it('Should reject the folder When its speed has a wrong format', async () => {
			const { downloadedFiles, failedLinks } = await download([`${root} 2M/s`, 'https://www.mediafire.com/file/last']);
			expect(downloadedFiles).toBe(1);
			expect([...failedLinks]).toEqual([[root, i18n.__('errors.invalidSpeed', { value: '2M/s' })]]);
		});

		it('Should continue with the next folders When one of them fails', async () => {
			delays = { a: 0, b: 20 };
			const { downloadedFiles, failedLinks } = await download([root], { concurrencyLimit: 7 });
			expect(downloadedFiles).toBe(3);
			expect([...failedLinks.values()]).toEqual(['connection lost']);
			expect([...startedFiles]).toEqual(['root1', 'b1', 'c1']);
		});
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

	it('Should share the maximum speed among the downloads When there are several', async () => {
		const startTime = performance.now();
		const links = ['https://www.mediafire.com/file/one', 'https://www.mediafire.com/file/two'];
		const { downloadedFiles } = await download(links, { maxSpeed: FILE_SIZE * 4 });

		expect(downloadedFiles).toBe(2);
		// Half a second for both files, except for the first share
		expect(performance.now() - startTime).toBeGreaterThan(350);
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
		const { metadata, downloaded } = PartialFile.open(partialPath) as PartialFile;
		expect(metadata.link).toBe(cutLink);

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
		// Redirects any link to the file of the first one, so that both have the same file name
		globalThis.fetch = vi.fn((url: string, options: RequestInit = {}) => {
			if (url.includes('/file/')) return fakeFetch(cutLink, options);
			return options.method === 'HEAD' ? fakeFetch(url, options) : new Response(CONTENT);
		}) as Mock;
		const { downloadedFiles } = await download(['https://www.mediafire.com/file/other']);

		expect(downloadedFiles).toBe(1);
		expect(fs.readdirSync(output).sort()).toEqual(['cut (1).bin', 'cut.bin.mfdl']);
	});

	it('Should finish the bar of each file When it is downloaded or fails', async () => {
		const finished: string[] = [];
		const { downloadedFiles, failedLinks } = await download(
			['https://www.mediafire.com/file/one', 'https://www.mediafire.com/file/cut'],
			{},
			watchFinishes((fileName) => finished.push(fileName)),
		);

		expect({ downloadedFiles, failed: failedLinks.size }).toEqual({ downloadedFiles: 1, failed: 1 });
		expect(finished.sort()).toEqual(['cut', 'one']);
	});

	it('Should finish the bar as failed and report the link as invalid When the file does not exist', async () => {
		const link = 'https://www.mediafire.com/file/yk4df25tarcjvd7/pack.png/file';
		globalThis.fetch = vi.fn(async (url: string) => {
			if (url.includes('get_info')) return Response.json({ response: { result: 'Error' } }, { status: 404 });
			return new Response(null, { status: 302, headers: { location: 'https://www.mediafire.com/error.php?errno=320' } });
		}) as Mock;
		const finished: string[] = [];
		const bar: { status?: string } = {};
		const { invalidLinks, failedLinks } = await download([link], {}, (downloader) => {
			watchBars((...changes) => Object.assign(bar, changes.at(-1)))(downloader);
			watchFinishes((fileName) => finished.push(fileName))(downloader);
		});

		expect({ invalid: [...invalidLinks], failed: failedLinks.size }).toEqual({ invalid: [link], failed: 0 });
		expect(finished).toEqual(['pack.png']);
		expect(bar.status).toBe('failed');
	});

	it('Should stop the bars When all the files are finished', async () => {
		const stop = vi.fn();
		await download(['https://www.mediafire.com/file/one'], {}, (downloader) => {
			vi.spyOn(downloader['progressBar'], 'stop').mockImplementation(stop);
		});

		expect(stop).toHaveBeenCalledOnce();
	});

	describe('Files on disk', () => {
		const files: Record<string, Uint8Array<ArrayBuffer>> = {
			one: new Uint8Array(6000).fill(1),
			two: new Uint8Array(7000).fill(2),
			three: new Uint8Array(8000).fill(3),
		};
		const getApiFile = (name: string) => ({
			filename: `${name}.bin`,
			size: String(files[name].length),
			hash: createHash('sha256').update(files[name]).digest('hex'),
		});
		const getLink = (name: string) => `https://www.mediafire.com/file/${name}/${name}.bin/file`;
		const links = Object.keys(files).map(getLink);
		let requests: string[];

		beforeEach(() => {
			requests = [];
			globalThis.fetch = vi.fn(async (url: string, options: RequestInit = {}) => {
				const range = new Headers(options.headers).get('Range');
				const name = Object.keys(files).find((fileName) => url.includes(fileName)) as string;
				if (url.includes('get_content')) {
					const isFiles = url.includes('content_type=files');
					const items = Object.keys(files).map((key) => ({ ...getApiFile(key), links: { normal_download: getLink(key) } }));
					return Response.json({ response: { folder_content: isFiles ? { files: items } : { folders: [] } } });
				}
				if (url.includes('get_info')) {
					requests.push(`api ${name}`);
					return Response.json({ response: { file_info: getApiFile(name) } });
				}
				if (url.includes('www.')) {
					requests.push(`page ${name}`);
					return new Response(null, { status: 302, headers: { location: `https://download1.mediafire.com/${name}` } });
				}
				const [start, end] = range ? range.slice('bytes='.length).split('-').map(Number) : [0, 0];
				const content = files[name].slice(start, end ? end + 1 : undefined);
				if (options.method !== 'HEAD') requests.push(`file ${name} ${start}`);
				return new Response(options.method === 'HEAD' ? null : content, {
					status: range ? 206 : 200,
					headers: {
						'Content-Disposition': `attachment; filename="${name}.bin"`,
						'Content-Length': String(content.length),
						'Content-Range': `bytes ${start}-/${files[name].length}`,
					},
				});
			}) as Mock;
		});

		const save = (name: string, folder = output) => {
			fs.mkdirSync(folder, { recursive: true });
			fs.writeFileSync(path.join(folder, `${name}.bin`), files[name]);
		};
		const getPartialMetadata = (name: string): IPartialMetadata => {
			const { hash: value, size, filename: fileName } = getApiFile(name);
			return {
				link: getLink(name),
				directLink: `https://download1.mediafire.com/${name}`,
				quickKey: name,
				fileName,
				size: Number(size),
				hash: { algorithm: 'sha256', value },
				startedAt: '',
			};
		};
		const savePartial = (name: string, downloaded: number, changes: Partial<IPartialMetadata> = {}) => {
			const header = serializeHeader({ ...getPartialMetadata(name), ...changes }, [[headerSize, downloaded]]);
			const data = files[name].slice(headerSize, downloaded);
			fs.writeFileSync(path.join(output, `${name}.bin.mfdl`), Buffer.concat([header, data]));
		};
		// Partial file of the version 0.8.0
		const savePrevious = (name: string, downloaded: number) => {
			const header = Buffer.alloc(headerSize);
			header.write(`MFDL 1\n${JSON.stringify(getPartialMetadata(name))}\n`);
			fs.writeFileSync(path.join(output, `${name}.bin.mfdl`), Buffer.concat([header, files[name].slice(headerSize, downloaded)]));
		};
		const expectAllFiles = (folder = output) => {
			expect(fs.readdirSync(folder).sort()).toEqual(['one.bin', 'three.bin', 'two.bin']);
			for (const name of Object.keys(files)) {
				expect(Buffer.compare(fs.readFileSync(path.join(folder, `${name}.bin`)), files[name])).toBe(0);
			}
		};

		it('Should skip, continue and download the files When a list is repeated', async () => {
			save('one');
			savePartial('two', 5000);
			const { downloadedFiles, verifiedFiles, skippedFiles, failedLinks } = await download(links, { concurrencyLimit: 1 });

			expect({ downloadedFiles, verifiedFiles, skippedFiles, failed: failedLinks.size }).toEqual({
				downloadedFiles: 2,
				verifiedFiles: 2,
				skippedFiles: 1,
				failed: 0,
			});
			expect(requests).toEqual(['api one', 'api two', 'file two 0', 'file two 5000', 'api three', 'page three', 'file three 0']);
			expectAllFiles();
		});

		it('Should verify the file When its link only has the key after a redirect', async () => {
			const link = 'https://www.mediafire.com/listen/one/song.mp3';
			const answer = vi.mocked(globalThis.fetch).getMockImplementation() as unknown as typeof fakeFetch;
			globalThis.fetch = vi.fn(async (url: string, options: RequestInit = {}) => {
				if (url === link) return new Response(null, { status: 302, headers: { location: getLink('one') } });
				return answer(url, options);
			}) as Mock;
			const { downloadedFiles, verifiedFiles } = await download([link]);
			expect({ downloadedFiles, verifiedFiles }).toEqual({ downloadedFiles: 1, verifiedFiles: 1 });
			expect(requests).toEqual(['page one', 'api one', 'file one 0']);
		});

		it('Should not request each file When the content of the folder already has its information', async () => {
			const folder = path.join(output, 'Pack');
			for (const name of Object.keys(files)) save(name, folder);
			const { downloadedFiles, skippedFiles } = await download(['https://www.mediafire.com/folder/abc123/Pack']);

			expect({ downloadedFiles, skippedFiles }).toEqual({ downloadedFiles: 0, skippedFiles: 3 });
			expect(requests).toEqual([]);
			expectAllFiles(folder);
		});

		it('Should skip the file by its exact size When the API fails', async () => {
			save('one');
			const answer = vi.mocked(globalThis.fetch).getMockImplementation() as unknown as typeof fakeFetch;
			globalThis.fetch = vi.fn(async (url: string, options: RequestInit = {}) => {
				if (url.includes('get_info')) throw new Error('timeout');
				return answer(url, options);
			}) as Mock;
			expect((await download([getLink('one')])).skippedFiles).toBe(1);
			expect(fs.readdirSync(output)).toEqual(['one.bin']);
		});

		it('Should keep the file of the user When it has the same name and another content', async () => {
			fs.writeFileSync(path.join(output, 'one.bin'), 'mine');
			await download([getLink('one')]);
			expect(fs.readdirSync(output).sort()).toEqual(['one (1).bin', 'one.bin']);
			expect(fs.readFileSync(path.join(output, 'one.bin'), 'utf8')).toBe('mine');
		});

		it.each([
			['is in another folder', 'two.bin'],
			['has another name', 'my file.bin'],
		])('Should finish the partial file in its folder When it %s', async (_case, fileName) => {
			savePartial('two', 5000);
			const folder = path.join(output, 'folder');
			const partialPath = path.join(folder, `${fileName}.mfdl`);
			fs.mkdirSync(folder);
			fs.renameSync(path.join(output, 'two.bin.mfdl'), partialPath);
			const { downloadedFiles, verifiedFiles, partialPaths } = await download([partialPath]);

			expect({ downloadedFiles, verifiedFiles, partialPaths }).toEqual({ downloadedFiles: 1, verifiedFiles: 1, partialPaths: [] });
			expect(requests).toEqual(['api two', 'file two 0', 'file two 5000']);
			expect(fs.readdirSync(output)).toEqual(['folder']);
			expect(fs.readdirSync(folder)).toEqual([fileName]);
			expect(Buffer.compare(fs.readFileSync(path.join(folder, fileName)), files.two)).toBe(0);
		});

		it('Should download the file once When the list has its link and its partial file', async () => {
			savePartial('two', 5000);
			const { downloadedFiles } = await download([getLink('two'), path.join(output, 'two.bin.mfdl')]);
			expect(downloadedFiles).toBe(1);
			expect(fs.readdirSync(output)).toEqual(['two.bin']);
		});

		it('Should continue the others When a partial file is not valid', async () => {
			const partialPath = path.join(output, 'missing.bin.mfdl');
			const { downloadedFiles, failedLinks } = await download([partialPath, getLink('one')]);
			expect(downloadedFiles).toBe(1);
			expect([...failedLinks]).toEqual([[partialPath, i18n.__('errors.invalidPartial')]]);
		});

		it('Should not send anything to other servers When the partial file was manipulated', async () => {
			savePartial('two', 5000, { directLink: 'https://example.com/two' });
			await download([path.join(output, 'two.bin.mfdl')]);
			expect(vi.mocked(globalThis.fetch).mock.calls.map(([url]) => new URL(String(url)).hostname)).not.toContain('example.com');
			expect(fs.readdirSync(output)).toEqual(['two.bin']);

			savePartial('three', 5000, { link: 'https://example.com/three' });
			const otherPath = path.join(output, 'three.bin.mfdl');
			requests = [];
			const { failedLinks } = await download([otherPath]);
			expect([...failedLinks.keys()]).toEqual([otherPath]);
			expect(requests).toEqual([]);
		});

		describe('Partial files of other versions', () => {
			it('Should continue and count them When they are from a previous version', async () => {
				savePrevious('one', 5000);
				savePrevious('two', 7000);
				savePartial('three', 5000);
				const { downloadedFiles, verifiedFiles, convertedFiles } = await download([
					getLink('one'),
					path.join(output, 'two.bin.mfdl'),
					getLink('three'),
				]);
				expect({ downloadedFiles, verifiedFiles }).toEqual({ downloadedFiles: 3, verifiedFiles: 3 });
				expect([...convertedFiles]).toEqual([['0.8.0', 2]]);
				expect(requests).toContain('file one 5000');
				expectAllFiles();
			});

			it('Should not count them When they start over because the file changed', async () => {
				savePrevious('one', 5000);
				files.one = new Uint8Array(6000).fill(9);
				const { downloadedFiles, convertedFiles } = await download([getLink('one')]);
				files.one = new Uint8Array(6000).fill(1);
				expect({ downloadedFiles, converted: convertedFiles.size }).toEqual({ downloadedFiles: 1, converted: 0 });
			});

			it('Should not change them When they are inspected', async () => {
				savePrevious('one', 5000);
				const partialPath = path.join(output, 'one.bin.mfdl');
				const content = fs.readFileSync(partialPath);
				const log = vi.spyOn(console, 'log').mockImplementation(() => {});
				await download([partialPath], { inspect: true });
				expect(JSON.parse(log.mock.calls[0][0]).fileName).toBe('one.bin');
				log.mockRestore();
				expect(fs.readFileSync(partialPath).equals(content)).toBe(true);
			});

			it.each([
				['its path is used', false, () => path.join(output, 'one.bin.mfdl')],
				['its link is repeated', false, () => getLink('one')],
				['it is inspected', true, () => path.join(output, 'one.bin.mfdl')],
			])('Should explain it and continue the others When one is from a newer version and %s', async (_case, inspect, getEntry) => {
				const content = 'MFDL 3\n1.0.0\n{}\n';
				const partialPath = path.join(output, 'one.bin.mfdl');
				fs.writeFileSync(partialPath, content);
				const log = vi.spyOn(console, 'log').mockImplementation(() => {});
				const { failedLinks, partialPaths, downloadedFiles } = await download([getEntry(), getLink('two')], { inspect });
				log.mockRestore();
				expect([...failedLinks]).toEqual([[getEntry(), new NewerPartialError(partialPath, '1.0.0').message]]);
				expect(partialPaths).toEqual([]);
				expect(downloadedFiles).toBe(inspect ? 0 : 1);
				expect(fs.readFileSync(partialPath, 'utf8')).toBe(content);
			});
		});

		it('Should save the progress of the active downloads When the program is going to exit', async () => {
			const answer = vi.mocked(globalThis.fetch).getMockImplementation() as unknown as typeof fakeFetch;
			const partialPath = path.join(output, 'two.bin.mfdl');
			const released = Promise.withResolvers<void>();
			globalThis.fetch = vi.fn(async (url: string, options: RequestInit = {}) => {
				if (!url.includes('download1') || options.method === 'HEAD') return answer(url, options);
				const body = new ReadableStream({
					async start(controller) {
						controller.enqueue(files.two.slice(0, 6000));
						await released.promise;
						controller.enqueue(files.two.slice(6000));
						controller.close();
					},
				});
				return new Response(body, { headers: { 'Content-Length': String(files.two.length) } });
			}) as Mock;
			let downloaded: number | undefined;
			await download([getLink('two')], {}, async (downloader) => {
				await vi.waitUntil(() => {
					downloader.savePartialFiles();
					return PartialFile.open(partialPath)?.downloaded;
				});
				downloaded = PartialFile.open(partialPath)?.downloaded;
				released.resolve();
			});
			expect(downloaded).toBe(6000);
			expect(fs.readdirSync(output)).toEqual(['two.bin']);
		});

		it('Should return the partial files to continue When their download fails', async () => {
			savePartial('two', 5000);
			const partialPath = path.join(output, 'two.bin.mfdl');
			const answer = vi.mocked(globalThis.fetch).getMockImplementation() as unknown as typeof fakeFetch;
			globalThis.fetch = vi.fn(async (url: string, options: RequestInit = {}) => {
				if (url.includes('download1')) throw new Error('connection lost');
				return answer(url, options);
			}) as Mock;
			expect((await download([getLink('two')])).partialPaths).toEqual([partialPath]);
			expect(PartialFile.open(partialPath)?.downloaded).toBe(5000);
		});

		describe('Bar before the first request', () => {
			interface IBarState {
				fileName?: string;
				percentage?: number;
				total?: string;
				status?: string;
			}

			const downloadWithBar = async (link: string) => {
				const bar: IBarState = {};
				let firstBar: IBarState | undefined;
				const answer = vi.mocked(globalThis.fetch).getMockImplementation() as unknown as typeof fakeFetch;
				globalThis.fetch = vi.fn((url: string, options: RequestInit = {}) => {
					firstBar ??= { ...bar };
					return answer(url, options);
				}) as Mock;
				const watch = watchBars((...changes) => Object.assign(bar, changes.at(-1)));
				await download([link], {}, watch);
				return { firstBar, lastBar: bar };
			};

			it.each([
				['its name', 'https://www.mediafire.com/file/two/previous_name.bin/file', 'previous_name.bin'],
				['no name', 'https://www.mediafire.com/?two', 'two'],
			])('Should show the file and then its real name When the link has %s', async (_case, link, fileName) => {
				const { firstBar, lastBar } = await downloadWithBar(link);
				expect(firstBar).toMatchObject({ fileName, percentage: 0, status: 'checking' });
				expect(lastBar).toMatchObject({ fileName: 'two.bin', percentage: 100, status: 'verified' });
			});

			it('Should show its real name and size When the file on the disk is being checked', async () => {
				save('two');
				const bar: IBarState = {};
				let checkedBar: IBarState | undefined;
				await download(['https://www.mediafire.com/file/two/previous_name.bin/file'], {}, (downloader) => {
					watchBars((...changes) => Object.assign(bar, changes.at(-1)))(downloader);
					const localFiles = downloader['localFiles'];
					const find = localFiles.find.bind(localFiles);
					vi.spyOn(localFiles, 'find').mockImplementation((...args) => {
						checkedBar = { ...bar };
						return find(...args);
					});
				});
				expect(checkedBar).toMatchObject({ fileName: 'two.bin', total: '6.84 KiB', status: 'checking' });
			});

			it('Should show the saved progress When it is a partial file', async () => {
				savePartial('two', 5600);
				const partialPath = path.join(output, 'my file.bin.mfdl');
				fs.renameSync(path.join(output, 'two.bin.mfdl'), partialPath);
				const { firstBar, lastBar } = await downloadWithBar(partialPath);
				expect(firstBar).toMatchObject({ fileName: 'my file.bin', percentage: 80, status: 'checking' });
				expect(lastBar).toMatchObject({ fileName: 'my file.bin', percentage: 100, status: 'verified' });
			});
		});

		describe('Final state of the bar', () => {
			const getFinalBar = async (config: Partial<IDownloaderConfig> = {}) => {
				const state: { percentage?: number; status?: string } = {};
				const watch = watchBars((...changes) => Object.assign(state, changes.at(-1)));
				await download([getLink('two')], config, watch);
				return { percentage: state.percentage, status: state.status };
			};

			it('Should show the saved progress When the rest of the file does not fit in the disk', async () => {
				savePartial('two', 5600);
				const statfsSync = setFreeSpace(1000);
				const bar = await getFinalBar();
				statfsSync.mockRestore();
				expect(bar).toEqual({ percentage: 80, status: 'failed' });
			});

			it('Should not show that it is resuming When the partial file has all the bytes and the verification is disabled', async () => {
				savePartial('two', 7000);
				expect(await getFinalBar({ verify: false })).toEqual({ percentage: 100, status: undefined });
			});
		});

		it('Should need the space of the gaps When the partial file has them', async () => {
			// Partial file with only its last bytes, which give it the size of the whole file
			const header = serializeHeader(getPartialMetadata('two'), [[6900, 7000]]);
			fs.writeFileSync(path.join(output, 'two.bin.mfdl'), Buffer.concat([header, files.two.slice(headerSize)]));
			const statfsSync = setFreeSpace(5000);
			const { failedLinks } = await download([getLink('two')]);
			statfsSync.mockRestore();
			expect([...failedLinks.values()]).toEqual([i18n.__('errors.notEnoughSpace', { missing: '1.86 KiB' })]);
		});

		it('Should download the file once When its link is repeated', async () => {
			const { downloadedFiles, skippedFiles } = await download([getLink('one'), getLink('one'), 'https://www.mediafire.com/?one']);
			expect({ downloadedFiles, skippedFiles }).toEqual({ downloadedFiles: 1, skippedFiles: 0 });
			expect(fs.readdirSync(output)).toEqual(['one.bin']);
		});
	});

	describe('Speed of the links', () => {
		const one = 'https://www.mediafire.com/file/one';
		const two = 'https://www.mediafire.com/file/two';
		const invalidSpeed = i18n.__('errors.invalidSpeed', { value: '2M/s' });
		// Skips the waits of the limiter, to only check the speed of each download
		const watchSpeeds = () => vi.spyOn(SpeedLimiter.prototype, 'take').mockResolvedValue(Number.POSITIVE_INFINITY);

		afterEach(() => {
			vi.restoreAllMocks();
		});

		it('Should limit only its link When there are several', async () => {
			const take = watchSpeeds();
			const { downloadedFiles } = await download([`${one} 200K`, two, 'https://www.mediafire.com/file/three 0'], { concurrencyLimit: 1 });
			expect(downloadedFiles).toBe(3);
			expect(take.mock.calls).toEqual([[{ maxSpeed: 200 * 1024 }], [undefined], [undefined]]);
		});

		it('Should wait for its speed When there is no total', async () => {
			const startTime = performance.now();
			expect((await download([`${one} 40K`])).downloadedFiles).toBe(1);
			// Half a second for the file, except for the first share
			expect(performance.now() - startTime).toBeGreaterThan(300);
		});

		it('Should share the speed among all the files When the link is a folder', async () => {
			const take = watchSpeeds();
			const getFolder = (names: string[], folders: { folderkey: string; name: string }[]) => ({
				files: names.map((name) => ({ links: { normal_download: `https://www.mediafire.com/file/${name}` } })),
				folders,
			});
			globalThis.fetch = vi.fn(async (url: string, options: RequestInit = {}) => {
				if (!url.includes('get_content')) return fakeFetch(url, options);
				const content = url.includes('folder_key=sub')
					? getFolder(['three'], [])
					: getFolder(['one', 'two'], [{ folderkey: 'sub', name: 'Sub' }]);
				return Response.json({ response: { folder_content: content } });
			}) as Mock;
			const { downloadedFiles } = await download(['https://www.mediafire.com/folder/abc123/Pack 1M']);

			expect(downloadedFiles).toBe(3);
			expect(fs.readdirSync(path.join(output, 'Pack', 'Sub'))).toEqual(['three.bin']);
			const speeds = take.mock.calls.map(([linkSpeed]) => linkSpeed);
			expect(speeds).toHaveLength(3);
			expect(speeds[0]).toEqual({ maxSpeed: 1024 ** 2 });
			for (const speed of speeds) expect(speed).toBe(speeds[0]);
		});

		it('Should limit a partial file When its path has spaces and numbers', async () => {
			await download(['https://www.mediafire.com/file/cut']);
			const partialPath = path.join(output, 'part 2.bin.mfdl');
			fs.renameSync(path.join(output, 'cut.bin.mfdl'), partialPath);
			const take = watchSpeeds();
			globalThis.fetch = vi.fn(async (url: string, options: RequestInit = {}) => {
				const range = new Headers(options.headers).get('Range');
				if (!range) return fakeFetch(url, options);
				const [start, end] = range.slice('bytes='.length).split('-').map(Number);
				const headers = { 'Content-Range': `bytes ${start}-/${FILE_SIZE}` };
				return new Response(CONTENT.slice(start, end ? end + 1 : FILE_SIZE), { status: 206, headers });
			}) as Mock;
			const { downloadedFiles } = await download([`${partialPath} 300K`]);

			expect(downloadedFiles).toBe(1);
			expect(fs.readdirSync(output)).toEqual(['part 2.bin']);
			expect(take).toHaveBeenCalledWith({ maxSpeed: 300 * 1024 });
		});

		it('Should skip only its link When the speed has a wrong format', async () => {
			const { downloadedFiles, failedLinks } = await download([`${one} 2M/s`, two]);
			expect(downloadedFiles).toBe(1);
			expect([...failedLinks]).toEqual([[one, invalidSpeed]]);
			expect(fs.readdirSync(output)).toEqual(['two.bin']);
		});

		it('Should report the link When it is the only one and its speed has a wrong format', async () => {
			const { downloadedFiles, failedLinks } = await download([`${one} 2M/s`]);
			expect(downloadedFiles).toBe(0);
			expect([...failedLinks]).toEqual([[one, invalidSpeed]]);
		});

		it('Should accept the same entries When they are inspected', async () => {
			const log = vi.spyOn(console, 'log').mockImplementation(() => {});
			const { failedLinks } = await download([`${one} 200K`, `${two} 2M/s`], { inspect: true });
			expect(log.mock.calls.map(([text]) => JSON.parse(text).link)).toEqual([one]);
			expect([...failedLinks]).toEqual([[two, invalidSpeed]]);
		});
	});

	describe('Validation of the links', () => {
		const notMediafireLink = i18n.__('errors.notMediafireLink');

		it.each([false, true])('Should reject the links of other sites without any request When the inspection is %s', async (inspect) => {
			const links = ['google.com', 'https://google.com', 'google.com/folder/abc', 'https://bit.ly/3abc', 'list.txt'];
			const { failedLinks } = await download(links, { inspect });
			expect([...failedLinks]).toEqual(links.map((link) => [link, notMediafireLink]));
			expect(globalThis.fetch).not.toHaveBeenCalled();
		});

		it('Should continue the others When one is from another site', async () => {
			const { downloadedFiles, failedLinks } = await download(['google.com/folder/abc', 'https://www.mediafire.com/file/one']);
			expect(downloadedFiles).toBe(1);
			expect([...failedLinks]).toEqual([['google.com/folder/abc', notMediafireLink]]);
			expect(fs.readdirSync(output)).toEqual(['one.bin']);
		});

		it.each(['mediafire.com/file/one', 'www.mediafire.com/file/one', 'mfi.re/file/one', 'http://mfi.re/file/one 0'])(
			'Should download the file When its link is %s',
			async (entry) => {
				const { downloadedFiles, failedLinks } = await download([entry]);
				expect({ downloadedFiles, failed: [...failedLinks] }).toEqual({ downloadedFiles: 1, failed: [] });
				expect(fs.readdirSync(output)).toEqual(['one.bin']);
			},
		);

		it('Should not change the path of a partial file When its folder is called like the site', async () => {
			const partialPath = 'mediafire.com/pack.rar.mfdl';
			const { failedLinks } = await download([partialPath]);
			expect([...failedLinks]).toEqual([[partialPath, i18n.__('errors.invalidPartial')]]);
		});

		it('Should scan the folder once When its link is repeated without the protocol', async () => {
			const log = vi.spyOn(console, 'log').mockImplementation(() => {});
			const links = ['www.mediafire.com/folder/abc123/Pack', 'https://www.mediafire.com/folder/abc123/Pack'];
			const { failedLinks } = await download(links, { inspect: true });
			log.mockRestore();
			expect(failedLinks.size).toBe(0);
			const requests = vi.mocked(globalThis.fetch).mock.calls.filter(([url]) => String(url).includes('get_content'));
			// One for its files and another one for its subfolders
			expect(requests).toHaveLength(2);
		});
	});

	describe('Disk space', () => {
		const link = 'https://www.mediafire.com/file/big';

		it('Should not start the download When it does not fit in the disk', async () => {
			const statfsSync = setFreeSpace(FILE_SIZE - 1024);
			const { downloadedFiles, failedLinks } = await download([link]);
			statfsSync.mockRestore();

			expect(downloadedFiles).toBe(0);
			expect(failedLinks.get(link)).toBe(i18n.__('errors.notEnoughSpace', { missing: '1.00 KiB' }));
			expect(fs.readdirSync(output)).toEqual([]);
		});

		it('Should start the next download When the previous one already finished', async () => {
			const statfsSync = setFreeSpace(FILE_SIZE * 1.5);
			const { downloadedFiles } = await download([link, 'https://www.mediafire.com/file/slow'], { concurrencyLimit: 1 });
			statfsSync.mockRestore();
			expect(downloadedFiles).toBe(2);
		});

		it('Should only start the downloads that fit together When there are several', async () => {
			const statfsSync = setFreeSpace(FILE_SIZE * 1.5);
			const otherLink = 'https://www.mediafire.com/file/slow';
			const { downloadedFiles, failedLinks } = await download([link, otherLink]);
			statfsSync.mockRestore();

			expect(downloadedFiles).toBe(1);
			expect(failedLinks.size).toBe(1);
		});
	});

	describe('Integrity', () => {
		const link = 'https://www.mediafire.com/file/pack';
		const filePath = () => path.join(output, 'pack.bin');

		// Answers each request with the next item of its list, and the remaining ones with the last item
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
					return Response.json({ response: { result: 'Success', file_info: { filename: 'pack.bin', hash, size: String(size) } } });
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
					const file = { filename: 'pack.bin', hash: getHash(contents[name]), size: String(contents[name].length) };
					return Response.json({ response: { result: 'Success', file_info: file } });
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
			const watch = watchBars((...changes) => updates.push(changes));
			await download([link], {}, watch);

			const statuses = updates.map(([first]) => first).filter((first) => typeof first === 'object' && first !== null && 'status' in first);
			expect(statuses).toEqual([{ status: 'checking' }, { status: 'connecting' }, {}, ...expected]);
		});

		it.each([
			['fails', new Error('timeout')],
			['has no hash', ''],
		])('Should keep the file as not verified When the API %s', async (_case, hash) => {
			const requests = mockServer({ hashes: [hash] });
			const { downloadedFiles, verifiedFiles, unverifiedFiles, failedLinks } = await download([link]);

			expect({ downloadedFiles, verifiedFiles, failed: failedLinks.size }).toEqual({ downloadedFiles: 1, verifiedFiles: 0, failed: 0 });
			expect([...unverifiedFiles]).toEqual([link]);
			expect(requests).toEqual({ api: 1, file: 1 });
			expect(fs.statSync(filePath()).size).toBe(FILE_SIZE);
		});

		it('Should not check the hash When the verification is disabled', async () => {
			const requests = mockServer({ hashes: [SHA256], bodies: [corrupted] });
			const { downloadedFiles, verifiedFiles, unverifiedFiles } = await download([link], { verify: false });

			expect({ downloadedFiles, verifiedFiles, unverified: unverifiedFiles.size }).toEqual({
				downloadedFiles: 1,
				verifiedFiles: 0,
				unverified: 0,
			});
			expect(requests).toEqual({ api: 1, file: 1 });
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
