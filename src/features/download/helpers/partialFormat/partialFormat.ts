import packageJson from '../../../../../package.json' with { type: 'json' };
import type { IPartialHeader, IPartialMetadata } from './partialFormat.types';

export const partialExtension = '.mfdl';

// Size of the header, which replaces the first bytes of the real file until the end of the download
export const headerSize = 4096;

const currentFormat = 2;

// Only published version with the format 1, which does not include the version
const firstVersion = '0.8.0';

// Start of all the formats: a line with its number and, since the format 2, another one with the version of mediafiredl that saved the file.
// It cannot change in any future format, as it allows any version to explain why it cannot continue a newer file
const signatureRegex = /^MFDL (\d+)\n(?:(.*)\n)?/;

const getFormat = (text: string): number => Number(text.match(signatureRegex)?.[1] ?? 0);

export const serializeHeader = (metadata: IPartialMetadata, received: IPartialHeader['received']): Buffer => {
	const getContent = (directLink: string) =>
		Buffer.from(`MFDL ${currentFormat}\n${packageJson.version}\n${JSON.stringify({ ...metadata, directLink, received })}\n`);
	const content = getContent(metadata.directLink);
	const header = Buffer.alloc(headerSize);
	// Leaves out the direct link when it does not fit because of a very long name, as another one can be requested
	(content.length > headerSize ? getContent('') : content).copy(header);
	return header;
};

// Needs the size of the partial file: it is the progress in the format 1, and it limits the one of a file that was not completely copied
export const parseHeader = (header: Buffer, fileSize: number): IPartialHeader | null => {
	const text = header.toString();
	const format = getFormat(text);
	if (!format || format > currentFormat) return null;
	try {
		const isPrevious = format < currentFormat;
		const { received, ...metadata } = JSON.parse(text.split('\n')[isPrevious ? 1 : 2]);
		const ranges: IPartialHeader['received'] = isPrevious ? [[headerSize, fileSize]] : received;
		return {
			metadata,
			received: ranges.filter(([start]) => start < fileSize).map(([start, end]) => [start, Math.min(end, fileSize)]),
			previousVersion: isPrevious ? firstVersion : null,
		};
	} catch (_err) {
		// Incomplete header, e.g. because of a full disk
		return null;
	}
};

// Version of mediafiredl that saved a file with a newer format than the current one, or null when it is not newer
export const getNewerVersion = (header: Buffer): string | null => {
	const text = header.toString();
	return getFormat(text) > currentFormat ? (text.match(signatureRegex)?.[2] ?? '') : null;
};
