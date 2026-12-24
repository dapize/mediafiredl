import chalk from 'chalk';

const startColor = [255, 122, 26];
const endColor = [255, 190, 70];

// Paints the text with a gradient that ends at "length", which can be longer than the text
export const paintFire = (text: string, length = text.length): string => {
	const characters = [...text].map((character, index) => {
		const ratio = index / Math.max(length - 1, 1);
		const [red, green, blue] = startColor.map((start, channel) => Math.round(start + (endColor[channel] - start) * ratio));
		return chalk.rgb(red, green, blue)(character);
	});
	return characters.join('');
};
