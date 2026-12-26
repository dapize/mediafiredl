import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { promisify } from 'node:util';

import { i18n } from '@i18n/i18n';

import {
	getNewerVersion,
	headerSize,
	type IPartialHeader,
	type IPartialMetadata,
	parseHeader,
	partialExtension,
	serializeHeader,
} from '../../helpers/partialFormat';
import { type ByteRange, getMissingRanges, getRangesSize, joinRanges } from '../../utils/byteRanges';
import { checkAndCreateFolder } from '../../utils/checkAndCreateFolder';
import type { IPartialWrite } from './PartialFile.types';

const flushToDisk = (file: number): Promise<void> => promisify(fs.fsync)(file);
const readFromDisk = promisify(fs.read);

// A download in progress: a header with its metadata and its progress, and the received bytes in the same position as in the real file
export class PartialFile {
	private static readonly saveInterval = 1000;

	public readonly path: string;
	public metadata: IPartialMetadata;
	// Version of mediafiredl whose format was replaced with the current one
	public convertedFrom: string | null;
	private previousVersion: string | null;
	private savedRanges: ByteRange[];
	private writes: Set<IPartialWrite>;
	// First bytes of the real file, which stay in RAM until the end because the header takes their place
	private firstBytes: Buffer;
	private firstBytesSize: number;
	private file: number | null;
	private saving: Promise<void>;
	private savingController: AbortController;

	private constructor(partialPath: string, { metadata, received, previousVersion }: IPartialHeader) {
		this.path = partialPath;
		this.metadata = metadata;
		this.convertedFrom = null;
		this.previousVersion = previousVersion;
		this.savedRanges = received;
		this.writes = new Set();
		this.firstBytes = Buffer.alloc(headerSize);
		this.firstBytesSize = 0;
		this.file = null;
		this.saving = Promise.resolve();
		this.savingController = new AbortController();
	}

	public static create(filePath: string, metadata: IPartialMetadata): PartialFile {
		const partialPath = `${filePath}${partialExtension}`;
		checkAndCreateFolder(path.dirname(partialPath));
		fs.writeFileSync(partialPath, serializeHeader(metadata, []));
		return new PartialFile(partialPath, { metadata, received: [], previousVersion: null });
	}

	public static open(partialPath: string): PartialFile | null {
		const header = PartialFile.readHeader(partialPath);
		const content = header && parseHeader(header, fs.statSync(partialPath).size);
		return content && new PartialFile(partialPath, content);
	}

	// Version that saved the file in a format that this one does not know, or null when it is not a newer partial file
	public static getNewerVersion(partialPath: string): string | null {
		const header = PartialFile.readHeader(partialPath);
		return header && getNewerVersion(header);
	}

	private static readHeader(partialPath: string): Buffer | null {
		if (!fs.existsSync(partialPath)) return null;
		const header = Buffer.alloc(headerSize);
		const file = fs.openSync(partialPath, 'r');
		fs.readSync(file, header, 0, headerSize, 0);
		fs.closeSync(file);
		return header;
	}

	public get filePath(): string {
		return this.path.slice(0, -partialExtension.length);
	}

	// Parts of the real file that are already written, without the ones still in RAM
	public get received(): ByteRange[] {
		const writes = [...this.writes];
		this.savedRanges = joinRanges([
			...this.savedRanges,
			...writes.map(({ start, stream }): ByteRange => [start, start + stream.bytesWritten]),
		]);
		for (const write of writes) if (write.stream.writableFinished) this.writes.delete(write);
		return this.savedRanges;
	}

	// Received bytes of the real file. Includes the ones replaced by the header, although they are requested again to continue the download
	public get downloaded(): number {
		const { received } = this;
		return getRangesSize(received) + (received[0]?.[0] === headerSize ? headerSize : 0);
	}

	// Size of the part of the real file that is complete from its beginning
	public get completeSize(): number {
		const [first] = this.received;
		return this.firstBytesSize === headerSize && first?.[0] === headerSize ? first[1] : this.firstBytesSize;
	}

	// Prepares the file to receive data and saves its progress every second
	public startSaving(): void {
		this.file = fs.openSync(this.path, 'r+');
		if (this.previousVersion) this.convert(this.previousVersion);
		this.savingController = new AbortController();
		this.saving = this.saveRegularly(this.savingController.signal);
		// Leaves the error for the end of the download, which waits for the last saving
		this.saving.catch(() => {});
	}

