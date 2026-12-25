import chalk from 'chalk';

import { i18n } from '@i18n/i18n';

import { getContinueArgs, type ISingleFile } from '../../helpers/getContinueArgs';
import { getProgramName } from '../../helpers/getProgramName';
import { quoteArgument } from '../../utils/quoteArgument';

// Suggests the partial file only for a single file, as a folder or a list can also have files that did not start
export const renderContinueHint = (args: string[], singleFile?: ISingleFile): string => {
	const text = i18n.__(singleFile ? 'hints.continue' : 'hints.repeat');
	const finalArgs = getContinueArgs(args, singleFile);
	const program = getProgramName();
	// Quotes the program only if it has spaces, as PowerShell does not run a quoted one and CMD supports its backslashes
	const finalProgram = program.includes(' ') ? quoteArgument(program) : program;
	const command = [finalProgram, ...finalArgs.map((argument) => quoteArgument(argument))].join(' ');
	return `${text}\n  ${chalk.cyanBright(command)}`;
};
