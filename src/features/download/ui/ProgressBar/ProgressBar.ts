import { stripVTControlCharacters } from 'node:util';

import chalk from 'chalk';
import { MultiBar, type Options, type Params, Presets } from 'cli-progress';

import { i18n } from '@i18n/i18n';

import { convertMsToTime } from '../../utils/convertMsToTime';
import { formatBytes } from '../../utils/formatBytes';
import type { HashAlgorithm } from '../../utils/getHashAlgorithm';
import type { FileStatus, ICustomSingleBar, IPayloadFormatBar, IProgressBarConfig, IScanLine } from './ProgressBar.types';

export class ProgressBar {
	private static readonly activeStatuses: FileStatus[] = ['checking', 'connecting', 'resuming', 'reconnecting', 'changed', 'retrying'];

	private details: boolean;
	private activeBars: Set<ICustomSingleBar>;
	public multiBar: MultiBar;

	constructor(config: IProgressBarConfig) {
		this.details = config.details || false;
		this.activeBars = new Set();
		this.multiBar = new MultiBar(
			{
				hideCursor: true,
				barCompleteChar: '#',
				barIncompleteChar: '-',
				autopadding: true,
				clearOnComplete: true,
				// Redraws the bars without changes too, as they move to another row when a file finishes
				forceRedraw: true,
			},
			Presets.shades_classic,
		);
	}

	public addFile(initialName: string, initialSize: number): ICustomSingleBar {
		let fileName = initialName;
		let startTime = performance.now();
		let totalSize = initialSize;
		let previouslyDownloaded = 0;
		let line = '';
		const format: Options['format'] = (options, params, payload) => {
			line = this.formatBar(options, params, payload);
			return line;
		};
		const progressBar = this.multiBar.create(100, 0, undefined, { format });
		progressBar.setTotal(totalSize);

		const bar: ICustomSingleBar = {
			update: (downloaded: number) => {
				const elapsedTime = performance.now() - startTime;
				const elapsedFormated = convertMsToTime(elapsedTime);
				const received = downloaded - previouslyDownloaded;
				const speed = received > 0 ? received / (elapsedTime / 1000) : 0;
				const etaFormated = speed > 0 ? convertMsToTime(((totalSize - downloaded) / speed) * 1000) : '--:--';
				const downloadedInMiB = (downloaded / 1024 / 1024).toFixed(2);
				const percentage = totalSize > 0 ? (downloaded / totalSize) * 100 : 0;

				progressBar.update(Number(downloadedInMiB), {
					elapsed: elapsedFormated,
					percentage,
					value: formatBytes(downloaded),
					total: formatBytes(totalSize),
					speed: `[${formatBytes(speed)}/s]`,
					eta: etaFormated,
					fileName,
				});
			},
			completed() {
				this.update(totalSize);
			},
			restart(newSize: number, downloaded: number) {
				startTime = performance.now();
				totalSize = newSize;
				previouslyDownloaded = downloaded;
				progressBar.setTotal(totalSize);
				this.update(downloaded);
			},
			setFileName: (newName: string) => {
				fileName = newName;
				progressBar.update({ fileName });
			},
			setStatus: (status?: FileStatus, algorithm?: HashAlgorithm) => {
				progressBar.update({ status, algorithm });
				// Draws the status without the delay of the bars, as it can be the first thing to show
				if (this.multiBar.isActive) this.multiBar.update();
			},
			// Replaces the bar with a fixed line above the active ones, as the bars that do not fit in the terminal are repeated in its history
			finish: () => {
				this.activeBars.delete(bar);
				if (!this.multiBar.isActive) return;
				// Updates the line with the final state of the file
				this.multiBar.update();
				this.multiBar.log(`${line}\x1b[K\n`);
				this.multiBar.remove(progressBar);
			},
		};
		this.activeBars.add(bar);
		return bar;
	}

