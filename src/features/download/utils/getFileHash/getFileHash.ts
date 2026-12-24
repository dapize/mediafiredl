import { createHash } from 'node:crypto';
import fs from 'node:fs';

import type { HashAlgorithm } from '../getHashAlgorithm';

export const getFileHash = async (filePath: string, algorithm: HashAlgorithm): Promise<string> => {
	const hasher = createHash(algorithm);
	for await (const chunk of fs.createReadStream(filePath, { highWaterMark: 1024 * 1024 })) hasher.update(chunk);
	return hasher.digest('hex');
};
