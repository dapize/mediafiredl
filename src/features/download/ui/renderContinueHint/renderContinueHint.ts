import chalk from 'chalk';

import { i18n } from '@i18n/i18n.ts';

import { quotePath } from '../../utils/quotePath';

export const renderContinueHint = (partialPaths: string[]): string => {
	const command = ['mediafiredl', ...partialPaths.map((partialPath) => quotePath(partialPath))].join(' ');
	return `${i18n.__('hints.continue')}\n  ${chalk.cyanBright(command)}`;
};
