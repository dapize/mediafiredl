import chalk from 'chalk';

import { i18n } from '@i18n/i18n';

import { getProgramName } from '@shared/helpers/getProgramName';
import { quoteArgument } from '@shared/utils/quoteArgument';

import { getContinueArgs, type ISingleFile } from '../../helpers/getContinueArgs';

// Suggests the partial file only for a single file, as a folder or a list can also have files that did not start
export const renderContinueHint = (args: string[], singleFile?: ISingleFile): string => {
	const text = i18n.__(singleFile ? 'hints.continue' : 'hints.repeat');
	const finalArgs = getContinueArgs(args, singleFile);
	const command = [getProgramName(), ...finalArgs.map((argument) => quoteArgument(argument))].join(' ');
	return `${text}\n  ${chalk.cyanBright(command)}`;
};
