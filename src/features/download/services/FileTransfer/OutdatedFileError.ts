// Error for a file on MediaFire that differs from the one in the partial file
export class OutdatedFileError extends Error {
	constructor() {
		super();
		this.name = 'OutdatedFileError';
	}
}
