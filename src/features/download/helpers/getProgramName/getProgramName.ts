import path from 'node:path';
import process from 'node:process';

// Returns the program as the user wrote it, except for a full path on Windows, as Git Bash and PowerShell always send it. Replaces that path
// with the name of the program, relative to the current directory if it is there
export const getProgramName = (
	{ argv0, execPath, platform }: Pick<NodeJS.Process, 'argv0' | 'execPath' | 'platform'> = process,
	currentPath: string = process.cwd(),
): string => {
	if (platform !== 'win32' || !path.win32.isAbsolute(argv0)) return argv0;
	const fileName = path.win32.basename(execPath);
	return path.win32.relative(currentPath, execPath) === fileName ? `./${fileName}` : 'mediafiredl';
};
