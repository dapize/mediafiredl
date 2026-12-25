import fs from 'node:fs';
import path from 'node:path';

import { i18n } from '@i18n/i18n.ts';

import { headerSize, type IPartialMetadata, parseHeader, partialExtension, serializeHeader } from '../../helpers/partialFormat';
import { checkAndCreateFolder } from '../../utils/checkAndCreateFolder';

// A download in progress: a header with its metadata, and the received bytes in the same position as in the real file
export class PartialFile {
	public readonly path: string;
	public metadata: IPartialMetadata;

	private constructor(partialPath: string, metadata: IPartialMetadata) {
		this.path = partialPath;
		this.metadata = metadata;
	}

	public static create(filePath: string, metadata: IPartialMetadata): PartialFile {
		const partialPath = `${filePath}${partialExtension}`;
		checkAndCreateFolder(path.dirname(partialPath));
		fs.writeFileSync(partialPath, serializeHeader(metadata));
		return new PartialFile(partialPath, metadata);
	}

	// Returns null when the file does not exist or is not a partial file
	public static open(partialPath: string): PartialFile | null {
		if (!fs.existsSync(partialPath)) return null;
		const header = Buffer.alloc(headerSize);
		const file = fs.openSync(partialPath, 'r');
		fs.readSync(file, header, 0, headerSize, 0);
		fs.closeSync(file);
		const metadata = parseHeader(header);
		return metadata && new PartialFile(partialPath, metadata);
	}

	public get filePath(): string {
		return this.path.slice(0, -partialExtension.length);
	}

	// Received bytes of the real file, which are the size of the partial one, or none when it only has the header
	public get downloaded(): number {
		const { size } = fs.statSync(this.path);
		return size > headerSize ? size : 0;
	}

	public update(changes: Partial<IPartialMetadata>): void {
		this.metadata = { ...this.metadata, ...changes };
		this.writeStart(serializeHeader(this.metadata));
	}

	// Without the bytes that the header replaces
	public createReadStream(): fs.ReadStream {
		return fs.createReadStream(this.path, { start: headerSize });
	}

	public createWriteStream(position: number): fs.WriteStream {
		return fs.createWriteStream(this.path, { flags: 'r+', start: Math.max(headerSize, position) });
	}

	// Replaces the header with the first bytes of the real file, which takes its final name
	public finish(start: Buffer, size: number, filePath: string): void {
		if (size > headerSize && this.downloaded !== size) {
			throw new Error(i18n.__('errors.sizeMismatch', { fileName: path.basename(filePath) }));
		}
		this.writeStart(start);
		fs.truncateSync(this.path, size);
		try {
			fs.renameSync(this.path, filePath);
		} catch (error) {
			// Windows does not allow it while another program has the file open, e.g. to copy it
			this.writeStart(serializeHeader(this.metadata));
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

	private writeStart(content: Buffer): void {
		const file = fs.openSync(this.path, 'r+');
		fs.writeSync(file, content, 0, content.length, 0);
		fs.closeSync(file);
	}
}
