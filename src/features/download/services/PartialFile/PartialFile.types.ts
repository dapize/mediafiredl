import type fs from 'node:fs';

export interface IPartialWrite {
	start: number;
	stream: fs.WriteStream;
}
