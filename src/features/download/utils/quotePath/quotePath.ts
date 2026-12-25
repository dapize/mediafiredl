import process from 'node:process';

// Quotes the path to prevent the terminal from running its symbols as commands. Single quotes disable all of them
export const quotePath = (filePath: string, platform: string = process.platform): string => {
	if (platform !== 'win32') return `'${filePath.replaceAll("'", "'\\''")}'`;
	// Uses double quotes, the only ones that CMD supports, unless PowerShell interprets a symbol inside them, e.g. a typographic quote
	const isSafe = !/[$`“”„]/.test(filePath);
	return isSafe ? `"${filePath}"` : `'${filePath.replace(/['‘’‚‛]/g, '$&$&')}'`;
};
