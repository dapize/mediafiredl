import { RetryableError } from './RetryableError';

// Error for a file that already has all the connections that MediaFire admits
export class TooManyRequestsError extends RetryableError {
	constructor(message: string) {
		super(message);
		this.name = 'TooManyRequestsError';
	}
}
