import { createHash, type Hash } from 'node:crypto';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as wait } from 'node:timers/promises';

import { i18n } from '@i18n/i18n';

import { getQuickKey } from '../../helpers/getQuickKey';
import type { IHeaders } from '../../helpers/headers';
import { headerSize } from '../../helpers/partialFormat';
import type { FileStatus, ICustomSingleBar } from '../../ui/ProgressBar';
import { withStallTimeout } from '../../utils/withStallTimeout';
import type { IFileMetadata } from '../FileLink';
import { PartialFile } from '../PartialFile';
import type { ILinkSpeed, SpeedLimiter } from '../SpeedLimiter';
import { CorruptedFileError } from './CorruptedFileError';
import type { IFileTransferConfig } from './FileTransfer.types';
import { OutdatedFileError } from './OutdatedFileError';
import { RetryableError } from './RetryableError';

export class FileTransfer {
	private static readonly maxRetries = 5;

	private link: string;
	private filePath: string;
	private metadata: IFileMetadata;
	private partialFile: PartialFile;
	private progressBar: ICustomSingleBar;
	private status?: FileStatus;
	private headers: IHeaders;
	private bufferSize: number;
	private speedLimiter: SpeedLimiter;
	private linkSpeed?: ILinkSpeed;
	private allowedBytes: number;
	private retryDelay: number;
	private stallTimeout: number;
	private getMetadata: () => Promise<IFileMetadata | null>;
	private received: number;
	private start: Buffer;
	private hasher: Hash | null;

	constructor(config: IFileTransferConfig) {
		this.link = config.link;
		this.filePath = config.filePath;
		this.metadata = { ...config.metadata };
		this.progressBar = config.progressBar;
		this.headers = config.headers;
		this.bufferSize = config.bufferSize;
		this.speedLimiter = config.speedLimiter;
		this.linkSpeed = config.linkSpeed;
		this.allowedBytes = 0;
		this.retryDelay = config.retryDelay ?? 1000;
		this.stallTimeout = config.stallTimeout ?? 30_000;
		this.getMetadata = config.getMetadata;
		this.received = 0;
		this.start = Buffer.alloc(0);
		this.hasher = config.metadata.hash && createHash(config.metadata.hash.algorithm);
		this.partialFile = config.partialFile ?? this.createPartialFile(config.filePath);
	}

	public get downloaded(): number {
		return this.partialFile.downloaded;
	}

	public async run(): Promise<void> {
		try {
			const isIntact = (await this.download()) || (await this.downloadAgain());
			if (!isIntact) throw new CorruptedFileError(path.basename(this.filePath));
		} finally {
			await this.partialFile.stop();
			this.partialFile.deleteIfEmpty();
		}
	}

	public saveNow(): void {
		this.partialFile.saveNow();
	}

	private async download(): Promise<boolean> {
		const { hash, size } = this.partialFile.metadata;
		if (this.isOutdated(hash)) {
			await this.startOverChanged();
		} else if (this.partialFile.downloaded) {
			this.metadata.size = size;
			this.setStatus('resuming');
		} else {
			this.setStatus('connecting');
		}
		return await this.complete();
	}

	// Requests the direct link and the hash again, as the previous ones can be expired or outdated
	private async downloadAgain(): Promise<boolean> {
		this.setStatus('retrying');
		const current = await this.getMetadata();
		if (!current) throw new Error(i18n.__('errors.linkUnavailable'));
		this.metadata = { ...current, hash: current.hash ?? this.metadata.hash };
		await this.startOver();
		return await this.complete();
	}

	private async complete(): Promise<boolean> {
		this.partialFile.start();
		await this.receiveAll();
		await this.partialFile.stop();
		if (this.hasher && this.hasher.digest('hex') !== this.metadata.hash?.value) {
			this.partialFile.delete();
			return false;
		}
		this.partialFile.finish(this.start, this.metadata.size, this.filePath);
		this.progressBar.completed();
		return true;
	}

