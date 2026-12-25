import type { HashAlgorithm } from './getHashAlgorithm.types.ts';

// Each algorithm has its own length
export const getHashAlgorithm = (hash: string): HashAlgorithm | null => {
	if (/^[a-f0-9]{64}$/i.test(hash)) return 'sha256';
	if (/^[a-f0-9]{32}$/i.test(hash)) return 'md5';
	return null;
};
