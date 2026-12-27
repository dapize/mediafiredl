import Events from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { i18n } from '@i18n/i18n';

import packageJson from '../../../package.json' with { type: 'json' };
import { download } from './download';
import type { IDownloaderResult } from './services/Downloader';

const mocks = vi.hoisted((): { partialPaths: string[]; events: string[]; downloader?: Events } => ({ partialPaths: [], events: [] }));

vi.mock('./services/Downloader', () => ({
	Downloader: class extends Events {
		constructor() {
			super();
			mocks.downloader = this;
		}
		addLinks() {}
		startProcessing() {
			mocks.events.push('started');
		}
		stopProgress() {}
		savePartialFiles() {
			mocks.events.push('saved');
		}
		getPartialPaths() {
			return mocks.partialPaths;
		}
	},
}));

describe('download', () => {
	const file = 'https://www.mediafire.com/file/one/one.rar/file';
	const folder = 'https://www.mediafire.com/folder/abc123/Pack';
	const partialPath = '/downloads/one.rar.mfdl';
	const options = { output: './', maxDownloads: '2', connections: '4', details: false, bufferSize: '64', verify: true };
	const repeat = i18n.__('hints.repeat');
	const resume = i18n.__('hints.continue');
	let temporalFolder: string;
	let cancel: () => void;

	const getHint = () => {
		const texts = vi.mocked(console.log).mock.calls.map(([text]) => String(text));
		return [repeat, resume].find((hint) => texts.some((text) => text.includes(hint)));
	};

	beforeEach(() => {
		temporalFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'mediafiredl-'));
		mocks.partialPaths = [];
		mocks.events = [];
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.spyOn(process, 'exit').mockImplementation((() => {}) as typeof process.exit);
		vi.spyOn(process, 'once').mockImplementation((_event, listener) => {
			cancel = listener as () => void;
			return process;
		});
	});

	afterEach(() => {
		vi.restoreAllMocks();
		fs.rmSync(temporalFolder, { recursive: true, force: true });
	});

	it.each([
		['a file', [file], [], undefined],
		['a file with a partial file', [file], [partialPath], resume],
		['a partial file in a directory called folder', ['/folder/one.rar.mfdl 500K'], [partialPath], resume],
		['a folder', [folder], [], repeat],
		['a folder with a partial file', [`${folder} 500K`], [partialPath], repeat],
		['several links', [file, file], [], repeat],
	])('Should choose the hint according to the request When it cancels %s', async (_case, links, partialPaths, expected) => {
		mocks.partialPaths = partialPaths;
		await download(links, options);
		cancel();
		expect(getHint()).toBe(expected);
	});

	it.each(['20', '17', '0', '-1', 'abc'])('Should not start any download When the number of connections is %s', async (connections) => {
		await download([file], { ...options, connections });
		const message = i18n.__('errors.invalidConnections', { value: connections, max: '16' });
		expect(vi.mocked(console.error).mock.calls.flat().join()).toContain(message);
		expect(process.exit).toHaveBeenCalledWith(1);
		expect(mocks.events).toEqual([]);
	});

	it.each(['1', '4', '16'])('Should start the downloads When the number of connections is %s', async (connections) => {
		await download([file], { ...options, connections });
		expect(mocks.events).toEqual(['started']);
	});

	it('Should save the downloads before exiting When it is cancelled', async () => {
		vi.mocked(process.exit).mockImplementation((() => mocks.events.push('exit')) as unknown as typeof process.exit);
		await download([file], options);
		cancel();
		expect(mocks.events).toEqual(['started', 'saved', 'exit']);
	});

	it('Should suggest the same command When it cancels a list with a single link', async () => {
		const inputFile = path.join(temporalFolder, 'list.txt');
		fs.writeFileSync(inputFile, file);
		await download([], { ...options, inputFile });
		cancel();
		expect(getHint()).toBe(repeat);
	});

	it('Should not suggest anything When it cancels the inspection of a folder', async () => {
		await download([folder], { ...options, inspect: true });
		cancel();
		expect(getHint()).toBeUndefined();
	});

	const complete = (changes: Partial<IDownloaderResult>) => {
		const result: IDownloaderResult = {
			downloadedFiles: 0,
			verifiedFiles: 0,
			unverifiedFiles: new Set(),
			skippedFiles: 0,
			invalidLinks: new Set(),
			failedLinks: new Map(),
			partialPaths: [],
			convertedFiles: new Map(),
			...changes,
		};
		mocks.downloader?.emit('completed', result);
	};

	it.each([
		[[], undefined],
		[[partialPath], repeat],
	])('Should suggest a command only if there are partial files When the downloads fail with %j', async (partialPaths, expected) => {
		await download([folder], options);
		complete({ failedLinks: new Map([[file, 'error']]), partialPaths });
		expect(getHint()).toBe(expected);
	});

	it.each([
		[1, 'one'],
		[3, 'other'],
	] as const)(
		'Should tell that they were adapted to this version When there are %i partial files of a previous one',
		async (count, form) => {
			await download([folder], options);
			complete({ downloadedFiles: count, verifiedFiles: count, convertedFiles: new Map([['0.8.0', count]]) });
			const text = i18n
				.__(`convertedFiles.${form}`, { version: '0.8.0', currentVersion: packageJson.version })
				.replace('%s', String(count));
			expect(vi.mocked(console.log).mock.calls.filter(([line]) => String(line).includes(text))).toHaveLength(1);
		},
	);
});
