import fs from 'node:fs';
import process from 'node:process';

export const replaceBinary = (binaryPath: string, newBinaryPath: string): void => {
	if (process.platform !== 'win32') {
		fs.renameSync(newBinaryPath, binaryPath);
		return;
	}

	// Windows does not allow overwriting a running binary, but it does allow renaming it
	const oldBinaryPath = `${binaryPath}.old`;
	fs.renameSync(binaryPath, oldBinaryPath);
	try {
		fs.renameSync(newBinaryPath, binaryPath);
	} catch (error) {
		fs.renameSync(oldBinaryPath, binaryPath);
		throw error;
	}
};
