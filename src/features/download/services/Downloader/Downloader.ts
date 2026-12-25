import Events from 'node:events';
import fs from 'node:fs';
import path from 'node:path';

import chalk from 'chalk';

import { i18n } from '@i18n/i18n';

import { getLinkId } from '../../helpers/getLinkId';
import { downloadHeaders, type IHeaders } from '../../helpers/headers';
import { isMediafireLink } from '../../helpers/isMediafireLink';
import { isPartialPath } from '../../helpers/isPartialPath';
import type { IFileInfo } from '../../helpers/parseFileInfo';
import { partialExtension } from '../../helpers/partialFormat';
import { splitLinkSpeed } from '../../helpers/splitLinkSpeed';
import { type ICustomSingleBar, ProgressBar } from '../../ui/ProgressBar';
import { checkAndCreateFolder } from '../../utils/checkAndCreateFolder';
import { formatBytes } from '../../utils/formatBytes';
import { parseSpeed } from '../../utils/parseSpeed';
import { DiskSpace } from '../DiskSpace';
import { FileLink, type IFileMetadata } from '../FileLink';
import { CorruptedFileError, FileTransfer } from '../FileTransfer';
import { FolderLink } from '../FolderLink';
import { type ILocalFile, LocalFiles } from '../LocalFiles';
import { PartialFile } from '../PartialFile';
import { SpeedLimiter } from '../SpeedLimiter';
import type { IDownloaderConfig, IDownloaderResult, ILinkQueue, IMetadata, IQueueItem } from './Downloader.types';

export class Downloader extends Events {
	private concurrencyLimit: number;
	private progressBar: ProgressBar;
	private linkQueue: Set<ILinkQueue>;
	private addedLinks: Set<string>;
	private partialPaths: Set<string>;
	private linksProcessing: Set<Promise<void>>;
	private invalidLinks: Set<string>;
	private failedLinks: Map<string, string>;
	private downloadedFiles: number;
	private verifiedFiles: number;
	private unverifiedFiles: Set<string>;
	private skippedFiles: number;
	private localFiles: LocalFiles;
	private diskSpace: DiskSpace;
	private verify: boolean;
	private inspect: boolean;
	private beautify: boolean;
	private currentHeaders: IHeaders;
	private bufferSize: number;
	private speedLimiter: SpeedLimiter;
	private retryDelay?: number;
	private stallTimeout?: number;

	constructor(config: IDownloaderConfig) {
		super();
		this.concurrencyLimit = config.concurrencyLimit;
		this.progressBar = new ProgressBar({ details: config.details });
		this.beautify = config.beautify || false;
		this.inspect = config.inspect || false;
		this.linkQueue = new Set();
		this.addedLinks = new Set();
		this.partialPaths = new Set();
		this.linksProcessing = new Set();
		this.invalidLinks = new Set();
		this.failedLinks = new Map();
		this.downloadedFiles = 0;
		this.verifiedFiles = 0;
		this.unverifiedFiles = new Set();
		this.skippedFiles = 0;
		this.localFiles = new LocalFiles();
		this.diskSpace = new DiskSpace();
		this.verify = config.verify ?? true;
		this.currentHeaders = downloadHeaders;
		this.bufferSize = config.bufferSize;
		this.speedLimiter = new SpeedLimiter(config.maxSpeed ?? 0);
		this.retryDelay = config.retryDelay;
		this.stallTimeout = config.stallTimeout;
	}

	public setCustomHeaders(headers: IHeaders): void {
		this.currentHeaders = headers;
	}

	// Adds links and paths of partial files, each one with an optional speed after it
	public addLinks(entries: string[], output: string) {
		for (const entry of entries) {
			const { link, speed } = splitLinkSpeed(entry);
			const speedOptions = this.getSpeedOptions(speed);
			const partialFile = isPartialPath(link) ? PartialFile.open(path.resolve(link)) : null;
			if (partialFile && isMediafireLink(partialFile.metadata.link)) {
				this.addItems([{ link: partialFile.metadata.link, partialFile, ...speedOptions }], path.dirname(partialFile.path));
			} else {
				this.addItems([{ link, ...speedOptions }], output);
			}
		}
	}

	public getPartialPaths(): string[] {
		return [...this.partialPaths].filter((partialPath) => fs.existsSync(partialPath));
	}

	private getSpeedOptions(speed: string): Pick<IQueueItem, 'linkSpeed' | 'invalidSpeed'> {
		const maxSpeed = speed ? parseSpeed(speed) : 0;
		if (maxSpeed === null) return { invalidSpeed: speed };
		return maxSpeed ? { linkSpeed: { maxSpeed } } : {};
	}

