import { createHash, type Hash } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';

import type { HashAlgorithm } from '../../utils/getHashAlgorithm';
import type { PartialFile } from '../PartialFile';

// Calculates the hash of a file during its download. Reads it in order from the disk, up to where it is complete from its beginning
export class FileHasher {
	private static readonly interval = 100;
	private static readonly bufferSize = 1024 ** 2;

	private partialFile: PartialFile;
	private hash: Hash;
	private position: number;
	private isStopped: boolean;
	private downloaded: PromiseWithResolvers<void>;
	private isDownloaded: boolean;
	private reading: Promise<void>;

	constructor(algorithm: HashAlgorithm, partialFile: PartialFile) {
		this.partialFile = partialFile;
		this.hash = createHash(algorithm);
		this.position = 0;
		this.isStopped = false;
		this.downloaded = Promise.withResolvers();
		this.isDownloaded = false;
		this.reading = this.read();
		// Leaves the error for the end of the download, which waits for the hash
		this.reading.catch(() => {});
	}

	// Waits for the bytes left, once all of them are on the disk
	public async digest(): Promise<string> {
		this.isDownloaded = true;
		this.downloaded.resolve();
		await this.reading;
		return this.hash.digest('hex');
	}

	public async stop(): Promise<void> {
		this.isStopped = true;
		this.downloaded.resolve();
		await this.reading.catch(() => {});
	}

	private async read(): Promise<void> {
		const buffer = Buffer.allocUnsafe(FileHasher.bufferSize);
		while (!this.isStopped) {
			const available = this.partialFile.completeSize - this.position;
			if (available > 0) {
				const length = await this.partialFile.read(buffer.subarray(0, available), this.position);
				this.hash.update(buffer.subarray(0, length));
				this.position += length;
			} else {
				if (this.isDownloaded) return;
				await Promise.race([wait(FileHasher.interval), this.downloaded.promise]);
			}
		}
	}
}
