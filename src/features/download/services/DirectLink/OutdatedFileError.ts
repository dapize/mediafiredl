import type { IFileMetadata } from '../FileLink';

// Error for a file on MediaFire that differs from the one in the partial file. Has what is known about the new one
export class OutdatedFileError extends Error {
	public readonly changes: Partial<IFileMetadata>;

	constructor(changes: Partial<IFileMetadata>) {
		super();
		this.name = 'OutdatedFileError';
		this.changes = changes;
	}
}