	// Saves the last progress and closes the file, so that nothing else is written to it
	public async stopSaving(): Promise<void> {
		if (this.file === null) return;
		this.savingController.abort();
		try {
			await this.saving;
			await this.save(this.file);
		} finally {
			fs.closeSync(this.file);
			this.file = null;
		}
	}

	// Saves the progress without waiting, for the immediate exit of the program
	public saveNow(): void {
		if (this.file === null) return;
		const { received } = this;
		fs.fsyncSync(this.file);
		this.writeHeader(this.file, received);
	}

	// Changes the metadata, which is written to the disk with the next progress
	public update(changes: Partial<IPartialMetadata>): void {
		this.metadata = { ...this.metadata, ...changes };
	}

	// Keeps in RAM the bytes of a chunk that belong to the place of the header, and returns how many they are
	public keepStart(chunk: Uint8Array, position: number): number {
		if (position >= headerSize) return 0;
		const bytes = chunk.subarray(0, headerSize - position);
		this.firstBytes.set(bytes, position);
		this.firstBytesSize = position + bytes.length;
		return bytes.length;
	}

	// Reads a part of the real file that is already received, and returns the number of bytes
	public async read(buffer: Buffer, position: number): Promise<number> {
		if (position < headerSize) return this.firstBytes.copy(buffer, 0, position, this.firstBytesSize);
		const { bytesRead } = await readFromDisk(this.file as number, buffer, 0, buffer.length, position);
		return bytesRead;
	}

	public createWriteStream(position: number): fs.WriteStream {
		const start = Math.max(headerSize, position);
		const stream = fs.createWriteStream(this.path, { fd: this.file as number, start, autoClose: false });
		this.writes.add({ start, stream });
		return stream;
	}

	// Replaces the header with the first bytes of the real file, which takes its final name
	public finish(size: number, filePath: string): void {
		const isReceived = !getMissingRanges([[0, this.firstBytesSize], ...this.received], size).length;
		const isComplete = isReceived && fs.statSync(this.path).size >= size;
		if (!isComplete) throw new Error(i18n.__('errors.sizeMismatch', { fileName: path.basename(filePath) }));
		this.writeStart(this.firstBytes);
		fs.truncateSync(this.path, size);
		try {
			fs.renameSync(this.path, filePath);
		} catch (error) {
			// Restores the header after a failed rename, e.g. on Windows with the file open in another program
			this.writeStart(serializeHeader(this.metadata, this.received));
			throw error;
		}
	}

	public deleteIfEmpty(): void {
		if (fs.existsSync(this.path) && !this.downloaded) this.delete();
	}

	public delete(): void {
		try {
			fs.unlinkSync(this.path);
		} catch (_err) {
			console.warn(`${i18n.__('warnings.deletePartial')}: ${this.path}`);
		}
	}

	// Replaces the header of a previous format. Ensures that it is on the disk before any other data, as the previous format counts as received
	// everything up to the end of the file, including the gaps between the parts
	private convert(previousVersion: string): void {
		this.writeHeader(this.file as number, this.savedRanges);
		fs.fsyncSync(this.file as number);
		this.convertedFrom = previousVersion;
		this.previousVersion = null;
	}

	private async saveRegularly(signal: AbortSignal): Promise<void> {
		while (!signal.aborted) {
			await wait(PartialFile.saveInterval, undefined, { signal }).catch(() => {});
			if (!signal.aborted) await this.save(this.file as number);
		}
	}

	// Ensures that the received bytes are on the disk before saving them as such, so that a power cut never leaves progress without its data
	private async save(file: number): Promise<void> {
		const { received } = this;
		await flushToDisk(file);
		this.writeHeader(file, received);
	}

	private writeHeader(file: number, received: ByteRange[]): void {
		fs.writeSync(file, serializeHeader(this.metadata, received), 0, headerSize, 0);
	}

	private writeStart(content: Buffer): void {
		const file = fs.openSync(this.path, 'r+');
		fs.writeSync(file, content, 0, content.length, 0);
		fs.closeSync(file);
	}
}
