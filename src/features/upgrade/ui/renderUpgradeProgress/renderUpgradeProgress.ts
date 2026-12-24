import chalk from 'chalk';

import { i18n } from '@i18n/i18n.ts';

import { toMiB } from '../../utils/toMiB/index.ts';
import { paintFire } from '../paintFire/index.ts';

const barColumns = 20;

const renderFireBar = (ratio: number): string => {
	const full = Math.round(ratio * barColumns);
	return paintFire('■'.repeat(full), barColumns) + chalk.dim('･'.repeat(barColumns - full));
};

export const renderUpgradeProgress = (downloaded: number, total: number, elapsedTime: number): string => {
	const ratio = downloaded / total;
	const percentage = `${Math.floor(ratio * 100)}%`.padStart(4);
	const size = `${toMiB(downloaded)} / ${toMiB(total)} MiB`;
	const speed = toMiB(downloaded / (elapsedTime / 1000));
	return `${i18n.__('upgrade.downloading')} ${renderFireBar(ratio)} ${chalk.bold(percentage)}  ${chalk.dim(size)}  ${speed} MiB/s`;
};
