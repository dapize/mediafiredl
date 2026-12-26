import path from 'node:path';

import { i18n } from '@i18n/i18n';

import { getProgramName } from '@shared/helpers/getProgramName';

import packageJson from '../../../../../package.json' with { type: 'json' };

// Error for a partial file saved by a newer version of mediafiredl, in a format that this one does not know
export class NewerPartialError extends Error {
	constructor(partialPath: string, version: string) {
		const command = `${getProgramName()} upgrade`;
		super(i18n.__('errors.newerPartial', { fileName: path.basename(partialPath), version, currentVersion: packageJson.version, command }));
		this.name = 'NewerPartialError';
	}
}
