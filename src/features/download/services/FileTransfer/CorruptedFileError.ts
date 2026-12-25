import { i18n } from '@i18n/i18n';

export class CorruptedFileError extends Error {
	constructor(fileName: string) {
		super(i18n.__('errors.hashMismatch', { fileName }));
		this.name = 'CorruptedFileError';
	}
}
