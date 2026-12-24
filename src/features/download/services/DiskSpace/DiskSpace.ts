import fs from 'node:fs';

import { i18n } from '@i18n/i18n.ts';

import { formatBytes } from '../../utils/formatBytes';
import type { IReservation } from './DiskSpace.types.ts';

// Counts as used the space that the downloads in progress still need
export class DiskSpace {
	private reservations: Set<IReservation>;

	constructor() {
		this.reservations = new Set();
	}

	// Fails when the pending bytes do not fit. Otherwise, returns the function that releases them
	public reserve(folder: string, getPending: () => number): () => void {
		const { dev: disk } = fs.statSync(folder);
		const { bavail, bsize } = fs.statfsSync(folder);
		const reservation = { disk, getPending };
		const pending = [reservation, ...this.reservations]
			.filter((other) => other.disk === disk)
			.reduce((total, other) => total + other.getPending(), 0);

		const missing = pending - bavail * bsize;
		if (missing > 0) throw new Error(i18n.__('errors.notEnoughSpace', { missing: formatBytes(missing) }));

		this.reservations.add(reservation);
		return () => this.reservations.delete(reservation);
	}
}
