import path from 'node:path';
import process from 'node:process';

import { ExitPromptError } from '@inquirer/core';
import chalk from 'chalk';

import { i18n } from '@i18n/i18n';

import { readLinksFromFile } from './helpers/readLinksFromFile';
import { Downloader, type IDownloaderResult } from './services/Downloader';
import { HeadersHandler } from './services/HeadersHandler';
import { renderContinueHint } from './ui/renderContinueHint';
import { checkAndCreateFolder } from './utils/checkAndCreateFolder';
import { parseSpeed } from './utils/parseSpeed';

export const download = async (
	args: string[],
	options: {
		output: string;
		maxDownloads: string;
		maxSpeed?: string;
		inputFile?: string;
		inspect?: boolean;
		beautify?: boolean;
		details: boolean;
		headersFile?: string;
		exportDefaultHeaders?: boolean | string;
		bufferSize: string;
		verify: boolean;
	},
) => {
	const {
		maxDownloads,
		maxSpeed = '0',
		inputFile,
		details,
		inspect,
		beautify,
		headersFile,
		exportDefaultHeaders,
		bufferSize,
		verify,
	} = options;

	try {
		if (exportDefaultHeaders !== undefined) {
			const outputPath = typeof exportDefaultHeaders === 'string' ? exportDefaultHeaders : undefined;
			await HeadersHandler.exportDefaultHeaders(outputPath);
			return;
		}

		const output = path.resolve(options.output);
		checkAndCreateFolder(output);
		if (args.length > 0 && inputFile) throw new Error(i18n.__('errors.inputFileAndArgLink'));
		const links = inputFile ? readLinksFromFile(inputFile) : args;
		if (links.length === 0) throw new Error(`\n${i18n.__('errors.noLinks')}\n`);

		const maxDownloadsNum = parseInt(maxDownloads, 10);
		if (Number.isNaN(maxDownloadsNum) || maxDownloadsNum < 1) {
			throw new Error(i18n.__('errors.invalidMaxDownloads', { value: maxDownloads }));
		}
		const maxTotalSpeed = parseSpeed(maxSpeed);
		if (maxTotalSpeed === null) throw new Error(i18n.__('errors.invalidSpeed', { value: maxSpeed }));
		const maxBufferSize = parseInt(bufferSize, 10);
		if (Number.isNaN(maxBufferSize) || maxBufferSize < 1) {
			throw new Error(i18n.__('errors.invalidBufferSize', { value: bufferSize }));
		}

		const downloader = new Downloader({
			concurrencyLimit: maxDownloadsNum,
			details,
			inspect,
			beautify,
			bufferSize: maxBufferSize,
			maxSpeed: maxTotalSpeed,
			verify,
		});

		if (headersFile) {
			const finalHeaders = await HeadersHandler.buildCustomHeaders(headersFile);
			if (finalHeaders) downloader.setCustomHeaders(finalHeaders);
		}

		downloader.addLinks(links, output);
		downloader.startProcessing();
		downloader.on('completed', (result: IDownloaderResult) => {
			const { downloadedFiles, verifiedFiles, unverifiedFiles, skippedFiles, invalidLinks, failedLinks, partialPaths } = result;
			if (!inspect && downloadedFiles) {
				const completedTitle = chalk.white.bgGreen(i18n.__('messages.downloadCompleted'));
				console.log(`\n${completedTitle}`);
				if (verify) {
					const paint = verifiedFiles === downloadedFiles ? chalk.green : chalk.yellow;
					console.log(paint(i18n.__n('integrityVerified', downloadedFiles, { verified: String(verifiedFiles) })));
				}
			}
			if (skippedFiles) console.log(`${downloadedFiles ? '' : '\n'}${chalk.green(i18n.__n('alreadyDownloaded', skippedFiles))}`);
			if (unverifiedFiles.size) {
				const unverifiedTitle = chalk.white.bgYellow(i18n.__('status.unverified'));
				console.log(`\n${unverifiedTitle}:\n${[...unverifiedFiles].join('\n')}`);
			}
			if (invalidLinks.size) {
				const invalidTitle = chalk.white.bgYellow(i18n.__('errors.invalidLinks'));
				console.log(`\n${invalidTitle}:\n${[...invalidLinks].join('\n')}`);
			}
			if (failedLinks.size) {
				const failedTitle = chalk.white.bgRed(i18n.__('errors.failedLinks'));
				const failedList = [...failedLinks].map(([link, reason]) => `${link}\n  ${reason}`);
				console.error(`\n${failedTitle}:\n${failedList.join('\n')}`);
			}
			if (partialPaths.length) console.log(`\n${renderContinueHint(partialPaths)}`);
			process.exit(failedLinks.size ? 1 : 0);
		});
		process.once('SIGINT', () => {
			downloader.stopProgress();
			console.log(i18n.__('messages.operationCancelled'));
			const partialPaths = downloader.getPartialPaths();
			if (partialPaths.length) console.log(`\n${renderContinueHint(partialPaths)}`);
			process.exit(130);
		});
	} catch (error) {
		if (error instanceof ExitPromptError) {
			console.log(`\n${i18n.__('messages.operationCancelled')}`);
			process.exit(0);
		}
		if (error instanceof Error) {
			console.error(chalk.white.bgRed.bold(error.message));
		} else {
			console.error(chalk.red.bold(i18n.__('errors.unknown')));
		}
		process.exit(1);
	}
};
