import process from 'node:process';

// The name of a file can have symbols that the terminal would run as a command. Inside single quotes, it does not run anything
export const quotePath = (filePath: string, platform: string = process.platform): string => {
	if (platform !== 'win32') return `'${filePath.replaceAll("'", "'\\''")}'`;
	// CMD only knows the double quotes, and PowerShell also takes the typographic ones as quotes
	const isSafe = !/[$`“”„]/.test(filePath);
	return isSafe ? `"${filePath}"` : `'${filePath.replace(/['‘’‚‛]/g, '$&$&')}'`;
};
