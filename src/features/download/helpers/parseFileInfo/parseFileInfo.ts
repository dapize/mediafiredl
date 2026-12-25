import { getHashAlgorithm } from '../../utils/getHashAlgorithm';
import { sanitizeFileName } from '../../utils/sanitizeFileName';
import { smartDecode } from '../../utils/smartDecode';
import type { IApiFile, IFileInfo } from './parseFileInfo.types.ts';

export const parseFileInfo = ({ filename, size, hash = '' }: IApiFile): IFileInfo | null => {
	if (!filename || !size) return null;
	// MediaFire uses SHA256, except for its oldest files, which only have the MD5
	const algorithm = getHashAlgorithm(hash);
	return {
		fileName: sanitizeFileName(smartDecode(filename)),
		size: Number(size),
		hash: algorithm && { algorithm, value: hash.toLowerCase() },
	};
};
