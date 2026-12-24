import type { IPartialMetadata } from './partialFormat.types.ts';

export const partialExtension = '.mfdl';

// The header takes the place of the first bytes of the real file, which are written when the download finishes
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
		// The disk got full while the header was being written
		return null;
	}
};
