import { i18n } from '@i18n/i18n';

import { RetryableError } from './RetryableError';

export class LostConnectionError extends RetryableError {
	constructor(cause: unknown) {
		super(i18n.__('errors.connectionLost', { reason: cause instanceof Error ? cause.message : String(cause) }));
		this.name = 'LostConnectionError';
	}
}
