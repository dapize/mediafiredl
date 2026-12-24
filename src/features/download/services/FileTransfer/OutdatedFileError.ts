// The file on MediaFire is no longer the one that was being downloaded
export class OutdatedFileError extends Error {
	constructor() {
		super();
		this.name = 'OutdatedFileError';
	}
}
