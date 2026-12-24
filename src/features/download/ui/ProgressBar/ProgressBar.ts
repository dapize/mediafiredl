import { stripVTControlCharacters } from 'node:util';

import chalk from 'chalk';
import { MultiBar, type Options, type Params, Presets } from 'cli-progress';

import { i18n } from '@i18n/i18n.ts';

import type { FileStatus, IPayloadFormatBar, IProgressBarConfig } from './ProgressBar.types.ts';

export class ProgressBar {
	private details: boolean;
	public multiBar: MultiBar;

	constructor(config: IProgressBarConfig) {
		this.details = config.details || false;
		this.multiBar = new MultiBar(
			{
				hideCursor: true,
				format: this.formatBar.bind(this),
				barCompleteChar: '#',
				barIncompleteChar: '-',
				autopadding: true,
			},
			Presets.shades_classic,
		);
	}

	private formatBar(_options: Options, params: Params, payload: IPayloadFormatBar) {
		if (!payload.elapsed) return '';
		const { elapsed, percentage, value, total, speed, eta, fileName, status, algorithm } = payload;

		const formattedFileName = this.formatFileName(fileName, 30);
		const progressBar = this.generateBar(percentage, 20);

		const progress = `${chalk.white(formattedFileName)} ${progressBar} ${chalk.green(`${percentage.toFixed(0)}%`)}`;

		const isFinished = status !== undefined && status !== 'retrying';
		const info: string[] = [];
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
			retrying: chalk.yellow(`↻ ${i18n.__('status.retrying')}`),
			corrupted: chalk.red(`✖ ${i18n.__('status.corrupted')}`),
		};
		return styles[status];
	}

	// Longest line that fits in the terminal, which cuts the end of the lines wider than it. The status is always kept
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
