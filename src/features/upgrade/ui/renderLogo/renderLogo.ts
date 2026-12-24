import chalk from 'chalk';

import { brandBlue } from '../brandColors';
import { paintFire } from '../paintFire';

const logo = [
	['█▀▄▀█ █▀▀ █▀▀▄ █ █▀▀█', '█▀▀ █ █▀▀█ █▀▀', '█▀▀▄ █'],
	['█ ▀ █ █▀▀ █  █ █ █▀▀█', '█▀▀ █ █▀▀▄ █▀▀', '█  █ █'],
	['▀   ▀ ▀▀▀ ▀▀▀  ▀ ▀  ▀', '▀   ▀ ▀  ▀ ▀▀▀', '▀▀▀  ▀▀▀'],
];

export const renderLogo = (): string => {
	return logo.map(([media, fire, dl]) => `  ${chalk.bold(media)} ${paintFire(fire)} ${brandBlue(dl)}`).join('\n');
};
