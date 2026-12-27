export interface ICatalog {
	[key: string]: string | ICatalog;
}

export type TextKey<T> = { [K in keyof T & string]: T[K] extends string ? K : `${K}.${TextKey<T[K]>}` }[keyof T & string];

export type PluralKey<T> = { [K in keyof T & string]: T[K] extends { one: string; other: string } ? K : never }[keyof T & string];

export type Values = Record<string, string>;
