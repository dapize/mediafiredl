import { i18n } from '@i18n/i18n.ts';

// A connection lost without being closed, e.g. when the Wi-Fi goes down, waits for data forever
export const withStallTimeout = async <T>(operation: Promise<T>, controller: AbortController, timeout: number): Promise<T> => {
	const timer = setTimeout(() => controller.abort(new Error(i18n.__('errors.noData'))), timeout);
	try {
		return await operation;
	} finally {
		clearTimeout(timer);
	}
};
