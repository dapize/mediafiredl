import type { IPartialMetadata } from './partialFormat.types';

export const partialExtension = '.mfdl';

// Size of the header, which replaces the first bytes of the real file until the end of the download
export const headerSize = 4096;

// The number is the version of the format
const signature = 'MFDL 1\n';

export const serializeHeader = (metadata: IPartialMetadata): Buffer => {
	const header = Buffer.alloc(headerSize);
	header.write(`${signature}${JSON.stringify(metadata)}\n`);
	return header;
};

export const parseHeader = (header: Buffer): IPartialMetadata | null => {
	const text = header.toString();
	if (!text.startsWith(signature)) return null;
	try {
		return JSON.parse(text.slice(signature.length, text.indexOf('\0')));
	} catch (_err) {
		// Incomplete header, e.g. because of a full disk
		return null;
	}
};
