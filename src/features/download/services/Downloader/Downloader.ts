import Events from 'node:events';
import fs from 'node:fs';
import path from 'node:path';

import chalk from 'chalk';

import { i18n } from '@i18n/i18n';

import { getLinkFileName } from '../../helpers/getLinkFileName';
import { getLinkId } from '../../helpers/getLinkId';
import { downloadHeaders, type IHeaders } from '../../helpers/headers';
import { isFolderLink } from '../../helpers/isFolderLink';
import { isMediafireLink } from '../../helpers/isMediafireLink';
import { isPartialPath } from '../../helpers/isPartialPath';
import { normalizeLink } from '../../helpers/normalizeLink';
import type { IFileInfo } from '../../helpers/parseFileInfo';
import { partialExtension } from '../../helpers/partialFormat';
import { splitLinkSpeed } from '../../helpers/splitLinkSpeed';
import { type ICustomSingleBar, type IScanLine, ProgressBar } from '../../ui/ProgressBar';
import { checkAndCreateFolder } from '../../utils/checkAndCreateFolder';
import { formatBytes } from '../../utils/formatBytes';
import { parseSpeed } from '../../utils/parseSpeed';
import { DiskSpace } from '../DiskSpace';
import { FileLink, type IFileMetadata } from '../FileLink';
import { CorruptedFileError, FileTransfer } from '../FileTransfer';
import { FolderLink } from '../FolderLink';
import { type ILocalFile, LocalFiles } from '../LocalFiles';
import { NewerPartialError, PartialFile } from '../PartialFile';
import { RequestLimiter } from '../RequestLimiter';
import { SpeedLimiter } from '../SpeedLimiter';
import type { IDownloaderConfig, IDownloaderResult, ILinkQueue, IMetadata, IQueueItem } from './Downloader.types';

export class Downloader extends Events {
	private static readonly maxScans = 8;

	private concurrencyLimit: number;
	private connections: number;
	private progressBar: ProgressBar;
	private linkQueue: ILinkQueue[];
	private addedLinks: Set<string>;
	private partialPaths: Set<string>;
	private transfers: Set<FileTransfer>;
	private linksProcessing: Set<Promise<void>>;
	private scanningFolders: Set<ILinkQueue>;
	private scanLine: IScanLine | null;
	private foundFiles: number;
	private invalidLinks: Set<string>;
	private failedLinks: Map<string, string>;
	private downloadedFiles: number;
	private verifiedFiles: number;
	private unverifiedFiles: Set<string>;
	private skippedFiles: number;
	private convertedFiles: Map<string, number>;
	private localFiles: LocalFiles;
	private diskSpace: DiskSpace;
	private verify: boolean;
	private inspect: boolean;
	private beautify: boolean;
	private currentHeaders: IHeaders;
	private bufferSize: number;
	private speedLimiter: SpeedLimiter;
	private requestLimiter: RequestLimiter;
	private retryDelay?: number;
	private stallTimeout?: number;

	constructor(config: IDownloaderConfig) {
		super();
		this.concurrencyLimit = config.concurrencyLimit;
		this.connections = config.connections;
		this.progressBar = new ProgressBar({ details: config.details });
		this.beautify = config.beautify || false;
		this.inspect = config.inspect || false;
		this.linkQueue = [];
		this.addedLinks = new Set();
		this.partialPaths = new Set();
		this.transfers = new Set();
		this.linksProcessing = new Set();
		this.scanningFolders = new Set();
		this.scanLine = null;
		this.foundFiles = 0;
		this.invalidLinks = new Set();
		this.failedLinks = new Map();
		this.downloadedFiles = 0;
		this.verifiedFiles = 0;
		this.unverifiedFiles = new Set();
		this.skippedFiles = 0;
		this.convertedFiles = new Map();
		this.localFiles = new LocalFiles();
		this.diskSpace = new DiskSpace();
		this.verify = config.verify ?? true;
		this.currentHeaders = downloadHeaders;
		this.bufferSize = config.bufferSize;
		this.speedLimiter = new SpeedLimiter(config.maxSpeed ?? 0);
		this.requestLimiter = new RequestLimiter();
		this.retryDelay = config.retryDelay;
		this.stallTimeout = config.stallTimeout;
	}

	public setCustomHeaders(headers: IHeaders): void {
		this.currentHeaders = headers;
	}

	public addLinks(entries: string[], output: string) {
		for (const entry of entries) {
			const { link, speed } = splitLinkSpeed(entry);
			const speedOptions = this.getSpeedOptions(speed);
			const isPartial = isPartialPath(link);
			const partialFile = isPartial ? PartialFile.open(path.resolve(link)) : null;
			if (partialFile && isMediafireLink(partialFile.metadata.link)) {
				const item = { link: partialFile.metadata.link, partialFile, ...speedOptions };
				this.linkQueue.push(...this.getNewItems([item], path.dirname(partialFile.path)));
			} else {
				const item = { link: isPartial ? link : normalizeLink(link), ...speedOptions };
				this.linkQueue.push(...this.getNewItems([item], output));
			}
		}
	}

