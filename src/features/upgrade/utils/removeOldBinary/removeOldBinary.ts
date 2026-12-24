import fs from 'node:fs';
import process from 'node:process';

import { getReleaseAssetName } from '../getReleaseAssetName/index.ts';

// Deletes the binary that an upgrade replaced on Windows, where it can not be deleted while it is running
export const removeOldBinary = (binaryPath: string): void => {
	if (process.platform !== 'win32' || !getReleaseAssetName()) return;

	try {
		fs.rmSync(`${binaryPath}.old`, { force: true });
	} catch (_err) {
		// It is still running: the next execution will delete it
	}
};