	private async receiveAll(): Promise<void> {
		let failures = 0;
		let isComplete = false;
		while (!isComplete) {
			const previouslyReceived = this.received;
			const controller = new AbortController();
			try {
				const response = await this.requestRest(controller);
				if (response) await this.receive(response, controller);
				isComplete = true;
			} catch (error) {
				controller.abort();
				if (error instanceof OutdatedFileError) {
					await this.startOverChanged();
					this.partialFile.start();
					continue;
				}
				if (!(error instanceof RetryableError)) throw error;
				failures = this.received > previouslyReceived ? 1 : failures + 1;
				if (failures > FileTransfer.maxRetries) throw error;
				this.setStatus('reconnecting');
				await wait(this.retryDelay * 2 ** (failures - 1));
				this.setStatus(this.received || this.partialFile.downloaded ? 'resuming' : 'connecting');
			}
		}
	}

	private async requestRest(controller: AbortController): Promise<Response | undefined> {
		if (this.received < this.partialFile.downloaded) return await this.restore(controller);
		if (this.received && this.received >= this.metadata.size) return undefined;
		const [response] = await this.request([this.received ? `bytes=${this.received}-` : null], controller);
		return response;
	}

	// Recovers the state of the partial file: the bytes replaced by its header and the hash of the received ones. Also requests the bytes
	// left, to receive them as soon as the hash is ready
	private async restore(controller: AbortController): Promise<Response | undefined> {
		const { downloaded } = this.partialFile;
		const ranges = [`bytes=0-${headerSize - 1}`];
		if (downloaded < this.metadata.size) ranges.push(`bytes=${downloaded}-`);
		const [startResponse, restResponse] = await this.request(ranges, controller);
		const start = await this.waitForData(startResponse.arrayBuffer(), controller).catch((error) => {
			throw this.createLostConnection(error);
		});
		this.resetReceived();
		this.start = Buffer.from(start);
		if (this.hasher) {
			this.hasher.update(this.start);
			for await (const chunk of this.partialFile.createReadStream()) this.hasher.update(chunk);
		}
		this.received = downloaded;
		this.progressBar.restart(this.metadata.size, this.received);
		return restResponse;
	}

	private async receive(response: Response, controller: AbortController): Promise<void> {
		// Keeps the status of a download that starts over, which shows its reason
		if (this.status === 'connecting' || this.status === 'resuming') this.setStatus();
		// Exact size of the file, which is rounded on the page
		if (!this.received) this.metadata.size = Number(response.headers.get('Content-Length')) || this.metadata.size;
		const { url: directLink, size } = this.metadata;
		this.partialFile.update({ directLink, size });
		if (!this.received) this.progressBar.restart(size, 0);

		let lostConnection: RetryableError | null = null;
		const chunks = this.readChunks(response, controller, (error) => {
			lostConnection = error;
		});
		const ramBuffer = new PassThrough({ highWaterMark: this.bufferSize * 1024 * 1024 });
		await pipeline(chunks, ramBuffer, this.partialFile.createWriteStream(this.received));
		if (lostConnection) throw lostConnection;
		if (this.received < size) throw this.createLostConnection(new Error(i18n.__('errors.incompleteDownload')));
		// Exact size when the response has no Content-Length
		this.metadata.size = this.received;
	}

	// Ends without throwing when the connection is lost, to allow the writing of the chunks in RAM to the disk
	private async *readChunks(
		response: Response,
		controller: AbortController,
		onLostConnection: (error: RetryableError) => void,
	): AsyncGenerator<Uint8Array> {
		const reader = (response.body as ReadableStream<Uint8Array>).getReader();
		try {
			while (true) {
				const { done, value } = await this.waitForData(reader.read(), controller);
				if (done) return;
				for await (const chunk of this.limitSpeed(value)) {
					this.hasher?.update(chunk);
					const startBytes = chunk.subarray(0, Math.max(0, headerSize - this.received));
					if (startBytes.length) this.start = Buffer.concat([this.start, startBytes]);
					this.received += chunk.length;
					this.progressBar.update(this.received);
					if (startBytes.length < chunk.length) yield chunk.subarray(startBytes.length);
				}
			}
		} catch (error) {
			onLostConnection(this.createLostConnection(error));
		} finally {
			controller.abort();
		}
	}