	public getPartialPaths(): string[] {
		return [...this.partialPaths].filter((partialPath) => fs.existsSync(partialPath));
	}

	public savePartialFiles(): void {
		for (const transfer of this.transfers) transfer.saveNow();
	}

	private getSpeedOptions(speed: string): Pick<IQueueItem, 'linkSpeed' | 'invalidSpeed'> {
		const maxSpeed = speed ? parseSpeed(speed) : 0;
		if (maxSpeed === null) return { invalidSpeed: speed };
		return maxSpeed ? { linkSpeed: { maxSpeed } } : {};
	}

	private getNewItems(items: IQueueItem[], output: string): ILinkQueue[] {
		const newItems: ILinkQueue[] = [];
		for (const item of items) {
			const id = `${output}|${getLinkId(item.link)}`;
			if (this.addedLinks.has(id)) continue;
			this.addedLinks.add(id);
			newItems.push({ ...item, output });
		}
		return newItems;
	}

	public startProcessing() {
		if (!this.inspect && this.getNextFolder()) this.scanLine = this.progressBar.addScan();
		this.scanFolders();
		this.processQueue();
	}

	private scanFolders(): void {
		while (this.scanningFolders.size < Downloader.maxScans) {
			const folder = this.getNextFolder();
			if (!folder) break;
			this.scanningFolders.add(folder);
			this.scanFolder(folder);
		}
		if (this.scanningFolders.size) return;
		this.scanLine?.finish();
		this.checkToCompleted();
	}

	private async scanFolder(folder: ILinkQueue): Promise<void> {
		for await (const content of this.getFolderContent(folder)) {
			this.foundFiles += content.filter((item) => !this.isFolder(item)).length;
			this.scanLine?.update(this.foundFiles);
			// Adds the content before its folder, which keeps the position in the queue until the end of its scan
			this.linkQueue.splice(this.linkQueue.indexOf(folder), 0, ...content);
			this.processQueue();
		}
		this.linkQueue.splice(this.linkQueue.indexOf(folder), 1);
		this.scanningFolders.delete(folder);
		this.processQueue();
		this.scanFolders();
	}

	private getNextFolder(): ILinkQueue | undefined {
		return this.linkQueue.find((item) => this.isFolder(item) && !this.scanningFolders.has(item));
	}

	// Excludes the folders that are rejected without a scan, which are processed like the rest of the links
	private isFolder({ link, invalidSpeed }: ILinkQueue): boolean {
		return isFolderLink(link) && isMediafireLink(link) && !invalidSpeed;
	}

	private processQueue() {
		while (this.linksProcessing.size < this.concurrencyLimit) {
			const [nextItem] = this.linkQueue;
			// Keeps the files after a folder in the queue until its scan, so that a repeated command continues at the same point
			if (!nextItem || this.isFolder(nextItem)) return;
			this.linkQueue.shift();
			this.processItem(nextItem);
		}
	}

	private processItem(item: ILinkQueue) {
		const processorPromise = this.processLink(item)
			.catch((error: unknown) => this.addFailedLink(item.link, error))
			.finally(() => {
				this.linksProcessing.delete(processorPromise);
				this.processQueue();
				this.checkToCompleted();
			});
		this.linksProcessing.add(processorPromise);
	}

	private addFailedLink(link: string, error: unknown) {
		this.failedLinks.set(link, error instanceof Error ? error.message : String(error));
	}

	private async processLink(item: ILinkQueue): Promise<void> {
		if (item.invalidSpeed) throw new Error(i18n.__('errors.invalidSpeed', { value: item.invalidSpeed }));
		// Rejects the paths of the partial files that cannot continue, as the others are in the queue with their link
		if (isPartialPath(item.link)) {
			const newerVersion = PartialFile.getNewerVersion(path.resolve(item.link));
			throw newerVersion === null ? new Error(i18n.__('errors.invalidPartial')) : new NewerPartialError(item.link, newerVersion);
		}
		if (!isMediafireLink(item.link)) throw new Error(i18n.__('errors.notMediafireLink'));
		return await this.processFileLink(item);
	}

