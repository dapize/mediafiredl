import path from 'node:path';
import process from 'node:process';

import { ExitPromptError } from '@inquirer/core';
import chalk from 'chalk';

import { i18n } from '@i18n/i18n';

import packageJson from '../../../package.json' with { type: 'json' };
import { isFolderLink } from './helpers/isFolderLink';
import { readLinksFromFile } from './helpers/readLinksFromFile';
import { splitLinkSpeed } from './helpers/splitLinkSpeed';
import { Downloader, type IDownloaderResult } from './services/Downloader';
import { HeadersHandler } from './services/HeadersHandler';
import { renderContinueHint } from './ui/renderContinueHint';
import { checkAndCreateFolder } from './utils/checkAndCreateFolder';
import { parseSpeed } from './utils/parseSpeed';

// Connections per file, below the 30 that MediaFire admits
const maxConnections = 16;

export const download = async (
	args: string[],
	options: {
		output: string;
		maxDownloads: string;
		connections: string;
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
		connections,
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
		const connectionsNum = parseInt(connections, 10);
		if (Number.isNaN(connectionsNum) || connectionsNum < 1 || connectionsNum > maxConnections) {
			throw new Error(i18n.__('errors.invalidConnections', { value: connections, max: String(maxConnections) }));
		}
		const maxTotalSpeed = parseSpeed(maxSpeed);
		if (maxTotalSpeed === null) throw new Error(i18n.__('errors.invalidSpeed', { value: maxSpeed }));
		const maxBufferSize = parseInt(bufferSize, 10);
		if (Number.isNaN(maxBufferSize) || maxBufferSize < 1) {
			throw new Error(i18n.__('errors.invalidBufferSize', { value: bufferSize }));
		}

		const downloader = new Downloader({
			concurrencyLimit: maxDownloadsNum,
			connections: connectionsNum,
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

		const isSingleFile = !inputFile && links.length === 1 && !isFolderLink(splitLinkSpeed(links[0]).link);
		const showContinueHint = ([partialPath]: string[]) => {
			const singleFile = isSingleFile ? { entry: links[0], partialPath } : undefined;
			console.log(`\n${renderContinueHint(process.argv.slice(2), singleFile)}`);
		};

		downloader.addLinks(links, output);
		downloader.startProcessing();
		downloader.on('completed', (result: IDownloaderResult) => {
			const { downloadedFiles, verifiedFiles, unverifiedFiles, skippedFiles, invalidLinks, failedLinks, partialPaths, convertedFiles } =
				result;
			if (!inspect && downloadedFiles) {
				const completedTitle = chalk.white.bgGreen(i18n.__('messages.downloadCompleted'));
				console.log(`\n${completedTitle}`);
				if (verify) {
					const paint = verifiedFiles === downloadedFiles ? chalk.green : chalk.yellow;
					console.log(paint(i18n.__n('integrityVerified', downloadedFiles, { verified: String(verifiedFiles) })));
				}
			}
			if (skippedFiles) console.log(`${downloadedFiles ? '' : '\n'}${chalk.green(i18n.__n('alreadyDownloaded', skippedFiles))}`);
			if (convertedFiles.size) {
				const currentVersion = packageJson.version;
				const texts = [...convertedFiles].map(([version, count]) => i18n.__n('convertedFiles', count, { version, currentVersion }));
				console.log(`${downloadedFiles || skippedFiles ? '' : '\n'}${chalk.cyanBright(texts.join('\n'))}`);
			}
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
			if (partialPaths.length) showContinueHint(partialPaths);
			process.exit(failedLinks.size ? 1 : 0);
		});
		process.once('SIGINT', () => {
			downloader.stopProgress();
			downloader.savePartialFiles();
			console.log(i18n.__('messages.operationCancelled'));
			const partialPaths = downloader.getPartialPaths();
			// Includes the folders and lists without partial files, as they still have files to download
			if (partialPaths.length || !(isSingleFile || inspect)) showContinueHint(partialPaths);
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
