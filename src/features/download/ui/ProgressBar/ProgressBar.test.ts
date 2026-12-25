import process from 'node:process';
import { stripVTControlCharacters } from 'node:util';

import type { Params } from 'cli-progress';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { i18n } from '@i18n/i18n';

import { ProgressBar } from './ProgressBar';
import type { FileStatus } from './ProgressBar.types';

const colors = vi.hoisted(() => ({ isEnabled: false }));

vi.mock('chalk', () => {
	const paint = (text: string) => (colors.isEnabled ? `\x1b[32m${text}\x1b[39m` : text);
	return { default: { white: paint, green: paint, red: paint, yellow: paint, magenta: paint, cyanBright: paint } };
});

// Lines of a terminal, including the ones pushed to its history when they do not fit in its rows
const createTerminal = (rows: number, columns: number) => {
	const lines = [''];
	let row = 0;
	let column = 0;
	const write = (text: string) => {
		for (const [token, count, action] of text.replaceAll('\x1b', '␛').matchAll(/␛\[\??(\d*)([A-Za-z])|\n|[^␛\n]+/g)) {
			if (action === 'A') {
				row = Math.max(0, lines.length - rows, row - Number(count));
			} else if (action === 'G') {
				column = 0;
			} else if (action === 'K' || action === 'J') {
				lines[row] = count === '2' ? '' : lines[row].slice(0, column);
				if (action === 'J') lines.fill('', row + 1);
			} else if (token === '\n') {
				row += 1;
				column = 0;
				if (row === lines.length) lines.push('');
			} else if (!action) {
				lines[row] = (lines[row].slice(0, column).padEnd(column) + token + lines[row].slice(column + token.length)).slice(0, columns);
				column = Math.min(columns, column + token.length);
			}
		}
	};
	return { lines, write };
};

const params: Params = {
	progress: 0.5,
	eta: 10,
	startTime: 0,
	stopTime: null,
	total: 100,
	value: 50,
	maxWidth: 80,
};

describe('ProgressBar', () => {
	it('Should format the file name correctly When a short or long file name is provided', () => {
		const progressBar = new ProgressBar({ details: false });

		const shortFileName = 'file.txt';
		const formattedShortFileName = progressBar['formatFileName'](shortFileName, 10);
		expect(formattedShortFileName).toBe('file.txt  ');

		const longFileName = 'a-very-long-file-name-that-exceeds-max-length.txt';
		const formattedLongFileName = progressBar['formatFileName'](longFileName, 10);
		expect(formattedLongFileName).toBe('a-very-lo…');
	});

	it('Should generate the progress bar correctly When different percentages and lengths are specified', () => {
		const progressBar = new ProgressBar({ details: false });

		const progressBar20 = progressBar['generateBar'](50, 20);
		expect(progressBar20).toBe('[##########----------]');

		const progressBar10 = progressBar['generateBar'](25, 10);
		expect(progressBar10).toBe('[###-------]');
	});

	it.each<[FileStatus, number]>([
		['checking', 0],
		['connecting', 0],
		['resuming', 99],
		['reconnecting', 99],
		['changed', 99],
		['retrying', 99],
		['verified', 100],
		['unverified', 100],
		['corrupted', 100],
		['failed', 99],
		['skipped', 100],
	])('Should fit in 80 columns When the status is %s', (status, percentage) => {
		const payload = {
			fileName: 'file.txt',
			elapsed: '00:00:10',
			percentage,
			value: '',
			total: '',
			speed: '[1000.00 MiB/s]',
			eta: '00:00:10',
			status,
		};
		const line = stripVTControlCharacters(new ProgressBar({})['formatBar']({}, params, payload));
		expect(line).toContain(i18n.__(`status.${status}`));
		expect(line.length).toBeLessThan(80);
	});

	it('Should format the progress bar correctly When details are disabled', () => {
		const progressBar = new ProgressBar({ details: false });

		const payload = {
			fileName: 'file.txt',
			elapsed: '00:10',
			percentage: 50,
			value: '500MB',
			total: '1GB',
			speed: '50MB/s',
			eta: '00:10',
		};

		const formattedBar = progressBar['formatBar']({}, params, payload);
		expect(formattedBar).toBe('file.txt                       [##########----------] 50% 50MB/s [ETA: 00:10]');
	});

	it('Should format the progress bar correctly When details are enabled', () => {
		const progressBar = new ProgressBar({ details: true });

		const payload = {
			fileName: 'file.txt',
			elapsed: '00:10',
			percentage: 75,
			value: '750MB',
			total: '1GB',
			speed: '75MB/s',
			eta: '00:05',
		};

		const formattedBar = progressBar['formatBar']({}, params, payload);
		expect(formattedBar).toBe('file.txt                       [###############-----] 75% (750MB / 1GB) 75MB/s [Elap: 00:10 | ETA: 00:05]');
	});

	describe('Status of the file', () => {
		const name = 'file.txt                      ';
		const payload = {
			fileName: 'file.txt',
			elapsed: '00:10',
			percentage: 100,
			value: '1GB',
			total: '1GB',
			speed: '[50MB/s]',
			eta: '00:00',
		};
		const format = (details: boolean, status: FileStatus, maxWidth: number) =>
			new ProgressBar({ details })['formatBar']({}, { ...params, maxWidth }, { ...payload, status, algorithm: 'sha256' });

		it.each<[FileStatus, string]>([
			['verified', '✔'],
			['unverified', '⚠'],
			['corrupted', '✖'],
		])('Should replace the ETA with the status When the file is %s', (status, icon) => {
			expect(format(false, status, 200)).toBe(`${name} [####################] 100% [50MB/s] ${icon} ${i18n.__(`status.${status}`)}`);
		});

		it('Should keep the ETA When the file is being downloaded again', () => {
			expect(format(false, 'retrying', 200)).toBe(
				`${name} [####################] 100% [50MB/s] [ETA: 00:00] ↻ ${i18n.__('status.retrying')}`,
			);
		});

		it('Should show the algorithm and the elapsed time When details are enabled', () => {
			expect(format(true, 'verified', 200)).toBe(
				`${name} [####################] 100% (1GB / 1GB) [50MB/s] [Elap: 00:10] ✔ ${i18n.__('status.verified')} (SHA256)`,
			);
		});

		it('Should remove the other information When the status does not fit in the terminal', () => {
			const status = `✔ ${i18n.__('status.verified')}`;

			expect(format(true, 'verified', 100)).toBe(`${name} [####################] 100% [Elap: 00:10] ${status} (SHA256)`);
			expect(format(false, 'verified', 73)).toBe(`${name} [####################] 100% ${status}`);
			expect(format(true, 'verified', 73)).toBe(`${name} [####################] 100% ${status}`);
		});
	});

	describe('Lines in the terminal', () => {
		const rows = 5;
		const columns = 120;
		const mebibyte = 1024 * 1024;
		const { isTTY, columns: realColumns } = process.stderr;
		const verified = `✔ ${i18n.__('status.verified')}`;
		let terminal: ReturnType<typeof createTerminal>;

		const getLines = () => terminal.lines.filter((line) => line).map((line) => line.replace(/ {2,}/g, ' '));

		const setTerminal = (isActive: boolean) => {
			process.stderr.isTTY = isActive;
			process.stderr.columns = columns;
		};

		beforeEach(() => {
			let time = 0;
			vi.spyOn(performance, 'now').mockImplementation(() => {
				time += 1000;
				return time;
			});
			terminal = createTerminal(rows, columns);
			vi.spyOn(process.stderr, 'write').mockImplementation((text) => {
				terminal.write(String(text));
				return true;
			});
			setTerminal(true);
		});

		afterEach(() => {
			vi.restoreAllMocks();
			process.stderr.isTTY = isTTY;
			process.stderr.columns = realColumns;
			colors.isEnabled = false;
		});

		it('Should keep one line per file When there are more files than rows', () => {
			const progressBar = new ProgressBar({});
			const names = Array.from({ length: rows * 3 }, (_, index) => `file-${index}.txt`);
			for (const name of names) {
				const bar = progressBar.addFile(name, mebibyte);
				bar.update(0);
				progressBar.multiBar.update();
				bar.completed();
				bar.setStatus('verified');
				bar.finish();
				progressBar.multiBar.update();
			}
			progressBar.stop();

			expect(getLines()).toEqual(names.map((name) => `${name} [####################] 100% [512.00 KiB/s] ${verified}`));
		});

		it('Should keep the data of a stalled bar When another file finishes', () => {
			const progressBar = new ProgressBar({});
			const [stalled, other] = ['stalled.txt', 'other.txt'].map((name) => progressBar.addFile(name, mebibyte));
			stalled.update(mebibyte / 2);
			stalled.setStatus('reconnecting');
			other.update(0);
			progressBar.multiBar.update();
			other.completed();
			other.setStatus('verified');
			other.finish();
			const lines = getLines();
			progressBar.stop();

			expect(lines).toEqual([
				`other.txt [####################] 100% [341.33 KiB/s] ${verified}`,
				`stalled.txt [##########----------] 50% [256.00 KiB/s] [ETA: 00:00:02] ↻ ${i18n.__('status.reconnecting')}`,
			]);
		});

		it('Should show the bar without waiting for the next refresh When its status changes', () => {
			const progressBar = new ProgressBar({});
			const bar = progressBar.addFile('pack.zip', 0);
			bar.update(0);
			bar.setStatus('checking');
			expect(getLines()).toEqual([`pack.zip [--------------------] 0% [0.00 Bytes/s] [ETA: --:--] ↻ ${i18n.__('status.checking')}`]);

			bar.setFileName('pack (1).zip');
			bar.setStatus('connecting');
			expect(getLines()).toEqual([`pack (1).zip [--------------------] 0% [0.00 Bytes/s] [ETA: --:--] ↻ ${i18n.__('status.connecting')}`]);
			progressBar.stop();
		});

		it('Should not count the previous bytes in the speed When a download is resumed', () => {
			const progressBar = new ProgressBar({});
			const bar = progressBar.addFile('pack.zip', 1);
			bar.restart(100 * mebibyte, 60 * mebibyte);
			progressBar.multiBar.update();
			expect(getLines()).toEqual(['pack.zip [############--------] 60% [0.00 Bytes/s] [ETA: --:--]']);

			bar.update(80 * mebibyte);
			progressBar.stop();
			expect(getLines()).toEqual(['pack.zip [################----] 80% [10.00 MiB/s] [ETA: 00:00:02]']);
		});

		it('Should show the complete lines with colors When the active bars are stopped', () => {
			colors.isEnabled = true;
			const progressBar = new ProgressBar({});
			for (const name of ['one.txt', 'two.txt']) progressBar.addFile(name, mebibyte).update(mebibyte / 2);
			progressBar.stop();

			expect(getLines()).toEqual(['one.txt', 'two.txt'].map((name) => `${name} [##########----------] 50% [512.00 KiB/s] [ETA: 00:00:01]`));
			expect(progressBar.multiBar.isActive).toBe(false);
		});

		describe('Scan of the folders', () => {
			const scanning = `↻ ${i18n.__('messages.scanningFolder')}`;
			const activeBar = 'active.txt [--------------------] 0% [0.00 Bytes/s] [ETA: --:--]';

			it('Should show the files found above the bars and leave no trace When the scan finishes', () => {
				const progressBar = new ProgressBar({});
				const scanLine = progressBar.addScan();
				expect(getLines()).toEqual([scanning]);

				for (const files of [1, 34]) {
					scanLine.update(files);
					progressBar.multiBar.update();
					expect(getLines()).toEqual([`${scanning} ${i18n.__n('foundFiles', files)}`]);
				}

				const [finished, active] = ['finished.txt', 'active.txt'].map((name) => progressBar.addFile(name, mebibyte));
				active.update(0);
				finished.completed();
				finished.setStatus('skipped');
				finished.finish();
				const finishedLine = `finished.txt [####################] 100% ✔ ${i18n.__('status.skipped')}`;
				expect(getLines()).toEqual([finishedLine, `${scanning} ${i18n.__n('foundFiles', 34)}`, activeBar]);

				scanLine.finish();
				expect(getLines()).toEqual([finishedLine, activeBar]);
				progressBar.stop();
			});

			it('Should leave no trace When the scan finishes without any bar', () => {
				const progressBar = new ProgressBar({});
				progressBar.addScan().finish();
				expect(getLines()).toEqual([]);
				progressBar.stop();
			});

			it('Should leave no trace When it is stopped during the scan', () => {
				const progressBar = new ProgressBar({});
				progressBar.addScan();
				progressBar.addFile('active.txt', mebibyte).update(0);
				progressBar.stop();
				expect(getLines()).toEqual([activeBar]);
			});
		});

		it('Should not write anything When the output is not a terminal', () => {
			setTerminal(false);
			const progressBar = new ProgressBar({});
			progressBar.addScan().finish();
			const [finished] = ['finished.txt', 'active.txt'].map((name) => progressBar.addFile(name, mebibyte));
			finished.completed();
			finished.setStatus('verified');
			finished.finish();
			progressBar.stop();

			expect(process.stderr.write).not.toHaveBeenCalled();
		});
	});
});
