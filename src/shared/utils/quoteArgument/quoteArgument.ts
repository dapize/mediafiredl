import process from 'node:process';

// Allows only the symbols without a special meaning in any terminal
const plainRegex = /^[\p{L}\p{N}_./:=%+-]+$/u;

// Prevents the terminal from running the symbols of the argument as commands. Uses single quotes, which disable them all, except on Windows
export const quoteArgument = (argument: string, platform: string = process.platform): string => {
	if (plainRegex.test(argument)) return argument;
	if (platform !== 'win32') return `'${argument.replaceAll("'", "'\\''")}'`;
	// Uses two backslashes at the end of a folder, as a single one would disable the closing quote
	const text = argument.replace(/\\+$/, '\\\\');
	// Uses double quotes, the only ones that CMD supports, unless PowerShell interprets a symbol inside them, e.g. a typographic quote
	const isSafe = !/[$`“”„]/.test(text);
	return isSafe ? `"${text}"` : `'${text.replace(/['‘’‚‛]/g, '$&$&')}'`;
};
