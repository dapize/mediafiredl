/** biome-ignore-all lint/suspicious/noControlCharactersInRegex: controlRe matches the control characters, which are not valid in a file name */
/** biome-ignore-all lint/complexity/noUselessEscapeInRegex: illegalRe escapes all its symbols, including the ones that do not need it inside brackets */
import path from 'node:path';

// Limit of 255 bytes of the file systems, minus 10 for the number of a repeated file and the extension of a partial one
const maxLength = 245;

const truncate = (sanitized: string): string => {
	const { name, ext } = path.parse(sanitized);
	const bytes = Buffer.from(name);
	const availableLength = maxLength - Buffer.byteLength(ext);
	if (bytes.length <= availableLength) return sanitized;
	// Leaves out the last character when it is cut, through the "stream" option
	return new TextDecoder().decode(bytes.subarray(0, availableLength), { stream: true }) + ext;
};

const illegalRe = /[\/\?<>\\:\*\|":]/g;
const controlRe = /[\x00-\x1f\x80-\x9f]/g;
const reservedRe = /^\.+$/;
const windowsReservedRe = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;

export const sanitizeFileName = (input: string) => {
	const replacement = '';
	const sanitized = input
		.replace(illegalRe, replacement)
		.replace(controlRe, replacement)
		.replace(reservedRe, replacement)
		.replace(windowsReservedRe, replacement);
	return truncate(sanitized);
};
