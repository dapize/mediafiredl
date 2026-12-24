export const isCloudflareChallenge = ({ status, headers }: Response): boolean => {
	return status === 403 && headers.get('cf-mitigated') === 'challenge';
};
