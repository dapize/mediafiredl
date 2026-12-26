import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { type PassThrough, Writable } from 'node:stream';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { i18n } from '@i18n/i18n';

import type { IFileHash } from '../../helpers/parseFileInfo';
import { headerSize, serializeHeader } from '../../helpers/partialFormat';
import { ProgressBar } from '../../ui/ProgressBar';
import type { ByteRange } from '../../utils/byteRanges';
import type { IFileMetadata } from '../FileLink';
import { PartialFile } from '../PartialFile';
import { SpeedLimiter } from '../SpeedLimiter';
import { FileTransfer } from './FileTransfer';
import type { IFileTransferConfig } from './FileTransfer.types';

const content = randomBytes(200_000);
const link = 'https://www.mediafire.com/file/yk4df25tarcjvd7/pack.bin/file';
const getHash = (data: Uint8Array): IFileHash => ({ algorithm: 'sha256', value: createHash('sha256').update(data).digest('hex') });

type Handler = (response: ServerResponse, data: Buffer, request: IncomingMessage) => void;

describe('FileTransfer', () => {
	let folder: string;
	let server: http.Server;
	let baseUrl: string;
	let ranges: (string | undefined)[];
	let served: Buffer;
	let handlers: Handler[];
	let statuses: (string | undefined)[];
	// Requests that the direct link admits before it expires
	let expiresAfter: number;
	// Whether there are already too many connections to the file
	let isRejected: () => boolean;
	let rejections: number;

	const sendAll: Handler = (response, data) => response.end(data);
	const cutAfter =
		(length: number): Handler =>
		(response, data) => {
			response.write(data.subarray(0, length), () => setTimeout(() => response.destroy(), 5));
		};
	const stallAfter =
		(length: number): Handler =>
		(response, data) => {
			response.write(data.subarray(0, length));
		};
	const refuse: Handler = (response) => response.destroy();
	const startRange = `bytes=0-${headerSize - 1}`;
	// Ranges without their order of arrival, which varies between simultaneous requests
	const getSortedRanges = () => [...ranges].sort();

	beforeEach(async () => {
		folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mediafiredl-'));
		ranges = [];
		handlers = [];
		statuses = [];
		served = content;
		expiresAfter = Number.POSITIVE_INFINITY;
		isRejected = () => false;
		rejections = 0;
		server = http.createServer((request, response) => {
			if (request.url === '/expired') {
				response.writeHead(302, { Location: '/download_repair.php' }).end();
				return;
			}
			if (request.url === '/download_repair.php') {
				response.writeHead(200, { 'Content-Type': 'text/html' }).end('<html></html>');
				return;
			}
			if (request.url === '/missing') {
				ranges.push(request.headers.range);
				response.writeHead(404).end();
				return;
			}
			if (request.url === '/file' && ranges.length >= expiresAfter) {
				response.writeHead(302, { Location: '/download_repair.php' }).end();
				return;
			}
			if (isRejected()) {
				rejections += 1;
				response.writeHead(429).end('too many requests');
				return;
			}
			const { range } = request.headers;
			ranges.push(range);
			const [start, end] = range ? range.slice('bytes='.length).split('-').map(Number) : [0, 0];
			if (range && start >= served.length) {
				response.writeHead(416, { 'Content-Range': `bytes */${served.length}` }).end();
				return;
			}
			const data = served.subarray(start, end ? end + 1 : served.length);
			response.writeHead(range ? 206 : 200, {
				...(request.url === '/unknown-size' ? {} : { 'Content-Length': data.length }),
				...(range ? { 'Content-Range': `bytes ${start}-${start + data.length - 1}/${served.length}` } : {}),
			});
			const handler = handlers.shift() ?? sendAll;
			handler(response, data, request);
		});
		await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
		baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	});

	afterEach(() => {
		server.closeAllConnections();
		server.close();
		fs.rmSync(folder, { recursive: true, force: true });
	});

	const filePath = () => path.join(folder, 'pack.bin');
	const partialPath = () => `${filePath()}.mfdl`;
	const getMetadata = (changes: Partial<IFileMetadata> = {}): IFileMetadata => ({
		url: `${baseUrl}/file`,
		fileName: 'pack.bin',
		size: served.length,
		hash: getHash(served),
		...changes,
	});

	const createTransfer = (config: Partial<IFileTransferConfig> = {}) => {
		const progressBar = new ProgressBar({}).addFile('pack.bin', served.length);
		vi.spyOn(progressBar, 'setStatus').mockImplementation((status) => statuses.push(status));
		return new FileTransfer({
			link,
			filePath: filePath(),
			metadata: getMetadata(),
			partialFile: null,
			progressBar,
			headers: { 'User-Agent': 'test' },
			connections: 1,
			bufferSize: 1,
			speedLimiter: new SpeedLimiter(0),
			retryDelay: 1,
			stallTimeout: 100,
			getMetadata: async () => getMetadata(),
			...config,
		});
	};

	const createPartial = (downloaded: number, data: Buffer = content, metadata: Partial<IFileMetadata> = {}): PartialFile => {
		const { url, ...file } = getMetadata({ size: data.length, hash: getHash(data), ...metadata });
		const partialMetadata = { ...file, link, directLink: url, quickKey: null, startedAt: '' };
		const header = serializeHeader(partialMetadata, downloaded ? [[headerSize, downloaded]] : []);
		fs.writeFileSync(partialPath(), Buffer.concat([header, data.subarray(headerSize, downloaded)]));
		return PartialFile.open(partialPath()) as PartialFile;
	};

	const expectFinished = (data: Buffer = content) => {
		expect(fs.readdirSync(folder)).toEqual(['pack.bin']);
		expect(fs.readFileSync(filePath()).equals(data)).toBe(true);
	};

	it.each([
		['is bigger than the header', content],
		['has the size of the header', content.subarray(0, headerSize)],
		['is smaller than the header', content.subarray(0, 249)],
		['is empty', Buffer.alloc(0)],
	])('Should leave only the real file When it %s', async (_case, data) => {
		served = data;
		await createTransfer().run();
		expectFinished(data);
		expect(ranges).toEqual([undefined]);
		expect(statuses).toEqual(['connecting', undefined]);
	});

	it('Should use the exact size of the server When the page only has the rounded one', async () => {
		await createTransfer({ metadata: getMetadata({ size: 12, hash: null }) }).run();
		expectFinished();
	});

	it('Should save the whole file When the server does not send its size', async () => {
		await createTransfer({ metadata: getMetadata({ url: `${baseUrl}/unknown-size`, size: 0, hash: null }) }).run();
		expectFinished();
	});

	it('Should continue from the last received byte When the connection is lost', async () => {
		handlers = [cutAfter(90_000)];
		await createTransfer().run();
		expectFinished();
		expect(ranges).toEqual([undefined, 'bytes=90000-']);
		expect(statuses).toEqual(['connecting', undefined, 'reconnecting', 'resuming', undefined]);
	});

	it('Should show that it is connecting again When the connection is lost before receiving anything', async () => {
		handlers = [refuse];
		await createTransfer().run();
		expectFinished();
		expect(ranges).toEqual([undefined, undefined]);
		expect(statuses).toEqual(['connecting', 'reconnecting', 'connecting', undefined]);
	});

	it('Should continue the download When it is cut before the end of the header', async () => {
		handlers = [cutAfter(100), cutAfter(50)];
		await createTransfer().run();
		expectFinished();
		expect(ranges).toEqual([undefined, 'bytes=100-', 'bytes=150-']);
	});

	it('Should reconnect When the server stops sending data', async () => {
		handlers = [stallAfter(50_000)];
		await createTransfer().run();
		expectFinished();
		expect(ranges).toEqual([undefined, 'bytes=50000-']);
	});

	describe('Maximum speed', () => {
		it('Should not reconnect When the limit makes it wait longer than the timeout without data', async () => {
			// Sends the file in two parts, as cutting the connection has no effect once everything is received
			handlers = [
				(response, data) => {
					response.write(data.subarray(0, 150_000));
					setTimeout(() => response.end(data.subarray(150_000)), 200);
				},
			];
			const startTime = performance.now();
			await createTransfer({ speedLimiter: new SpeedLimiter(400_000) }).run();
			expectFinished();
			expect(performance.now() - startTime).toBeGreaterThan(350);
			expect(ranges).toEqual([undefined]);
			expect(statuses).toEqual(['connecting', undefined]);
		});

		it('Should continue the download When the connection is lost', async () => {
			handlers = [cutAfter(90_000)];
			await createTransfer({ speedLimiter: new SpeedLimiter(2_000_000) }).run();
			expectFinished();
			expect(ranges).toHaveLength(2);
			expect(statuses).toContain('reconnecting');
		});

		it('Should reconnect When the server stops sending data', async () => {
			handlers = [stallAfter(50_000)];
			await createTransfer({ speedLimiter: new SpeedLimiter(2_000_000) }).run();
			expectFinished();
			expect(ranges).toEqual([undefined, 'bytes=50000-']);
		});

		it('Should continue its partial file When it is halfway', async () => {
			await createTransfer({ partialFile: createPartial(100_000), speedLimiter: new SpeedLimiter(2_000_000) }).run();
			expectFinished();
			expect(getSortedRanges()).toEqual([startRange, 'bytes=100000-']);
		});

		it('Should finish the file When each share is less than a byte', async () => {
			served = content.subarray(0, 20);
			const speedLimiter = new SpeedLimiter(0);
			vi.spyOn(speedLimiter, 'take').mockResolvedValue(0.4);
			await createTransfer({ speedLimiter }).run();
			expectFinished(served);
		});
	});

	it('Should finish the download When there are many cuts but it advances', async () => {
		handlers = Array.from({ length: 12 }, () => cutAfter(10_000));
		await createTransfer().run();
		expectFinished();
		expect(ranges).toHaveLength(13);
	});

	it('Should keep the partial file When it does not advance after five retries', async () => {
		handlers = [cutAfter(90_000), ...Array.from({ length: 5 }, () => refuse)];
		await expect(createTransfer().run()).rejects.toThrow(i18n.__('errors.connectionLost', { reason: '' }).slice(0, 10));

		expect(ranges).toHaveLength(6);
		expect(statuses.at(-1)).toBe('resuming');
		expect(fs.readdirSync(folder)).toEqual(['pack.bin.mfdl']);
		const partialFile = PartialFile.open(partialPath());
		expect(partialFile?.downloaded).toBe(90_000);
		expect(partialFile?.metadata).toMatchObject({ link, quickKey: 'yk4df25tarcjvd7', size: content.length, hash: getHash(content) });
	});

	it('Should save what is still in RAM When the connection is lost and the disk is slow', async () => {
		handlers = [cutAfter(150_000), ...Array.from({ length: 5 }, () => refuse)];
		const partialFile = createPartial(0);
		const createWriteStream = partialFile.createWriteStream.bind(partialFile);
		vi.spyOn(partialFile, 'createWriteStream').mockImplementation((position) => {
			const stream = createWriteStream(position);
			const write = stream._write.bind(stream);
			stream._write = (chunk, encoding, callback) => setTimeout(() => write(chunk, encoding, callback), 30);
			stream._writev = undefined;
			return stream;
		});
		await expect(createTransfer({ partialFile }).run()).rejects.toThrow();
		expect(PartialFile.open(partialPath())?.downloaded).toBe(150_000);
	});

	it('Should not leave a partial file When nothing was received', async () => {
		handlers = Array.from({ length: 6 }, () => refuse);
		await expect(createTransfer().run()).rejects.toThrow();
		expect(fs.readdirSync(folder)).toEqual([]);
	});

	it('Should keep the partial file without retrying When the disk fails', async () => {
		const partialFile = createPartial(50_000);
		vi.spyOn(partialFile, 'createWriteStream').mockImplementation(
			() => new Writable({ write: (_chunk, _encoding, callback) => callback(new Error('ENOSPC')) }) as fs.WriteStream,
		);
		await expect(createTransfer({ partialFile }).run()).rejects.toThrow('ENOSPC');
		expect(ranges).toHaveLength(2);
		expect(PartialFile.open(partialPath())?.downloaded).toBe(50_000);
	});

	it('Should show that it is checking the file When the hash takes longer than the download', async () => {
		const partialFile = createPartial(0);
		const read = partialFile.read.bind(partialFile);
		vi.spyOn(partialFile, 'read').mockImplementationOnce(async (...args) => {
			await new Promise((resolve) => setTimeout(resolve, 700));
			return await read(...args);
		});
		await createTransfer({ partialFile }).run();
		expectFinished();
		expect(statuses).toEqual(['connecting', undefined, 'checking']);
	});

	it('Should not replace a file When the final path is another one', async () => {
		const partialFile = createPartial(100_000);
		fs.writeFileSync(filePath(), 'mine');
		await createTransfer({ partialFile, filePath: path.join(folder, 'pack (1).bin') }).run();
		expect(fs.readdirSync(folder).sort()).toEqual(['pack (1).bin', 'pack.bin']);
		expect(fs.readFileSync(filePath(), 'utf8')).toBe('mine');
	});

	describe('Partial file', () => {
		const watchBar = () => {
			const progressBar = new ProgressBar({}).addFile('pack.bin', content.length);
			const events: unknown[] = [];
			vi.spyOn(progressBar, 'setStatus').mockImplementation((status) => events.push(status));
			vi.spyOn(progressBar, 'restart').mockImplementation((_size, start) => events.push(start));
			return { progressBar, events };
		};

		it.each([
			['is halfway', 100_000, [startRange, 'bytes=100000-']],
			['has all the bytes', content.length, [startRange]],
			['only has the header', 0, [undefined]],
		])('Should finish the file When it %s', async (_case, downloaded, expectedRanges) => {
			await createTransfer({ partialFile: createPartial(downloaded) }).run();
			expectFinished();
			expect(getSortedRanges()).toEqual(expectedRanges);
		});

		it('Should request its start and the bytes left at the same time When it is halfway', async () => {
			const bothRequested = Promise.withResolvers<void>();
			const waitForBoth: Handler = async (response, data) => {
				if (ranges.length === 2) bothRequested.resolve();
				await bothRequested.promise;
				response.end(data);
			};
			handlers = [waitForBoth, waitForBoth];
			await createTransfer({ partialFile: createPartial(100_000) }).run();
			expectFinished();
			expect(ranges).toHaveLength(2);
		});

		it('Should not request the bytes left again When only the connection of the start is lost', async () => {
			const answer: Handler = (response, data, request) => {
				return request.headers.range === startRange ? cutAfter(1000)(response, data, request) : sendAll(response, data, request);
			};
			handlers = [answer, answer];
			await createTransfer({ partialFile: createPartial(100_000) }).run();
			expectFinished();
			expect(getSortedRanges()).toEqual([startRange, `bytes=1000-${headerSize - 1}`, 'bytes=100000-']);
		});

		it.each([
			['resuming', 'is halfway', 100_000, ['resuming', 100_000, undefined, 'received']],
			['connecting', 'only has the header', 0, ['connecting', 0, undefined, 'received']],
		])('Should only show that it is %s until the server sends the file When it %s', async (_status, _case, downloaded, expected) => {
			const { progressBar, events } = watchBar();
			vi.spyOn(progressBar, 'update').mockImplementationOnce(() => events.push('received'));
			await createTransfer({ partialFile: createPartial(downloaded), progressBar }).run();
			expect(events).toEqual(expected);
		});

		it('Should only check the size When there is no hash', async () => {
			const partialFile = createPartial(100_000, content, { hash: null });
			await createTransfer({ partialFile, metadata: getMetadata({ hash: null }) }).run();
			expectFinished();
		});

		it('Should request a new direct link When the saved one is expired', async () => {
			const partialFile = createPartial(100_000);
			const renew = vi.fn(async () => getMetadata());
			const metadata = getMetadata({ url: `${baseUrl}/expired` });
			await createTransfer({ partialFile, metadata, getMetadata: renew }).run();
			expectFinished();
			expect(renew).toHaveBeenCalledTimes(1);
			expect(partialFile.metadata.directLink).toBe(`${baseUrl}/file`);
		});

		it('Should be kept When the link is no longer available', async () => {
			const partialFile = createPartial(100_000);
			const transfer = createTransfer({ partialFile, metadata: getMetadata({ url: `${baseUrl}/expired` }), getMetadata: async () => null });
			await expect(transfer.run()).rejects.toThrow(i18n.__('errors.linkUnavailable'));
			expect(PartialFile.open(partialPath())?.downloaded).toBe(100_000);
		});

		it('Should be kept without retrying When the server rejects the new link', async () => {
			const partialFile = createPartial(100_000);
			const metadata = getMetadata({ url: `${baseUrl}/missing` });
			await expect(createTransfer({ partialFile, metadata, getMetadata: async () => metadata }).run()).rejects.toThrow('404');
			expect(getSortedRanges()).toEqual([startRange, startRange, 'bytes=100000-', 'bytes=100000-']);
			expect(PartialFile.open(partialPath())?.downloaded).toBe(100_000);
		});

		it('Should start over When the file has another hash on MediaFire', async () => {
			const partialFile = createPartial(100_000, randomBytes(150_000));
			await createTransfer({ partialFile }).run();
			expectFinished();
			expect(ranges).toEqual([undefined]);
			expect(statuses).toEqual(['changed']);
		});

		it('Should show the new version from zero, without the previous progress, When the file has another hash on MediaFire', async () => {
			const { progressBar, events } = watchBar();
			await createTransfer({ partialFile: createPartial(100_000, randomBytes(150_000)), progressBar }).run();
			expect(events).toEqual([0, 'changed', 0]);
		});

		it('Should not show that it is connecting during the download When it starts over and the connection is lost', async () => {
			handlers = [refuse];
			await createTransfer({ partialFile: createPartial(100_000, randomBytes(150_000)) }).run();
			expectFinished();
			expect(statuses).toEqual(['changed', 'reconnecting', 'connecting', undefined]);
		});

		it('Should start over When the hash changed and the saved link is expired', async () => {
			const previousContent = randomBytes(150_000);
			const partialFile = createPartial(100_000, previousContent);
			const metadata = getMetadata({ url: `${baseUrl}/expired`, hash: getHash(previousContent) });
			await createTransfer({ partialFile, metadata }).run();
			expectFinished();
			expect(statuses).toEqual(['resuming', 'changed']);
		});

		it('Should start over When there is no hash but the size changed', async () => {
			const partialFile = createPartial(100_000, randomBytes(150_000), { hash: null });
			await createTransfer({ partialFile, metadata: getMetadata({ hash: null }) }).run();
			expectFinished();
			expect(statuses).toEqual(['resuming', 'changed']);
		});

		it('Should start over When there is no hash and the file is now smaller than the saved bytes', async () => {
			const partialFile = createPartial(100_000, content, { hash: null });
			served = randomBytes(50_000);
			await createTransfer({ partialFile, metadata: getMetadata({ hash: null }) }).run();
			expectFinished(served);
			expect(statuses).toEqual(['resuming', 'changed']);
		});

		it('Should download the file again When the saved bytes are damaged', async () => {
			const damaged = Buffer.from(content);
			damaged.fill(0, 50_000, 60_000);
			const partialFile = createPartial(100_000, damaged, { hash: getHash(content) });
			await createTransfer({ partialFile }).run();
			expectFinished();
			expect(getSortedRanges()).toEqual([startRange, 'bytes=100000-', undefined]);
			expect(statuses).toEqual(['resuming', undefined, 'retrying']);
		});
	});

	describe('Several connections', () => {
		const blockSize = 30_000;
		const blockRanges = [
			'bytes=0-29999',
			'bytes=30000-59999',
			'bytes=60000-89999',
			'bytes=90000-119999',
			'bytes=120000-149999',
			'bytes=150000-179999',
			'bytes=180000-',
		];
		const isFirstBlock = (request: IncomingMessage) => request.headers.range?.startsWith('bytes=0-');

		const createSeveral = (config: Partial<IFileTransferConfig> = {}) => createTransfer({ connections: 4, blockSize, ...config });

		// Answers all the requests of a test, in contrast to the handlers, which are for a single one
		const answerAll = (handler: Handler) => {
			handlers = Array(100).fill(handler);
		};

		// Partial file with gaps, as the ones left by several connections
		const createPartialWithGaps = (received: ByteRange[]): PartialFile => {
			const { url, ...file } = getMetadata();
			const header = serializeHeader({ ...file, link, directLink: url, quickKey: null, startedAt: '' }, received);
			const data = Buffer.alloc(content.length);
			for (const [start, end] of received) content.copy(data, start, start, end);
			fs.writeFileSync(partialPath(), Buffer.concat([header, data.subarray(headerSize)]));
			return PartialFile.open(partialPath()) as PartialFile;
		};

		const watchSimultaneous = (delay = 5) => {
			const counts = { active: 0, max: 0 };
			answerAll((response, data) => {
				counts.active += 1;
				counts.max = Math.max(counts.max, counts.active);
				response.once('close', () => {
					counts.active -= 1;
				});
				setTimeout(() => response.end(data), delay);
			});
			return counts;
		};

		it('Should request each block once and in order When there are more than connections', async () => {
			const counts = watchSimultaneous();
			await createSeveral().run();
			expectFinished();
			expect(ranges.slice(0, 4).sort()).toEqual(blockRanges.slice(0, 4).sort());
			expect(getSortedRanges()).toEqual([...blockRanges].sort());
			expect(counts.max).toBe(4);
			expect(statuses).toEqual(['connecting', undefined]);
		});

		it.each([
			['has a single block', content.subarray(0, blockSize), [undefined]],
			['has two blocks', content.subarray(0, 50_000), ['bytes=0-29999', 'bytes=30000-']],
			['is empty', Buffer.alloc(0), [undefined]],
		])('Should only use the connections with a block When the file %s', async (_case, data, expected) => {
			served = data;
			await createSeveral().run();
			expectFinished(data);
			expect(getSortedRanges()).toEqual(expected);
		});

		it('Should finish the file When the first block is the last one to arrive', async () => {
			const othersFinished = Promise.withResolvers<void>();
			let finished = 0;
			answerAll(async (response, data, request) => {
				if (isFirstBlock(request)) await othersFinished.promise;
				response.end(data, () => {
					finished += 1;
					if (finished === blockRanges.length - 1) othersFinished.resolve();
				});
			});
			await createSeveral({ stallTimeout: 5000 }).run();
			expectFinished();
		});

		it('Should show the progress of all of them without exceeding the size', async () => {
			const progressBar = new ProgressBar({}).addFile('pack.bin', content.length);
			const update = vi.spyOn(progressBar, 'update').mockImplementation(() => {});
			await createSeveral({ progressBar }).run();
			const values = update.mock.calls.map(([value]) => value);
			expect(values).toEqual([...values].sort((first, second) => first - second));
			expect(values.at(-1)).toBe(content.length);
		});

		it('Should show the whole size, without counting its start twice, When a partial file finishes', async () => {
			const progressBar = new ProgressBar({}).addFile('pack.bin', content.length);
			const update = vi.spyOn(progressBar, 'update').mockImplementation(() => {});
			await createSeveral({ partialFile: createPartial(100_000), progressBar }).run();
			expect(Math.max(...update.mock.calls.map(([value]) => value))).toBe(content.length);
		});

		it('Should not write the previous progress to the new file When it starts over', async () => {
			const partialFile = createPartial(100_000, content, { hash: null });
			const saveNow = vi.spyOn(partialFile, 'saveNow');
			served = randomBytes(170_000);
			await createSeveral({ partialFile, metadata: getMetadata({ hash: null }) }).run();
			partialFile.saveNow();
			expect(saveNow).toHaveBeenCalledOnce();
			expectFinished(served);
		});

		it('Should continue only the block of the lost connection When the others are receiving', async () => {
			answerAll((response, data, request) => {
				if (isFirstBlock(request)) return cutAfter(10_000)(response, data, request);
				setTimeout(() => response.end(data), 50);
			});
			await createSeveral().run();
			expectFinished();
			expect(getSortedRanges()).toEqual([...blockRanges, 'bytes=10000-29999'].sort());
			expect(statuses).toEqual(['connecting', undefined]);
		});

		it('Should show that it is reconnecting When all of them are lost', async () => {
			handlers = Array.from({ length: 4 }, () => cutAfter(10_000));
			await createSeveral({ retryDelay: 30 }).run();
			expectFinished();
			expect(new Set(statuses)).toEqual(new Set(['connecting', undefined, 'reconnecting', 'resuming']));
			expect(statuses.at(-1)).toBeUndefined();
		});

		it('Should not give up a block that keeps failing When the others advance', async () => {
			let failures = 0;
			answerAll((response, data, request) => {
				if (isFirstBlock(request) && failures < 10) {
					failures += 1;
					return refuse(response, data, request);
				}
				for (let part = 0; part < 10; part++) setTimeout(() => response.write(data.subarray(part * 3000, (part + 1) * 3000)), part * 20);
				setTimeout(() => response.end(), 200);
			});
			await createSeveral().run();
			expectFinished();
			expect(failures).toBe(10);
		});

		it('Should keep what all of them received When the server stops answering', async () => {
			handlers = [...Array.from({ length: 4 }, () => cutAfter(10_000)), ...Array(100).fill(refuse)];
			await expect(createSeveral().run()).rejects.toThrow();
			const partialFile = PartialFile.open(partialPath()) as PartialFile;
			expect(partialFile.received).toEqual([
				[headerSize, 10_000],
				[30_000, 40_000],
				[60_000, 70_000],
				[90_000, 100_000],
			]);

			handlers = [];
			ranges = [];
			await createSeveral({ partialFile }).run();
			expectFinished();
			expect(getSortedRanges()).toEqual(
				[
					startRange,
					'bytes=10000-29999',
					'bytes=40000-59999',
					'bytes=70000-89999',
					'bytes=100000-119999',
					'bytes=120000-149999',
					'bytes=150000-179999',
					'bytes=180000-',
				].sort(),
			);
		});

		it('Should request the gaps one by one When the partial file continues with a single connection', async () => {
			const counts = watchSimultaneous();
			const partialFile = createPartialWithGaps([
				[headerSize, 50_000],
				[90_000, 100_000],
				[150_000, 160_000],
			]);
			await createTransfer({ partialFile, connections: 1, blockSize }).run();
			expectFinished();
			expect(getSortedRanges()).toEqual([startRange, 'bytes=50000-89999', 'bytes=100000-149999', 'bytes=160000-'].sort());
			// The additional one is for the start of the file
			expect(counts.max).toBe(2);
		});

		it('Should request the first block from its beginning When the partial file does not have it', async () => {
			await createSeveral({ partialFile: createPartialWithGaps([[30_000, 200_000]]) }).run();
			expectFinished();
			expect(ranges).toEqual(['bytes=0-29999']);
		});

		it('Should stop all of them and keep what they wrote When the disk fails', async () => {
			const partialFile = createPartial(0);
			const createWriteStream = partialFile.createWriteStream.bind(partialFile);
			vi.spyOn(partialFile, 'createWriteStream').mockImplementation((position) => {
				if (position !== 60_000) return createWriteStream(position);
				return new Writable({ write: (_chunk, _encoding, callback) => callback(new Error('ENOSPC')) }) as fs.WriteStream;
			});
			answerAll((response, data, request) => {
				if (request.headers.range === blockRanges[2]) setTimeout(() => response.end(data), 30);
				else response.write(data.subarray(0, 10_000));
			});
			await expect(createSeveral({ partialFile, stallTimeout: 5000 }).run()).rejects.toThrow('ENOSPC');
			expect(ranges).toHaveLength(4);
			expect(PartialFile.open(partialPath())?.received).toEqual([
				[headerSize, 10_000],
				[30_000, 40_000],
				[90_000, 100_000],
			]);
		});

		it('Should keep the reason and what the others wrote When the write to the disk fails', async () => {
			const partialFile = createPartial(0);
			const createWriteStream = partialFile.createWriteStream.bind(partialFile);
			vi.spyOn(partialFile, 'createWriteStream').mockImplementation((position) => {
				const stream = createWriteStream(position);
				if (position === 60_000) stream._write = (_chunk, _encoding, callback) => callback(new Error('ENOSPC'));
				return stream;
			});
			answerAll((response, data, request) => {
				if (request.headers.range === blockRanges[2]) setTimeout(() => response.end(data), 30);
				else response.write(data.subarray(0, 10_000));
			});
			await expect(createSeveral({ partialFile, stallTimeout: 5000 }).run()).rejects.toThrow('ENOSPC');
			expect(PartialFile.open(partialPath())?.received).toEqual([
				[headerSize, 10_000],
				[30_000, 40_000],
				[90_000, 100_000],
			]);
		});

		it('Should renew the direct link once When it is expired for all of them', async () => {
			const renew = vi.fn(async () => {
				await new Promise((resolve) => setTimeout(resolve, 20));
				return getMetadata();
			});
			await createSeveral({ metadata: getMetadata({ url: `${baseUrl}/expired` }), getMetadata: renew }).run();
			expectFinished();
			expect(renew).toHaveBeenCalledTimes(1);
			expect(getSortedRanges()).toEqual([...blockRanges].sort());
		});

		it('Should renew the direct link once When it expires during the download', async () => {
			expiresAfter = 5;
			const renew = vi.fn(async () => {
				expiresAfter = Number.POSITIVE_INFINITY;
				await new Promise((resolve) => setTimeout(resolve, 20));
				return getMetadata({ url: `${baseUrl}/renewed` });
			});
			await createSeveral({ getMetadata: renew }).run();
			expectFinished();
			expect(renew).toHaveBeenCalledTimes(1);
			expect(getSortedRanges()).toEqual([...blockRanges].sort());
		});

		it('Should stop all of them and start over with its size When the file changes during the download', async () => {
			const newContent = randomBytes(170_000);
			answerAll((response, data, request) => {
				// Changes the file while the other connections are receiving
				if (served === content && request.headers.range === blockRanges[4]) served = newContent;
				if (served === content && !isFirstBlock(request)) response.write(data.subarray(0, 5000));
				else response.end(data);
			});
			const metadata = getMetadata({ hash: null });
			await createSeveral({ metadata, stallTimeout: 5000 }).run();
			expectFinished(newContent);
			expect(statuses).toEqual(['connecting', undefined, 'changed']);
		});

		it('Should start over When its direct link expires and the file has another hash', async () => {
			const newContent = randomBytes(170_000);
			expiresAfter = 5;
			const renew = async () => {
				expiresAfter = Number.POSITIVE_INFINITY;
				served = newContent;
				return getMetadata();
			};
			await createSeveral({ getMetadata: renew }).run();
			expectFinished(newContent);
			expect(statuses).toEqual(['connecting', undefined, 'changed']);
		});

		it('Should have saved only what is on the disk When the program is killed', async () => {
			answerAll((response, data) => response.write(data.subarray(0, 10_000)));
			const config = {
				link,
				filePath: filePath(),
				metadata: getMetadata(),
				partialFile: null,
				headers: {},
				connections: 4,
				blockSize,
				bufferSize: 1,
			};
			const script = `
				import { FileTransfer } from ${JSON.stringify(path.join(import.meta.dirname, 'index.ts'))};
				import { SpeedLimiter } from ${JSON.stringify(path.join(import.meta.dirname, '..', 'SpeedLimiter', 'index.ts'))};
				const progressBar = { completed() {}, update() {}, restart() {}, setFileName() {}, setStatus() {}, finish() {} };
				new FileTransfer({ ...${JSON.stringify(config)}, progressBar, speedLimiter: new SpeedLimiter(0) }).run();
			`;
			const program = spawn(process.execPath, ['-e', script], { stdio: 'ignore' });
			const closed = once(program, 'close');
			await vi.waitUntil(() => PartialFile.open(partialPath())?.received.length === 4, { timeout: 4000 });
			program.kill('SIGKILL');
			await closed;

			const partialFile = PartialFile.open(partialPath()) as PartialFile;
			const saved = fs.readFileSync(partialPath());
			for (const [start, end] of partialFile.received) {
				expect(saved.subarray(start, end).equals(content.subarray(start, end))).toBe(true);
			}
			handlers = [];
			await createSeveral({ partialFile }).run();
			expectFinished();
		});

		it('Should respect the maximum speed When all of them are receiving', async () => {
			const startTime = performance.now();
			await createSeveral({ speedLimiter: new SpeedLimiter(400_000) }).run();
			expectFinished();
			// Half a second for the file, except for the first share
			expect(performance.now() - startTime).toBeGreaterThan(350);
			expect(getSortedRanges()).toEqual([...blockRanges].sort());
		});

		it('Should stop at once When one of them fails and the others are waiting because of the speed', async () => {
			const partialFile = createPartial(0);
			const createWriteStream = partialFile.createWriteStream.bind(partialFile);
			vi.spyOn(partialFile, 'createWriteStream').mockImplementation((position) => {
				if (position) return createWriteStream(position);
				return new Writable({ write: (_chunk, _encoding, callback) => callback(new Error('ENOSPC')) }) as fs.WriteStream;
			});
			const startTime = performance.now();
			// Ten seconds for the file
			await expect(createSeveral({ partialFile, speedLimiter: new SpeedLimiter(20_000) }).run()).rejects.toThrow('ENOSPC');
			expect(performance.now() - startTime).toBeLessThan(2000);
		});

		it('Should share the memory of the download among all of them', async () => {
			const partialFile = createPartial(0);
			const sizes: number[] = [];
			const createWriteStream = partialFile.createWriteStream.bind(partialFile);
			vi.spyOn(partialFile, 'createWriteStream').mockImplementation((position) => {
				const stream = createWriteStream(position);
				stream.once('pipe', (buffer: PassThrough) => sizes.push(buffer.writableHighWaterMark));
				return stream;
			});
			await createSeveral({ partialFile, bufferSize: 8 }).run();
			expect(new Set(sizes)).toEqual(new Set([2 * 1024 ** 2]));
		});

		describe('Limit of connections of MediaFire', () => {
			let admitted: number;
			let active: number;
			let maxActive: number;

			beforeEach(() => {
				active = 0;
				maxActive = 0;
				isRejected = () => active >= admitted;
				answerAll((response, data) => {
					active += 1;
					maxActive = Math.max(maxActive, active);
					response.once('close', () => {
						active -= 1;
					});
					setTimeout(() => response.end(data), 10);
				});
			});

			it.each([1, 2, 3])('Should continue with less connections When it only admits %i', async (limit) => {
				admitted = limit;
				const renew = vi.fn(async () => getMetadata());
				await createSeveral({ getMetadata: renew }).run();
				expectFinished();
				expect(maxActive).toBe(limit);
				expect(rejections).toBe(4 - limit);
				expect(renew).not.toHaveBeenCalled();
				expect(statuses).toEqual(['connecting', undefined]);
			});

			it('Should receive the start of the file When its additional connection is rejected', async () => {
				admitted = 1;
				await createSeveral({ partialFile: createPartial(100_000) }).run();
				expectFinished();
			});

			it('Should wait and retry the last one When it does not admit any', async () => {
				admitted = 0;
				const transfer = createSeveral({ retryDelay: 20 }).run();
				await vi.waitUntil(() => statuses.includes('reconnecting'));
				admitted = 1;
				await transfer;
				expectFinished();
				expect(maxActive).toBe(1);
			});

			it('Should fail and keep the partial file When it does not admit any after five retries', async () => {
				admitted = 0;
				await expect(createSeveral({ partialFile: createPartial(100_000) }).run()).rejects.toThrow('429');
				expect(PartialFile.open(partialPath())?.downloaded).toBe(100_000);
			});
		});

		describe('Connections without data at the end', () => {
			const stallOnce = (range: string) => {
				let isStalled = false;
				answerAll((response, data, request) => {
					if (request.headers.range !== range || isStalled) return response.end(data);
					isStalled = true;
					response.write(data.subarray(0, 10_000));
				});
			};

			it.each([
				['is the last block', blockRanges[6], 'bytes=190000-'],
				['is another block', blockRanges[1], 'bytes=40000-59999'],
			])('Should replace the connection and receive only what is left When it %s', async (_case, range, rest) => {
				stallOnce(range);
				const startTime = performance.now();
				await createSeveral({ stallTimeout: 5000, replaceTimeout: 50 }).run();
				expectFinished();
				expect(getSortedRanges()).toEqual([...blockRanges, rest].sort());
				expect(statuses).toEqual(['connecting', undefined]);
				expect(performance.now() - startTime).toBeLessThan(1000);
			});

			it('Should replace the connection When the file has a single block', async () => {
				handlers = [stallAfter(50_000)];
				await createSeveral({ blockSize: 300_000, stallTimeout: 5000, replaceTimeout: 50 }).run();
				expectFinished();
				expect(ranges).toEqual([undefined, 'bytes=50000-']);
				expect(statuses).toEqual(['connecting', undefined]);
			});

			it('Should wait the usual time When there are more blocks to take', async () => {
				answerAll((response, data, request) => {
					if (!isFirstBlock(request)) return setTimeout(() => response.end(data), 40);
					response.write(data.subarray(0, 10_000));
					setTimeout(() => response.end(data.subarray(10_000)), 120);
				});
				await createSeveral({ connections: 2, stallTimeout: 5000, replaceTimeout: 50 }).run();
				expectFinished();
				expect(getSortedRanges()).toEqual([...blockRanges].sort());
			});

			it('Should wait the usual time When there is a single connection', async () => {
				handlers = [stallAfter(50_000)];
				await createTransfer({ stallTimeout: 200, replaceTimeout: 10 }).run();
				expectFinished();
				expect(statuses).toContain('reconnecting');
			});

			it('Should wait the usual time When the new connection does not receive data either', async () => {
				handlers = [stallAfter(50_000), stallAfter(0), stallAfter(0)];
				const startTime = performance.now();
				await createSeveral({ blockSize: 300_000, stallTimeout: 150, replaceTimeout: 10 }).run();
				expectFinished();
				expect(performance.now() - startTime).toBeGreaterThan(300);
				expect(statuses).toContain('reconnecting');
			});
		});

		it('Should download the file again with all of them When its hash does not match', async () => {
			let isDamaged = true;
			answerAll((response, data, request) => {
				if (request.headers.range !== blockRanges[3] || !isDamaged) return response.end(data);
				isDamaged = false;
				response.end(Buffer.alloc(data.length));
			});
			await createSeveral().run();
			expectFinished();
			expect(ranges).toHaveLength(blockRanges.length * 2);
			expect(statuses).toEqual(['connecting', undefined, 'retrying']);
		});
	});
});
