import process from 'node:process';

// Quotes the path to prevent the terminal from running its symbols as commands. Single quotes disable all of them
export const quotePath = (filePath: string, platform: string = process.platform): string => {
	if (platform !== 'win32') return `'${filePath.replaceAll("'", "'\\''")}'`;
	// CMD only supports double quotes, and PowerShell also supports the typographic ones
	const isSafe = !/[$`“”„]/.test(filePath);
	return isSafe ? `"${filePath}"` : `'${filePath.replace(/['‘’‚‛]/g, '$&$&')}'`;
};
