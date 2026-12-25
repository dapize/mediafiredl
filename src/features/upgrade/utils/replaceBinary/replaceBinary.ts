import fs from 'node:fs';
import process from 'node:process';

export const replaceBinary = (binaryPath: string, newBinaryPath: string): void => {
	if (process.platform !== 'win32') {
		fs.renameSync(newBinaryPath, binaryPath);
		return;
	}

	// Renames the running binary, as Windows does not allow overwriting it
	const oldBinaryPath = `${binaryPath}.old`;
	fs.renameSync(binaryPath, oldBinaryPath);
	try {
		fs.renameSync(newBinaryPath, binaryPath);
	} catch (error) {
		fs.renameSync(oldBinaryPath, binaryPath);
		throw error;
	}
};
