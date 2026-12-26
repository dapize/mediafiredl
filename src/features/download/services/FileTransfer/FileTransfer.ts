import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

import { getQuickKey } from '../../helpers/getQuickKey';
import { headerSize } from '../../helpers/partialFormat';
import type { FileStatus, ICustomSingleBar } from '../../ui/ProgressBar';
import { getMissingRanges, splitRanges } from '../../utils/byteRanges';
import { BlockTransfer, type IBlock } from '../BlockTransfer';
import { DirectLink, OutdatedFileError, RetryableError, TooManyRequestsError } from '../DirectLink';
import { FileHasher } from '../FileHasher';
import type { IFileMetadata } from '../FileLink';
import { PartialFile } from '../PartialFile';
import type { ILinkSpeed, SpeedLimiter } from '../SpeedLimiter';
import { CorruptedFileError } from './CorruptedFileError';
import type { IFileConnection, IFileTransferConfig } from './FileTransfer.types';

// Downloads a file with several connections, each one with a different block, which they take in order
export class FileTransfer {
	private static readonly maxRetries = 5;
	private static readonly blockSize = 16 * 1024 ** 2;
	// Time to calculate the hash after the download without showing it, to avoid a flash in the bar
	private static readonly hashDelay = 500;

	private link: string;
	private filePath: string;
	private directLink: DirectLink;
	private partialFile: PartialFile;
	private hasher: FileHasher | null;
	private progressBar: ICustomSingleBar;
	private status?: FileStatus;
	private maxConnections: number;
	private blockSize: number;
	private bufferSize: number;
	private speedLimiter: SpeedLimiter;
	private linkSpeed?: ILinkSpeed;
	private retryDelay: number;
	private stallTimeout: number;
	private replaceTimeout: number;
	private received: number;
	private isReceiving: boolean;
	private blocks: IBlock[];
	private connections: Set<IFileConnection>;
	private transfers: Set<BlockTransfer>;
	private stopped: AbortController;