	private addItems(items: IQueueItem[], output: string) {
		for (const item of items) {
			const id = `${output}|${getLinkId(item.link)}`;
			if (this.addedLinks.has(id)) continue;
			this.addedLinks.add(id);
			this.linkQueue.add({ ...item, output });
		}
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
		const { link } = firstLink;

		const processorPromise = this.processLink(firstLink)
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

	private async processLink(item: ILinkQueue): Promise<void> {
		if (item.invalidSpeed) throw new Error(i18n.__('errors.invalidSpeed', { value: item.invalidSpeed }));
		// Rejects the paths of invalid partial files, as the valid ones are in the queue with their link
		if (isPartialPath(item.link)) throw new Error(i18n.__('errors.invalidPartial'));
		if (item.link.includes('/folder/')) return await this.extractFolderLinks(item);
		return await this.processFileLink(item);
	}

	private async processFileLink(item: ILinkQueue): Promise<void> {
		const { link, info, partialFile } = item;
		if (this.inspect) {
			const metadata = await this.getMetadata(link);
			if (!metadata) this.invalidLinks.add(link);
			else this.showMetadata({ ...metadata, link });
			return;
		}

		const knownInfo = info ?? (await new FileLink(link).getFileInfo()) ?? partialFile?.metadata;
		const metadata = knownInfo ? null : await this.getMetadata(link);
		const file = knownInfo ?? metadata;
		if (!file) {
			this.invalidLinks.add(link);
			return;
		}
		const { fileName, size, hash } = file;
		await this.processFile(item, { fileName, size, hash: this.verify ? hash : null }, metadata?.url);
	}

	private async processFile(item: ILinkQueue, file: IFileInfo, pageUrl?: string): Promise<void> {
		const { link, output, partialFile } = item;
		const progressBar = this.progressBar.addFile(partialFile ? path.basename(partialFile.filePath) : file.fileName, file.size);
		progressBar.update(0);
		progressBar.setStatus('checking');
		try {
			const localFile = partialFile ? this.localFiles.usePartialFile(partialFile) : await this.localFiles.find(link, output, file);
			progressBar.setFileName(path.basename(localFile.filePath));
			if (localFile.isComplete) {
				progressBar.restart(file.size, file.size);
				progressBar.setStatus('skipped');
				this.skippedFiles += 1;
				return;
			}
			if (localFile.partialFile) progressBar.restart(localFile.partialFile.metadata.size, localFile.partialFile.downloaded);
			const savedUrl = localFile.partialFile?.metadata.directLink ?? '';
			const url = isMediafireLink(savedUrl) ? savedUrl : (pageUrl ?? (await this.getMetadata(link, file))?.url);
			if (!url) throw new Error(i18n.__('errors.linkUnavailable'));
			await this.downloadFile(item, { ...file, url }, localFile, progressBar);
		} catch (error) {
			progressBar.setStatus(error instanceof CorruptedFileError ? 'corrupted' : 'failed');
			throw error;
		} finally {
			progressBar.instance.stop();
		}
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

	private async getMetadata(link: string, knownInfo?: IFileInfo): Promise<IFileMetadata | null> {
		const fileLink = new FileLink(link);
		const isAvailable = await fileLink.isAvailable();
		if (!isAvailable) return null;

		const [details, info] = await Promise.all([fileLink.getDetails(), knownInfo ?? fileLink.getFileInfo()]);
		if (info) return { ...info, url: details.url };
		return { ...details, size: await fileLink.getExactSize(details), hash: null };
	}

	private async downloadFile(
		{ link, linkSpeed }: ILinkQueue,
		metadata: IFileMetadata,
		localFile: ILocalFile,
		progressBar: ICustomSingleBar,
	): Promise<void> {
		const { filePath, partialFile } = localFile;
		const hash = metadata.hash ?? (this.verify && partialFile ? partialFile.metadata.hash : null);
		const partialPath = partialFile?.path ?? `${filePath}${partialExtension}`;
		const releaseSpace = this.reserveSpace(metadata.size, partialPath);
		this.partialPaths.add(partialPath);
		progressBar.setStatus();
		try {
			const transfer = new FileTransfer({
				link,
				filePath,
				metadata: { ...metadata, hash },
				partialFile,
				progressBar,
				headers: this.currentHeaders,
				bufferSize: this.bufferSize,
				speedLimiter: this.speedLimiter,
				linkSpeed,
				retryDelay: this.retryDelay,
				stallTimeout: this.stallTimeout,
				getMetadata: () => this.getMetadata(link),
			});
			await transfer.run();
		} finally {
			releaseSpace();
		}

		this.downloadedFiles += 1;
		if (!this.verify) {
			progressBar.setStatus();
		} else if (hash) {
			this.verifiedFiles += 1;
			progressBar.setStatus('verified', hash.algorithm);
		} else {
			this.unverifiedFiles.add(link);
			progressBar.setStatus('unverified');
		}
	}

	private reserveSpace(size: number, partialPath: string): () => void {
		const folder = path.dirname(partialPath);
		checkAndCreateFolder(folder);
		return this.diskSpace.reserve(folder, () => size - (fs.statSync(partialPath, { throwIfNoEntry: false })?.size ?? 0));
	}

	private async extractFolderLinks({ link, output, linkSpeed }: ILinkQueue): Promise<void> {
		const folderLink = new FolderLink(link);
		const items = await folderLink.getItems();
		const folderName = folderLink.getFolderName();
		const finalPath = path.resolve(output, folderName);
		this.addItems(
			items.map((item) => ({ ...item, linkSpeed })),
			finalPath,
		);
	}

	private checkToCompleted() {
		if (this.linksProcessing.size) return;
		this.stopProgress();
		const result: IDownloaderResult = {
			downloadedFiles: this.downloadedFiles,
			verifiedFiles: this.verifiedFiles,
			unverifiedFiles: this.unverifiedFiles,
			skippedFiles: this.skippedFiles,
			invalidLinks: this.invalidLinks,
			failedLinks: this.failedLinks,
			partialPaths: this.getPartialPaths(),
		};
		this.emit('completed', result);
	}

	public stopProgress() {
		const { multiBar } = this.progressBar;
		if (!multiBar.isActive) return;
		// Draws the final lines, as "stop" only draws the changed ones and trims them counting their color codes as visible text
		multiBar.update();
		multiBar.stop();
	}
}
