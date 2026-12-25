// A connection lost without being closed, e.g. when the Wi-Fi goes down, waits for data forever
export const withStallTimeout = async <T>(
	operation: Promise<T>,
	controller: AbortController,
	timeout: number,
	message: string,
): Promise<T> => {
	const timer = setTimeout(() => controller.abort(new Error(message)), timeout);
	try {
		return await operation;
	} finally {
		clearTimeout(timer);
	}
};
