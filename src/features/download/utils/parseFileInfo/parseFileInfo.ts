import { getHashAlgorithm } from '../getHashAlgorithm';
import { sanitizeFileName } from '../sanitizeFileName';
import { smartDecode } from '../smartDecode';
import type { IApiFile, IFileInfo } from './parseFileInfo.types.ts';

export const parseFileInfo = ({ filename, size, hash = '' }: IApiFile): IFileInfo | null => {
	if (!filename || !size) return null;
	const algorithm = getHashAlgorithm(hash);
	return {
		fileName: sanitizeFileName(smartDecode(filename)),
		size: Number(size),
		hash: algorithm && { algorithm, value: hash.toLowerCase() },
	};
};
