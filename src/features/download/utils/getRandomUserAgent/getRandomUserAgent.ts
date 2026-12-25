const platforms = [
	'Windows NT 10.0; Win64; x64',
	'Windows NT 10.0; WOW64',
	'Windows NT 10.0',
	'Macintosh; Intel Mac OS X 10_15_7',
	'Macintosh; Intel Mac OS X 10_15_6',
	'Macintosh; Intel Mac OS X 10_15',
	'Macintosh; Intel Mac OS X 10_14_6',
	'X11; Linux x86_64',
	'X11; Ubuntu; Linux x86_64',
];

const getRandomInt = (min: number, max: number): number => Math.floor(Math.random() * (max - min + 1)) + min;

const getFirefox = (): string => `Firefox/${getRandomInt(95, 115)}.0`;

const getEdge = (): string => {
	const version = getRandomInt(96, 115);
	const chrome = `Chrome/${version}.0.${getRandomInt(4500, 5999)}.${getRandomInt(10, 99)} Safari/537.36`;
	return `${chrome} Edg/${version}.0.${getRandomInt(1000, 1500)}.${getRandomInt(10, 99)}`;
};

// Excludes Chrome and Safari, as Cloudflare blocks their user agents when the request does not come from the real browser
const browsers = [getFirefox, getEdge];

export const getRandomUserAgent = (): string => {
	const platform = platforms[getRandomInt(0, platforms.length - 1)];
	const getBrowser = browsers[getRandomInt(0, browsers.length - 1)];
	return `Mozilla/5.0 (${platform}) AppleWebKit/537.36 (KHTML, like Gecko) ${getBrowser()}`;
};