	public addScan(): IScanLine {
		let files = 0;
		const format: Options['format'] = () => {
			const text = i18n.__('messages.scanningFolder');
			return chalk.cyanBright(files ? `↻ ${text} ${i18n.__n('foundFiles', files)}` : `↻ ${text}`);
		};
		const line = this.multiBar.create(1, 0, undefined, { format });
		// Draws the line without the initial delay of the bars
		if (this.multiBar.isActive) this.multiBar.update();
		return {
			update: (newFiles: number) => {
				files = newFiles;
			},
			finish: () => {
				if (!this.multiBar.isActive) return;
				// Clears the line without bars too, as "remove" only clears the rows below the remaining ones
				this.multiBar.log('');
				this.multiBar.remove(line);
			},
		};
	}

	public stop() {
		if (!this.multiBar.isActive) return;
		for (const bar of this.activeBars) bar.finish();
		this.multiBar.stop();
	}

	private formatBar(_options: Options, params: Params, payload: IPayloadFormatBar) {
		if (!payload.elapsed) return '';
		const { elapsed, percentage, value, total, speed, eta, fileName, status, algorithm } = payload;

		const formattedFileName = this.formatFileName(fileName, 30);
		const progressBar = this.generateBar(percentage, 20);

		const progress = `${chalk.white(formattedFileName)} ${progressBar} ${chalk.green(`${percentage.toFixed(0)}%`)}`;

		const isFinished = status !== undefined && !ProgressBar.activeStatuses.includes(status);
		const info: string[] = [];
		if (status === 'skipped') return `${progress} ${this.formatStatus(status)}`;
		if (this.details) {
			const timeInfo = isFinished ? `[Elap: ${elapsed}]` : `[Elap: ${elapsed} | ETA: ${eta}]`;
			info.push(chalk.yellow(`(${value} / ${total})`), chalk.magenta(speed), chalk.cyanBright(timeInfo));
		} else {
			info.push(chalk.magenta(speed));
			if (!isFinished) info.push(chalk.yellow(`[ETA: ${eta}]`));
		}
		if (!status) return [progress, ...info].join(' ');

		const statusText = this.formatStatus(status);
		const fullStatus = this.details && algorithm ? `${statusText} ${chalk.green(`(${algorithm.toUpperCase()})`)}` : statusText;
		return this.fitStatus(progress, info, [fullStatus, statusText], params.maxWidth);
	}

	private formatStatus(status: FileStatus): string {
		const styles = {
			verified: chalk.green(`✔ ${i18n.__('status.verified')}`),
			unverified: chalk.yellow(`⚠ ${i18n.__('status.unverified')}`),
			checking: chalk.cyanBright(`↻ ${i18n.__('status.checking')}`),
			connecting: chalk.cyanBright(`↻ ${i18n.__('status.connecting')}`),
			resuming: chalk.cyanBright(`↻ ${i18n.__('status.resuming')}`),
			reconnecting: chalk.yellow(`↻ ${i18n.__('status.reconnecting')}`),
			changed: chalk.yellow(`↻ ${i18n.__('status.changed')}`),
			retrying: chalk.yellow(`↻ ${i18n.__('status.retrying')}`),
			corrupted: chalk.red(`✖ ${i18n.__('status.corrupted')}`),
			failed: chalk.red(`✖ ${i18n.__('status.failed')}`),
			skipped: chalk.green(`✔ ${i18n.__('status.skipped')}`),
		};
		return styles[status];
	}

	// Longest line that fits in the terminal, to prevent it from cutting the status at the end
	private fitStatus(progress: string, info: string[], [fullStatus, shortStatus]: [string, string], maxWidth: number): string {
		const lines = [...info.map((_, index) => [progress, ...info.slice(index), fullStatus]), [progress, fullStatus]].map((parts) =>
			parts.join(' '),
		);
		return lines.find((line) => stripVTControlCharacters(line).length < maxWidth) ?? `${progress} ${shortStatus}`;
	}

	private formatFileName(fileName: string, maxLength: number): string {
		if (fileName.length > maxLength) {
			return `${fileName.slice(0, maxLength - 1)}…`;
		}
		return fileName.padEnd(maxLength, ' ');
	}

	private generateBar(percentage: number, baseColumns: number): string {
		const full = Math.round((percentage * baseColumns) / 100);
		const complete = chalk.green('#'.repeat(full));
		const left = '-'.repeat(baseColumns - full);
		return `[${complete}${left}]`;
	}
}
