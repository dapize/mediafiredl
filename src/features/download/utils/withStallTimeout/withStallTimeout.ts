// Aborts an operation that exceeds the timeout, e.g. the endless wait for data of a connection lost without being closed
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
