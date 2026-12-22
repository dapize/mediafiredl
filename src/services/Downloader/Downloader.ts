import { createHash } from 'node:crypto';
import Events from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { PassThrough, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import chalk from 'chalk';

import { i18n } from '@i18n/i18n.ts';
import { FileLink } from '@services/FileLink/index.ts';
import { FolderLink } from '@services/FolderLink/index.ts';

import { type FileStatus, ProgressBar } from '@helpers/ProgressBar/index.ts';

import { checkAndCreateFolder } from '@utils/checkAndCreateFolder/index.ts';
import { convertMsToTime } from '@utils/convertMsToTime/index.ts';
import { formatBytes } from '@utils/formatBytes/index.ts';
import type { HashAlgorithm } from '@utils/getHashAlgorithm/index.ts';
import { getUniquePath } from '@utils/getUniquePath/index.ts';
import { downloadHeaders, type IHeaders } from '@utils/headers/index.ts';

import type {
	ICustomSingleBar,
	IDownloaderConfig,
	IDownloaderResult,
	IFileMetadata,
	ILinkQueue,
	IMetadata,
	ISaveFileArgs,
	IWriteDiskArgs,
} from './Downloader.types.ts';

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
	private usedPaths: Set<string>;
	private verify: boolean;
	private inspect: boolean;
	private beautify: boolean;
	private currentHeaders: IHeaders;
	private bufferSize: number;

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
		this.usedPaths = new Set();
		this.verify = config.verify ?? true;
		this.currentHeaders = downloadHeaders;
		this.bufferSize = config.bufferSize;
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
		const responseBody = await this.requestFile(metadata);
		// Different links can share the file name and the output folder
		const filePath = getUniquePath(path.resolve(output, metadata.fileName), this.usedPaths);
		this.usedPaths.add(filePath);
		const progressBar = this.newProgressBar(path.basename(filePath), metadata.size);
		try {
			const isIntact = await this.saveFile({ metadata, responseBody, filePath, progressBar });
			if (!isIntact) await this.retryDownload(link, metadata, filePath, progressBar);
		} finally {
			progressBar.instance.stop();
		}

		this.downloadedFiles += 1;
		if (!this.verify) return;
		if (metadata.hash) {
			this.verifiedFiles += 1;
			progressBar.setStatus('verified', metadata.hash.algorithm);
		} else {
			this.unverifiedFiles.add(link);
			progressBar.setStatus('unverified');
		}
	}

	// Requests the direct link and the hash again: the previous ones can be expired or outdated
	private async retryDownload(link: string, previous: IFileMetadata, filePath: string, progressBar: ICustomSingleBar): Promise<void> {
		progressBar.setStatus('retrying');
		progressBar.restart(previous.size);
		const corruptedError = new Error(i18n.__('errors.hashMismatch', { fileName: path.basename(filePath) }));
		try {
			const current = await this.getMetadata(link);
			if (!current) throw corruptedError;
			const metadata = { ...current, hash: current.hash ?? previous.hash };
			const responseBody = await this.requestFile(metadata);
			progressBar.restart(metadata.size);
			const isIntact = await this.saveFile({ metadata, responseBody, filePath, progressBar });
			if (!isIntact) throw corruptedError;
		} catch (error) {
			progressBar.setStatus('corrupted');
			throw error;
		}
	}

	private async requestFile({ url, fileName }: IFileMetadata): Promise<ReadableStream<Uint8Array<ArrayBuffer>>> {
		const response = await fetch(url, {
			headers: this.currentHeaders,
		});
		if (!response.ok) {
			throw new Error(
				i18n.__('errors.failedDownload', {
					fileName,
					responseStatus: String(response.status),
					responseStatusText: response.statusText,
				}),
			);
		}
		if (!response.body) {
			throw new Error(`${i18n.__('errors.emptyResponse')}: ${fileName} ${url}`);
		}
		return response.body;
	}

	// Returns false, without leaving the file on disk, when its hash is not the one that MediaFire has
	private async saveFile({ metadata: { hash }, responseBody, filePath, progressBar }: ISaveFileArgs): Promise<boolean> {
		checkAndCreateFolder(path.dirname(filePath));
		const downloadedHash = await this.writeToDisk({ responseBody, filePath, progressBar, algorithm: hash?.algorithm });
		if (!hash || downloadedHash === hash.value) return true;

		this.deleteFile(filePath);
		return false;
	}

	private newProgressBar(fileName: string, initialSize: number): ICustomSingleBar {
		let startTime = performance.now();
		let totalSize = initialSize;
		const progressBar = this.progressBar.multiBar.create(100, 0);
		progressBar.setTotal(totalSize);

		return {
			update: (downloaded: number) => {
				const elapsedTime = performance.now() - startTime;
				const elapsedFormated = convertMsToTime(elapsedTime);
				const speed = downloaded > 0 ? downloaded / (elapsedTime / 1000) : 0;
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
			instance: progressBar,
			completed() {
				this.update(totalSize);
			},
			restart(newSize: number) {
				startTime = performance.now();
				totalSize = newSize;
				progressBar.setTotal(totalSize);
				this.update(0);
			},
			setStatus: (status: FileStatus, algorithm?: HashAlgorithm) => {
				progressBar.update({ status, algorithm });
			},
		};
	}

	// Returns the hash of the received chunks, calculated while they are written to disk, or null without an algorithm
	private async writeToDisk({ responseBody, filePath, progressBar, algorithm }: IWriteDiskArgs): Promise<string | null> {
		const hasher = algorithm ? createHash(algorithm) : null;
		const fileStream = fs.createWriteStream(filePath);
		const ramBuffer = new PassThrough({
			highWaterMark: this.bufferSize * 1024 * 1024,
		});
		let downloaded = 0;

		const progress = new Transform({
			transform(chunk, _, cb) {
				downloaded += chunk.length;
				hasher?.update(chunk);
				progressBar.update(downloaded);
				cb(null, chunk);
			},
		});

		const downloadPromise = pipeline(responseBody, progress, ramBuffer);
		const writePromise = pipeline(ramBuffer, fileStream);

		try {
			await Promise.all([downloadPromise, writePromise]);
			if (fs.statSync(filePath).size !== downloaded) {
				throw new Error(i18n.__('errors.sizeMismatch', { fileName: path.basename(filePath) }));
			}
			progressBar.completed();
			return hasher ? hasher.digest('hex') : null;
		} catch (error) {
			this.deleteFile(filePath);
			throw error;
		}
	}

	private deleteFile(filePath: string) {
		if (!fs.existsSync(filePath)) return;
		try {
			fs.unlinkSync(filePath);
		} catch (_err) {
			console.warn(`${i18n.__('warnings.deletePartial')}: ${filePath}`);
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
