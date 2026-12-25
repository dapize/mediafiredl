import { getHashAlgorithm } from '../../utils/getHashAlgorithm';
import { sanitizeFileName } from '../../utils/sanitizeFileName';
import { smartDecode } from '../../utils/smartDecode';
import type { IApiFile, IFileInfo } from './parseFileInfo.types';

export const parseFileInfo = ({ filename, size, hash = '' }: IApiFile): IFileInfo | null => {
	if (!filename || !size) return null;
	// SHA256, or MD5 in the oldest files of MediaFire
	const algorithm = getHashAlgorithm(hash);
	return {
		fileName: sanitizeFileName(smartDecode(filename)),
		size: Number(size),
		hash: algorithm && { algorithm, value: hash.toLowerCase() },
	};
};