	private async processFileLink(item: ILinkQueue): Promise<void> {
		const { link, info, partialFile } = item;
		const fileLink = new FileLink(link);
		if (this.inspect) {
			const metadata = await this.getMetadata(fileLink);
			if (!metadata) this.invalidLinks.add(link);
			else this.showMetadata({ ...metadata, link });
			return;
		}

		const progressBar = this.addBar(item);
		try {
			const file = info ?? (await fileLink.getFileInfo()) ?? partialFile?.metadata ?? (await this.getMetadata(fileLink));
			if (file) {
				await this.processFile(item, fileLink, { ...file, hash: this.verify ? file.hash : null }, progressBar);
			} else {
				this.invalidLinks.add(link);
				progressBar.setStatus('failed');
			}
		} catch (error) {
			progressBar.setStatus(error instanceof CorruptedFileError ? 'corrupted' : 'failed');
			throw error;
		} finally {
			progressBar.finish();
		}
	}

	private addBar({ link, info, partialFile }: ILinkQueue): ICustomSingleBar {
		const downloaded = partialFile?.downloaded ?? 0;
		const { size } = partialFile?.metadata ?? info ?? { size: 0 };
		const fileName = partialFile ? path.basename(partialFile.filePath) : (info?.fileName ?? getLinkFileName(link));
		const progressBar = this.progressBar.addFile(fileName, size);
		progressBar.restart(size, downloaded);
		progressBar.setStatus('checking');
		return progressBar;
	}

	private async processFile(item: ILinkQueue, fileLink: FileLink, file: IFileInfo, progressBar: ICustomSingleBar): Promise<void> {
		const { link, output, partialFile } = item;
		if (!partialFile) {
			progressBar.setFileName(file.fileName);
			progressBar.restart(file.size, 0);
		}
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
		const url = isMediafireLink(savedUrl) ? savedUrl : (await fileLink.getDetails())?.url;
		if (!url) throw new Error(i18n.__('errors.linkUnavailable'));
		await this.downloadFile(item, { ...file, url }, localFile, progressBar);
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

	private async getMetadata(fileLink: FileLink): Promise<IFileMetadata | null> {
		// Requests the API and the page at the same time, without waiting for the API when the page does not exist
		const infoRequest = fileLink.getFileInfo();
		const details = await fileLink.getDetails();
		if (!details) return null;
		// Requests the info after the page for the links without a key, which is in the page they redirect to
		const info = (await infoRequest) ?? (await fileLink.getFileInfo());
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
		let transfer: FileTransfer | undefined;
		const releaseSpace = this.reserveSpace(path.dirname(partialPath), () => {
			return metadata.size - (transfer?.downloaded ?? partialFile?.downloaded ?? 0);
		});
		this.partialPaths.add(partialPath);
		try {
			transfer = new FileTransfer({
				link,
				filePath,
				metadata: { ...metadata, hash },
				partialFile,
				progressBar,
				headers: this.currentHeaders,
				connections: this.connections,
				bufferSize: this.bufferSize,
				speedLimiter: this.speedLimiter,
				linkSpeed,
				retryDelay: this.retryDelay,
				stallTimeout: this.stallTimeout,
				getMetadata: () => this.getMetadata(new FileLink(link)),
			});
			this.transfers.add(transfer);
			await transfer.run();
		} finally {
			if (transfer) this.transfers.delete(transfer);
			releaseSpace();
			if (partialFile?.convertedFrom) this.addConvertedFile(partialFile.convertedFrom);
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

	private addConvertedFile(version: string): void {
		this.convertedFiles.set(version, (this.convertedFiles.get(version) ?? 0) + 1);
	}

	private reserveSpace(folder: string, getPending: () => number): () => void {
		checkAndCreateFolder(folder);
		return this.diskSpace.reserve(folder, getPending);
	}

	private async *getFolderContent({ link, output, linkSpeed, counts }: ILinkQueue): AsyncGenerator<ILinkQueue[], void> {
		try {
			const folderLink = new FolderLink(link, this.requestLimiter, counts);
			const finalPath = path.resolve(output, folderLink.getFolderName());
			for await (const items of folderLink.getItems()) {
				yield this.getNewItems(
					items.map((item) => ({ ...item, linkSpeed })),
					finalPath,
				);
			}
		} catch (error) {
			this.addFailedLink(link, error);
		}
	}

	private checkToCompleted() {
		if (this.linksProcessing.size || this.linkQueue.length) return;
		this.stopProgress();
		const result: IDownloaderResult = {
			downloadedFiles: this.downloadedFiles,
			verifiedFiles: this.verifiedFiles,
			unverifiedFiles: this.unverifiedFiles,
			skippedFiles: this.skippedFiles,
			invalidLinks: this.invalidLinks,
			failedLinks: this.failedLinks,
			partialPaths: this.getPartialPaths(),
			convertedFiles: this.convertedFiles,
		};
		this.emit('completed', result);
	}

	public stopProgress() {
		this.progressBar.stop();
	}
}
