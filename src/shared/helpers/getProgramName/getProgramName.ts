import path from 'node:path';
import process from 'node:process';

import { quoteArgument } from '../../utils/quoteArgument';

type Program = Pick<NodeJS.Process, 'argv0' | 'execPath' | 'platform'>;

// Replaces the full path that Git Bash and PowerShell always send on Windows with the name of the program, relative to the current directory
// if it is there
const getWrittenName = ({ argv0, execPath, platform }: Program, currentPath: string): string => {
	if (platform !== 'win32' || !path.win32.isAbsolute(argv0)) return argv0;
	const fileName = path.win32.basename(execPath);
	return path.win32.relative(currentPath, execPath) === fileName ? `./${fileName}` : 'mediafiredl';
};

// Returns the program as the user wrote it, ready to suggest a command
export const getProgramName = (
	program: Program = { argv0: process.argv0, execPath: process.execPath, platform: process.platform },
	currentPath: string = process.cwd(),
): string => {
	const name = getWrittenName(program, currentPath);
	// Quotes the program only if it has spaces, as PowerShell does not run a quoted one and CMD supports its backslashes
	return name.includes(' ') ? quoteArgument(name, program.platform) : name;
};