	constructor(config: IFileTransferConfig) {
		this.link = config.link;
		this.filePath = config.filePath;
		this.directLink = new DirectLink(config);
		this.hasher = null;
		this.progressBar = config.progressBar;
		this.maxConnections = config.connections;
		this.blockSize = config.connections > 1 ? (config.blockSize ?? FileTransfer.blockSize) : Number.POSITIVE_INFINITY;
		this.bufferSize = config.bufferSize * 1024 ** 2;
		this.speedLimiter = config.speedLimiter;
		this.linkSpeed = config.linkSpeed;
		this.retryDelay = config.retryDelay ?? 1000;
		this.stallTimeout = config.stallTimeout ?? 30_000;
		this.replaceTimeout = config.replaceTimeout ?? 5000;
		this.received = 0;
		this.isReceiving = false;
		this.blocks = [];
		this.connections = new Set();
		this.transfers = new Set();
		this.stopped = new AbortController();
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
			await this.close();
			this.partialFile.deleteIfEmpty();
		}
	}

	public saveNow(): void {
		this.partialFile.saveNow();
	}

	private get metadata(): IFileMetadata {
		return this.directLink.metadata;
	}

	private async download(): Promise<boolean> {
		const { hash, size } = this.partialFile.metadata;
		if (this.directLink.isOutdated(hash)) {
			await this.startOverChanged();
		} else if (this.partialFile.downloaded) {
			this.metadata.size = size;
			this.setStatus('resuming');
		} else {
			this.setStatus('connecting');
		}
		return await this.complete();
	}

	private async downloadAgain(): Promise<boolean> {
		this.setStatus('retrying');
		await this.directLink.refresh();
		await this.startOver();
		return await this.complete();
	}

	private async complete(): Promise<boolean> {
		await this.receiveAll();
		const isIntact = await this.checkHash();
		await this.close();
		if (!isIntact) {
			this.partialFile.delete();
			return false;
		}
		this.partialFile.finish(this.metadata.size, this.filePath);
		this.progressBar.completed();
		return true;
	}

	private async checkHash(): Promise<boolean> {
		if (!this.hasher) return true;
		const timer = setTimeout(() => this.setStatus('checking'), FileTransfer.hashDelay);
		try {
			return (await this.hasher.digest()) === this.metadata.hash?.value;
		} finally {
			clearTimeout(timer);
		}
	}

	private async receiveAll(): Promise<void> {
		while (true) {
			this.partialFile.startSaving();
			this.hasher = this.metadata.hash && new FileHasher(this.metadata.hash.algorithm, this.partialFile);
			try {
				return await this.receiveBlocks();
			} catch (error) {
				if (!(error instanceof OutdatedFileError)) throw error;
				Object.assign(this.metadata, error.changes);
				await this.startOverChanged();
			}
		}
	}

	// Ends when all the connections do, even if one of them fails, so that nothing is written to the file later
	private async receiveBlocks(): Promise<void> {
		this.received = this.partialFile.downloaded;
		this.isReceiving = false;
		this.blocks = this.getBlocks();
		this.stopped = new AbortController();
		// Requests the start of a file that continues in an additional connection, as it is very small and the hash needs it
		const hasAdditional = Boolean(this.blocks[0].isStart);
		const total = Math.min(this.maxConnections + (hasAdditional ? 1 : 0), this.blocks.length);
		const bufferSize = Math.floor(this.bufferSize / total);
		await Promise.all(Array.from({ length: total }, (_, index) => this.runConnection(hasAdditional && !index, bufferSize)));
		if (this.stopped.signal.aborted) throw this.stopped.signal.reason;
	}

	private getBlocks(): IBlock[] {
		const { size } = this.metadata;
		const parts = splitRanges(getMissingRanges(this.partialFile.received, size), this.blockSize);
		if (!this.received && parts.length < 2) return [{ position: 0, end: size, isWholeFile: true }];
		return parts.map(([position, end]) => ({ position, end, isStart: this.received > 0 && end === headerSize }));
	}

	private async runConnection(isAdditional: boolean, bufferSize: number): Promise<void> {
		const connection: IFileConnection = { block: this.blocks[0], isAdditional, isReconnecting: false };
		this.connections.add(connection);
		try {
			let isAdmitted = true;
			while (isAdmitted && this.blocks.length && !this.stopped.signal.aborted) {
				connection.block = this.blocks.shift() as IBlock;
				isAdmitted = (await this.receiveBlock(connection, bufferSize)) && !isAdditional;
			}
		} catch (error) {
			this.stop(error);
		} finally {
			this.connections.delete(connection);
			this.showReconnection('reconnecting');
		}
	}

	private hasOthers(connection: IFileConnection): boolean {
		return [...this.connections].some((other) => other !== connection && !other.isAdditional);
	}

	// Keeps only the first error, as the others are a consequence of closing all the connections
	private stop(error: unknown): void {
		if (this.stopped.signal.aborted) return;
		this.stopped.abort(error);
		for (const transfer of this.transfers) transfer.abort();
	}

	// Returns whether the connection can continue with another block, which depends on the ones that MediaFire admits
	private async receiveBlock(connection: IFileConnection, bufferSize: number): Promise<boolean> {
		const { block } = connection;
		// Includes the position of the block, as the start of the file does not count for the progress
		const getProgress = () => this.received + block.position;
		let failures = 0;
		let lastProgress = getProgress();
		while (true) {
			try {
				await this.transferBlock(connection, bufferSize);
				return true;
			} catch (error) {
				if (!(error instanceof RetryableError) || this.stopped.signal.aborted) throw error;
				if (error instanceof TooManyRequestsError && this.hasOthers(connection)) {
					// Leaves the block to the other connections
					this.blocks.unshift(block);
					return false;
				}
				// Starts counting again if the file advanced through any of its connections
				failures = getProgress() > lastProgress ? 1 : failures + 1;
				lastProgress = getProgress();
				if (failures > FileTransfer.maxRetries) throw error;
				await this.waitToReconnect(connection, failures);
				if (this.stopped.signal.aborted) return false;
			}
		}
	}

	private async transferBlock(connection: IFileConnection, bufferSize: number): Promise<void> {
		const { block } = connection;
		const transfer = new BlockTransfer({
			block,
			directLink: this.directLink,
			partialFile: this.partialFile,
			bufferSize,
			speedLimiter: this.speedLimiter,
			linkSpeed: this.linkSpeed,
			stallTimeout: this.stallTimeout,
			onConnected: () => this.showReceiving(connection),
			onData: (bytes) => {
				if (block.isStart) return;
				this.received += bytes;
				this.progressBar.update(this.received);
			},
		});
		this.transfers.add(transfer);
		this.replaceStalled();
		try {
			await transfer.run();
		} catch (error) {
			if (!transfer.isReplaced || this.stopped.signal.aborted) throw error;
			// Continues the block with another connection, without counting it as a failure
			block.wasReplaced = true;
			await this.transferBlock(connection, bufferSize);
		} finally {
			this.transfers.delete(transfer);
		}
	}

	// Closes sooner the connections without data when there are no more blocks to take, as the end of the file only depends on them. Each block
	// allows it once, so that a bad line keeps the usual time to answer
	private replaceStalled(): void {
		if (this.blocks.length || this.maxConnections === 1) return;
		for (const transfer of this.transfers) transfer.replaceAfter(this.replaceTimeout);
	}

	private showReceiving(connection: IFileConnection): void {
		connection.isReconnecting = false;
		const { url: directLink, size } = this.metadata;
		this.partialFile.update({ directLink, size });
		// Starts to measure the speed with the first response
		if (!this.isReceiving) this.progressBar.restart(size, this.received);
		this.isReceiving = true;
		// Keeps the status of a download that starts over, which shows its reason
		if (this.status === 'connecting' || this.status === 'resuming' || this.status === 'reconnecting') this.setStatus();
	}

	private async waitToReconnect(connection: IFileConnection, failures: number): Promise<void> {
		connection.isReconnecting = true;
		this.showReconnection('reconnecting');
		await wait(this.retryDelay * 2 ** (failures - 1), undefined, { signal: this.stopped.signal }).catch(() => {});
		this.showReconnection(this.received ? 'resuming' : 'connecting');
	}

	// Shows the reconnection only if there are no other connections, as the download continues with them
	private showReconnection(status: FileStatus): void {
		const connections = [...this.connections];
		if (connections.length && connections.every(({ isReconnecting }) => isReconnecting)) this.setStatus(status);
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
		await this.close();
		this.partialFile = this.createPartialFile(this.partialFile.filePath);
		this.progressBar.restart(this.metadata.size, 0);
	}

	private async close(): Promise<void> {
		await this.hasher?.stop();
		await this.partialFile.stopSaving();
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
