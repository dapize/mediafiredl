import type { HashAlgorithm } from './getHashAlgorithm.types.ts';

// MediaFire uses SHA256, except for its oldest files, which only have the MD5
export const getHashAlgorithm = (hash: string): HashAlgorithm | null => {
	if (/^[a-f0-9]{64}$/i.test(hash)) return 'sha256';
	if (/^[a-f0-9]{32}$/i.test(hash)) return 'md5';
	return null;
};
