import Events from 'node:events';
import path from 'node:path';

import chalk from 'chalk';

import { i18n } from '@i18n/i18n.ts';

import { ProgressBar } from '../../ui/ProgressBar';
import { formatBytes } from '../../utils/formatBytes';
import { downloadHeaders, type IHeaders } from '../../utils/headers';
import { FileLink, type IFileMetadata } from '../FileLink';
import { FileTransfer } from '../FileTransfer';
import { FolderLink } from '../FolderLink';
import { LocalFiles } from '../LocalFiles';
import type { IDownloaderConfig, IDownloaderResult, ILinkQueue, IMetadata } from './Downloader.types.ts';

export class Downloader extends Events {
	private concurrencyLimit: number;
	private progressBar: ProgressBar;
	private linkQueue: Set<ILinkQueue>;
	private linksProcessing: Set<Promise<void>>;
	private invalidLinks: Set<string>;
	private failedLinks: Map<string, string>;
	private downloadedFiles: number;
	private verifiedFiles: number;
	private unverifiedFiles: Set<string>;
	private localFiles: LocalFiles;
	private verify: boolean;
	private inspect: boolean;
	private beautify: boolean;
	private currentHeaders: IHeaders;
	private bufferSize: number;
	private retryDelay?: number;
	private stallTimeout?: number;

	constructor(config: IDownloaderConfig) {
		super();
		this.concurrencyLimit = config.concurrencyLimit;
		this.progressBar = new ProgressBar({ details: config.details });
		this.beautify = config.beautify || false;
		this.inspect = config.inspect || false;
		this.linkQueue = new Set();
		this.linksProcessing = new Set();
		this.invalidLinks = new Set();
		this.failedLinks = new Map();
		this.downloadedFiles = 0;
		this.verifiedFiles = 0;
		this.unverifiedFiles = new Set();
		this.localFiles = new LocalFiles();
		this.verify = config.verify ?? true;
		this.currentHeaders = downloadHeaders;
		this.bufferSize = config.bufferSize;
		this.retryDelay = config.retryDelay;
		this.stallTimeout = config.stallTimeout;
	}

	public setCustomHeaders(headers: IHeaders): void {
		this.currentHeaders = headers;
	}

	public addLinks(links: string[], output: string) {
		links.forEach((link) => {
			this.linkQueue.add({ link, output });
		});
	}

	public startProcessing() {
		while (this.checkIfContinueDownloading()) {
			this.processLinks();
		}
	}

	private checkIfContinueDownloading(): boolean {
		return Boolean(this.linkQueue.size && this.linksProcessing.size < this.concurrencyLimit);
	}

	private processLinks() {
		const [firstLink] = this.linkQueue;
		this.linkQueue.delete(firstLink);
		const { link, output } = firstLink;

		const linkProcessor = link.includes('/folder/') ? this.extractFolderLinks : this.processFileLink;
		const processorPromise = linkProcessor
			.call(this, link, output)
			.catch((error: unknown) => {
				this.failedLinks.set(link, error instanceof Error ? error.message : String(error));
			})
			.finally(() => {
				this.linksProcessing.delete(processorPromise);
				this.startProcessing();
				this.checkToCompleted();
			});
		this.linksProcessing.add(processorPromise);
	}

	private async processFileLink(link: string, output: string): Promise<void> {
		const linkMetadata = await this.getMetadata(link);
		if (!linkMetadata) {
			this.invalidLinks.add(link);
			return;
		}

		if (this.inspect) {
			return this.showMetadata({ ...linkMetadata, link });
		}

		await this.downloadFileLink(link, linkMetadata, output);
	}

	private showMetadata({ link, url, fileName, size, hash }: IMetadata) {
		if (this.beautify) {
			const hashText = hash ? `${hash.value} (${hash.algorithm.toUpperCase()})` : i18n.__('metadata.notAvailable');
			return console.log(
				`${chalk.magenta(`${i18n.__('metadata.link')}:`)} ${link}\n` +
					`${chalk.cyanBright(`${i18n.__('metadata.directLink')}:`)} ${url}\n` +
					`${chalk.greenBright(`${i18n.__('metadata.fileName')}:`)} ${fileName}\n` +
					`${chalk.blue(`${i18n.__('metadata.size')}:`)} ${formatBytes(size)}\n` +
					`${chalk.yellow(`${i18n.__('metadata.hash')}:`)} ${hashText}\n`,
			);
		}
		const jsonFormat = {
			link,
			directLink: url,
			fileName: fileName,
			size: size,
			hash: hash?.value ?? null,
			hashAlgorithm: hash?.algorithm ?? null,
		};
		console.log(JSON.stringify(jsonFormat));
	}

	private async getMetadata(link: string): Promise<IFileMetadata | null> {
		const fileLink = new FileLink(link);
		const isAvailable = await fileLink.isAvailable();
		if (!isAvailable) return null;
		if (!this.verify && !this.inspect) {
			return { ...(await fileLink.getDetails()), hash: null };
		}

		// The page only has the rounded size, the API has the exact one
		const [details, info] = await Promise.all([fileLink.getDetails(), fileLink.getFileInfo()]);
		return { ...details, size: info.size ?? details.size, hash: info.hash };
	}

	private async downloadFileLink(link: string, metadata: IFileMetadata, output: string): Promise<void> {
		const { filePath, partialFile } = this.localFiles.find(link, output, metadata.fileName);
		const hash = metadata.hash ?? (this.verify && partialFile ? partialFile.metadata.hash : null);
		const progressBar = this.progressBar.addFile(path.basename(filePath), metadata.size);
		try {
			const transfer = new FileTransfer({
				link,
				filePath,
				metadata: { ...metadata, hash },
				partialFile,
				progressBar,
				headers: this.currentHeaders,
				bufferSize: this.bufferSize,
				retryDelay: this.retryDelay,
				stallTimeout: this.stallTimeout,
				getMetadata: () => this.getMetadata(link),
			});
			await transfer.run();
		} finally {
			progressBar.instance.stop();
		}

		this.downloadedFiles += 1;
		if (!this.verify) return;
		if (hash) {
			this.verifiedFiles += 1;
			progressBar.setStatus('verified', hash.algorithm);
		} else {
			this.unverifiedFiles.add(link);
			progressBar.setStatus('unverified');
		}
	}

	private async extractFolderLinks(link: string, output: string): Promise<void> {
		const folderLink = new FolderLink(link);
		const links = await folderLink.getLinks();
		const folderName = folderLink.getFolderName();
		const finalPath = path.resolve(output, folderName);
		this.addLinks(links, finalPath);
	}

	private checkToCompleted() {
		if (this.linksProcessing.size) return;
		this.stopProgress();
		const result: IDownloaderResult = {
			downloadedFiles: this.downloadedFiles,
			verifiedFiles: this.verifiedFiles,
			unverifiedFiles: this.unverifiedFiles,
			invalidLinks: this.invalidLinks,
			failedLinks: this.failedLinks,
		};
		this.emit('completed', result);
	}

	// Renders the final state of the bars and gives the cursor back to the terminal
	public stopProgress() {
		const { multiBar } = this.progressBar;
		if (!multiBar.isActive) return;
		// "stop" only draws the lines changed since the last update, and trims them counting their color codes as visible text
		multiBar.update();
		multiBar.stop();
	}
}
