export class UpgradeError extends Error {
	public hint: string;

	constructor(message: string, hint: string) {
		super(message);
		this.name = 'UpgradeError';
		this.hint = hint;
	}
}