	private async *limitSpeed(data: Uint8Array): AsyncGenerator<Uint8Array> {
		let pending = data;
		while (pending.length) {
			// Accumulates the shares, including the fraction of a byte left, until they allow at least one byte
			while (this.allowedBytes < 1) this.allowedBytes += await this.speedLimiter.take(this.linkSpeed);
			const chunk = pending.subarray(0, this.allowedBytes);
			this.allowedBytes -= chunk.length;
			pending = pending.subarray(chunk.length);
			yield chunk;
		}
	}

	// Requests several ranges at the same time, in which null is the whole file
	private async request(ranges: (string | null)[], controller: AbortController): Promise<Response[]> {
		const fetchRanges = () => Promise.all(ranges.map((range) => this.fetchFile(range, controller)));
		let responses = await fetchRanges();
		if (!responses.every((response, index) => this.isFile(response, ranges[index]))) {
			await Promise.all(responses.map((response) => response.body?.cancel()));
			await this.renewLink();
			responses = await fetchRanges();
		}
		for (const [index, range] of ranges.entries()) this.checkResponse(responses[index], range);
		return responses;
	}

	private checkResponse(response: Response, range: string | null): void {
		if (!this.isFile(response, range)) {
			const { status, statusText } = response;
			const { fileName } = this.metadata;
			const message = i18n.__('errors.failedDownload', { fileName, responseStatus: String(status), responseStatusText: statusText });
			throw status >= 500 ? new RetryableError(message) : new Error(message);
		}
		const totalSize = response.headers.get('Content-Range')?.split('/')[1];
		if (range && Number(totalSize) !== this.metadata.size) throw new OutdatedFileError();
	}

	private async fetchFile(range: string | null, controller: AbortController): Promise<Response> {
		const headers = range ? { ...this.headers, Range: range } : this.headers;
		try {
			return await this.waitForData(fetch(this.metadata.url, { headers, signal: controller.signal }), controller);
		} catch (error) {
			throw this.createLostConnection(error);
		}
	}

	private waitForData<T>(operation: Promise<T>, controller: AbortController): Promise<T> {
		return withStallTimeout(operation, controller, this.stallTimeout, i18n.__('errors.noData'));
	}

	private createLostConnection(cause: unknown): RetryableError {
		const reason = cause instanceof Error ? cause.message : String(cause);
		return new RetryableError(i18n.__('errors.connectionLost', { reason }));
	}

	// Rules out the page of an expired direct link, which also has a correct status
	private isFile({ status, url }: Response, range: string | null): boolean {
		return status === (range ? 206 : 200) && !url.includes('/download_repair.php');
	}

	private async renewLink(): Promise<void> {
		const current = await this.getMetadata().catch((error: unknown) => {
			throw new RetryableError(error instanceof Error ? error.message : String(error));
		});
		if (!current) throw new Error(i18n.__('errors.linkUnavailable'));
		if (this.isOutdated(current.hash)) {
			this.metadata = current;
			throw new OutdatedFileError();
		}
		this.metadata.url = current.url;
	}

	private isOutdated(hash: IFileMetadata['hash']): boolean {
		return Boolean(hash && this.metadata.hash && hash.value !== this.metadata.hash.value);
	}

	private async startOverChanged(): Promise<void> {
		await this.startOver();
		this.setStatus('changed');
	}

	private setStatus(status?: FileStatus): void {
		this.status = status;
		this.progressBar.setStatus(status);
	}

	private async startOver(): Promise<void> {
		await this.partialFile.stop();
		this.partialFile = this.createPartialFile(this.partialFile.filePath);
		this.resetReceived();
		this.progressBar.restart(this.metadata.size, 0);
	}

	private resetReceived(): void {
		this.received = 0;
		this.start = Buffer.alloc(0);
		this.hasher = this.metadata.hash && createHash(this.metadata.hash.algorithm);
	}

	private createPartialFile(filePath: string): PartialFile {
		const { url, fileName, size, hash } = this.metadata;
		return PartialFile.create(filePath, {
			link: this.link,
			directLink: url,
			quickKey: getQuickKey(this.link),
			fileName,
			size,
			hash,
			startedAt: new Date().toISOString(),
		});
	}
}
