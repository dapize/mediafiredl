import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { i18n } from '@i18n/i18n';

import { HeadersHandler } from './HeadersHandler';

vi.mock('@clack/prompts', async (importOriginal) => ({
	...(await importOriginal<typeof import('@clack/prompts')>()),
	select: vi.fn(),
}));

describe('HeadersHandler', () => {
	const testDir = './test-headers-handler';
	const testFiles: string[] = [];

	const createTestFile = (filename: string, content: string): string => {
		const filePath = path.join(testDir, filename);
		fs.writeFileSync(filePath, content, 'utf-8');
		testFiles.push(filePath);
		return filePath;
	};

	beforeEach(() => {
		if (!fs.existsSync(testDir)) {
			fs.mkdirSync(testDir, { recursive: true });
		}

		vi.clearAllMocks();

		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		vi.spyOn(console, 'clear').mockImplementation(() => {});

		vi.spyOn(process, 'exit').mockImplementation((code?: string | number | null | undefined) => {
			throw new Error(`process.exit called with code ${code}`);
		});
	});

	afterEach(() => {
		testFiles.forEach((file) => {
			if (fs.existsSync(file)) {
				fs.unlinkSync(file);
			}
		});
		testFiles.length = 0;

		if (fs.existsSync(testDir)) {
			fs.rmdirSync(testDir);
		}

		vi.restoreAllMocks();
	});

	describe('exportDefaultHeaders', () => {
		it('should create a file with default headers at default path', async () => {
			const defaultPath = './headers.txt';
			const resolvedPath = path.resolve(defaultPath);

			try {
				await HeadersHandler.exportDefaultHeaders();
			} catch (e) {
				expect((e as Error).message).toContain('process.exit called with code 0');
			}

			expect(fs.existsSync(resolvedPath)).toBe(true);
			const content = fs.readFileSync(resolvedPath, 'utf-8');

			expect(content).toContain('User-Agent:');
			expect(content).toContain('Accept:');
			expect(content).toContain('Accept-Encoding: identity');

			fs.unlinkSync(resolvedPath);
		});

		it('should create a file at custom path when provided', async () => {
			const customPath = path.join(testDir, 'custom-headers.txt');

			try {
				await HeadersHandler.exportDefaultHeaders(customPath);
			} catch (e) {
				expect((e as Error).message).toContain('process.exit called with code 0');
			}

			expect(fs.existsSync(customPath)).toBe(true);
			testFiles.push(customPath);
		});

		it('should write headers in HTTP raw format', async () => {
			const customPath = path.join(testDir, 'test-export.txt');

			try {
				await HeadersHandler.exportDefaultHeaders(customPath);
			} catch (e) {
				expect((e as Error).message).toContain('process.exit called with code 0');
			}

			const content = fs.readFileSync(customPath, 'utf-8');
			const lines = content.split('\n');

			const headerLines = lines.filter((line) => line.trim() !== '');
			headerLines.forEach((line) => {
				expect(line).toMatch(/^[\w-]+:\s+.+$/);
			});

			testFiles.push(customPath);
		});

		it('should log success message', async () => {
			const customPath = path.join(testDir, 'test-log.txt');

			try {
				await HeadersHandler.exportDefaultHeaders(customPath);
			} catch (e) {
				// Error thrown by the mock of process.exit
			}

			expect(console.log).toHaveBeenCalled();
			testFiles.push(customPath);
		});

		it('should call process.exit(0)', async () => {
			const customPath = path.join(testDir, 'test-exit.txt');

			try {
				await HeadersHandler.exportDefaultHeaders(customPath);
			} catch (e) {
				expect((e as Error).message).toContain('process.exit called with code 0');
			}

			testFiles.push(customPath);
		});

		it('Should overwrite the file When the file headers.txt already exists', async () => {
			const filePath = createTestFile('headers.txt', '');
			testFiles.push(filePath);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			try {
				await HeadersHandler.exportDefaultHeaders(filePath);
			} catch (e) {
				expect((e as Error).message).toContain('process.exit called with code 0');
			}
		});

		it('Should keep the file When the question is cancelled', async () => {
			const filePath = createTestFile('headers.txt', 'My headers');

			const { CANCEL_SYMBOL, select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(CANCEL_SYMBOL);

			await expect(HeadersHandler.exportDefaultHeaders(filePath)).rejects.toThrow('process.exit called with code 0');

			expect(fs.readFileSync(filePath, 'utf-8')).toBe('My headers');
			expect(console.log).toHaveBeenCalledWith(expect.stringContaining(i18n.__('messages.operationCancelled')));
		});

		it('Should cancel the question When Ctrl+D is pressed', async () => {
			const filePath = createTestFile('headers.txt', '');

			const { select, settings } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(false);

			await expect(HeadersHandler.exportDefaultHeaders(filePath)).rejects.toThrow('process.exit called with code 0');

			expect(settings.aliases.get('\x04')).toBe('cancel');
		});

		it("Should show a message When is chosen don't overwrite the file headers.txt", async () => {
			const filePath = createTestFile('headers.txt', '');
			testFiles.push(filePath);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(false);

			try {
				await HeadersHandler.exportDefaultHeaders(filePath);
			} catch (_) {
				// Error thrown by the mock of process.exit
			}

			expect(console.log).toHaveBeenCalledWith(expect.stringContaining(i18n.__('messages.exportCancelled')));
		});
	});

	describe('buildCustomHeaders', () => {
		it('should throw error if file does not exist', async () => {
			await expect(HeadersHandler.buildCustomHeaders('nonexistent.txt')).rejects.toThrow(i18n.__('errors.notFoundHeadersFile'));
		});

		it('should parse and return headers without warnings for valid file', async () => {
			const content = `User-Agent: Test/1.0
Accept: */*
Accept-Encoding: identity`;

			const filePath = createTestFile('valid.txt', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			const result = await HeadersHandler.buildCustomHeaders(filePath);

			expect(result).toHaveProperty('User-Agent', 'Test/1.0');
			expect(result).toHaveProperty('Accept-Encoding', 'identity');
			expect(console.log).not.toHaveBeenCalledWith(expect.stringContaining('⚠️'));
		});

		it('should show warnings for missing Accept-Encoding', async () => {
			const content = `User-Agent: Test/1.0`;
			const filePath = createTestFile('no-encoding.txt', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			await HeadersHandler.buildCustomHeaders(filePath);

			expect(console.log).toHaveBeenCalledWith(expect.stringContaining('⚠️'));
		});

		it('should show warnings for invalid Accept-Encoding', async () => {
			const content = `User-Agent: Test/1.0
Accept-Encoding: gzip, deflate`;

			const filePath = createTestFile('invalid-encoding.txt', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			await HeadersHandler.buildCustomHeaders(filePath);

			expect(console.log).toHaveBeenCalledWith(expect.stringContaining('⚠️'));
		});

		it('should show warnings for missing User-Agent', async () => {
			const content = `Accept-Encoding: identity`;
			const filePath = createTestFile('no-ua.txt', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			await HeadersHandler.buildCustomHeaders(filePath);

			expect(console.log).toHaveBeenCalledWith(expect.stringContaining('⚠️'));
		});

		it('should exit if user declines to continue with warnings', async () => {
			const content = `User-Agent: Test/1.0`;
			const filePath = createTestFile('decline.txt', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(false);

			await expect(HeadersHandler.buildCustomHeaders(filePath)).rejects.toThrow('process.exit called with code 0');
		});

		it('should merge custom headers with defaults', async () => {
			const content = `User-Agent: CustomAgent/1.0`;
			const filePath = createTestFile('merge.txt', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			const result = await HeadersHandler.buildCustomHeaders(filePath);

			expect(result['User-Agent']).toBe('CustomAgent/1.0');
			expect(result['Accept-Encoding']).toBe('identity');
			expect(result['Connection']).toBe('keep-alive');
		});

		it('should parse JSON format correctly', async () => {
			const content = JSON.stringify({
				'User-Agent': 'JSONTest/1.0',
				Accept: '*/*',
				'Accept-Encoding': 'identity',
			});

			const filePath = createTestFile('test.json', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			const result = await HeadersHandler.buildCustomHeaders(filePath);

			expect(result['User-Agent']).toBe('JSONTest/1.0');
			expect(result['Accept-Encoding']).toBe('identity');
		});

		it('should exit if the question is cancelled', async () => {
			const content = `User-Agent: Test/1.0`;
			const filePath = createTestFile('ctrl-c.txt', content);

			const { CANCEL_SYMBOL, select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(CANCEL_SYMBOL);

			await expect(HeadersHandler.buildCustomHeaders(filePath)).rejects.toThrow('process.exit called with code 0');

			expect(console.log).toHaveBeenCalledWith(expect.stringContaining(i18n.__('messages.operationCancelled')));
		});

		it('should throw error for other exceptions', async () => {
			const content = `User-Agent: Test/1.0`;
			const filePath = createTestFile('error.txt', content);

			const { select } = await import('@clack/prompts');
			const testError = new Error('Test error');
			vi.mocked(select).mockRejectedValue(testError);

			await expect(HeadersHandler.buildCustomHeaders(filePath)).rejects.toThrow(i18n.__('errors.failedLoadHeaders'));
		});

		it('should clear console after warnings confirmation', async () => {
			const content = `User-Agent: Test/1.0`;
			const filePath = createTestFile('clear.txt', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			await HeadersHandler.buildCustomHeaders(filePath);

			expect(console.clear).toHaveBeenCalled();
		});
	});

	describe('parseFile (edge cases via buildCustomHeaders)', () => {
		it('should handle HTTP raw format with comments', async () => {
			const content = `# This is a comment
User-Agent: Test/1.0
# Another comment
Accept-Encoding: identity`;

			const filePath = createTestFile('comments.txt', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			const result = await HeadersHandler.buildCustomHeaders(filePath);

			expect(result['User-Agent']).toBe('Test/1.0');
			expect(result['Accept-Encoding']).toBe('identity');
		});

		it('should handle HTTP raw format with empty lines', async () => {
			const content = `User-Agent: Test/1.0

Accept-Encoding: identity

Connection: keep-alive`;

			const filePath = createTestFile('empty-lines.txt', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			const result = await HeadersHandler.buildCustomHeaders(filePath);

			expect(Object.keys(result).length).toBeGreaterThan(0);
		});

		it('should handle headers with colons in value', async () => {
			const content = `Authorization: Bearer token:with:colons`;
			const filePath = createTestFile('colons.txt', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			const result = await HeadersHandler.buildCustomHeaders(filePath);

			expect(result['Authorization']).toBe('Bearer token:with:colons');
		});

		it('should handle headers with multiple spaces', async () => {
			const content = `User-Agent:   Mozilla/5.0   (Windows)  `;
			const filePath = createTestFile('spaces.txt', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			const result = await HeadersHandler.buildCustomHeaders(filePath);

			expect(result['User-Agent']).toBe('Mozilla/5.0   (Windows)');
		});

		it('should warn on invalid lines without colon', async () => {
			const content = `User-Agent: Test/1.0
InvalidLineWithoutColon
Accept-Encoding: identity`;

			const filePath = createTestFile('invalid-line.txt', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			await HeadersHandler.buildCustomHeaders(filePath);

			expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('InvalidLineWithoutColon'));
		});

		it('should detect JSON by content even without .json extension', async () => {
			const content = '{ "User-Agent": "Test", "Accept-Encoding": "identity" }';
			const filePath = createTestFile('test.txt', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			const result = await HeadersHandler.buildCustomHeaders(filePath);

			expect(result['User-Agent']).toBe('Test');
		});

		it('should convert non-string JSON values to strings', async () => {
			const content = JSON.stringify({
				'X-Number': 123,
				'X-Boolean': true,
				'User-Agent': 'Test',
				'Accept-Encoding': 'identity',
			});

			const filePath = createTestFile('types.json', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			const result = await HeadersHandler.buildCustomHeaders(filePath);

			expect(result['X-Number']).toBe('123');
			expect(result['X-Boolean']).toBe('true');
			expect(typeof result['X-Number']).toBe('string');
		});

		it('should throw error on invalid JSON', async () => {
			const content = '{ invalid json }';
			const filePath = createTestFile('invalid.json', content);

			await expect(HeadersHandler.buildCustomHeaders(filePath)).rejects.toThrow(i18n.__('errors.jsonFormatInvalid'));
		});

		it('should throw error on JSON array', async () => {
			const content = '["header1", "header2"]';
			const filePath = createTestFile('array.json', content);

			await expect(HeadersHandler.buildCustomHeaders(filePath)).rejects.toThrow(i18n.__('errors.jsonParsedInvalid'));
		});
	});

	describe('validateCriticalHeaders', () => {
		it('should accept identity in Accept-Encoding with other values', async () => {
			const content = `User-Agent: Test/1.0
Accept-Encoding: gzip, deflate, identity`;

			const filePath = createTestFile('mixed-encoding.txt', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			const result = await HeadersHandler.buildCustomHeaders(filePath);

			expect(result).toHaveProperty('Accept-Encoding', 'gzip, deflate, identity');
			expect(console.log).not.toHaveBeenCalled();
			expect(select).not.toHaveBeenCalled();
		});
	});

	describe('mergeWithDefaults', () => {
		it('should preserve all default headers when custom is empty', async () => {
			const content = `Accept-Encoding: identity`;
			const filePath = createTestFile('minimal.txt', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			const result = await HeadersHandler.buildCustomHeaders(filePath);

			expect(result).toHaveProperty('Connection');
			expect(result).toHaveProperty('DNT');
			expect(result).toHaveProperty('User-Agent');
		});

		it('should override defaults without warnings when the names are in lowercase', async () => {
			const filePath = createTestFile('lowercase.txt', 'user-agent: CustomAgent/1.0\naccept-encoding: identity');

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockClear();

			const result = new Headers(await HeadersHandler.buildCustomHeaders(filePath));

			expect(select).not.toHaveBeenCalled();
			expect(result.get('User-Agent')).toBe('CustomAgent/1.0');
			expect(result.get('Accept-Encoding')).toBe('identity');
		});

		it('should allow custom headers to override defaults', async () => {
			const content = `User-Agent: CustomAgent/1.0
Accept: application/json
Connection: close
Accept-Encoding: identity`;

			const filePath = createTestFile('override.txt', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			const result = await HeadersHandler.buildCustomHeaders(filePath);

			expect(result['User-Agent']).toBe('CustomAgent/1.0');
			expect(result['Accept']).toBe('application/json');
			expect(result['Connection']).toBe('close');
		});
	});

	describe('Integration tests', () => {
		it('should handle complete workflow with valid headers', async () => {
			const content = `User-Agent: IntegrationTest/1.0
Accept: */*
Accept-Encoding: identity
Connection: keep-alive`;

			const filePath = createTestFile('integration.txt', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			const result = await HeadersHandler.buildCustomHeaders(filePath);

			expect(result).toBeDefined();
			expect(result['User-Agent']).toBe('IntegrationTest/1.0');
			expect(result['Accept-Encoding']).toBe('identity');
		});

		it('should handle workflow with warnings and user confirmation', async () => {
			const content = `User-Agent: WarningTest/1.0`;
			const filePath = createTestFile('warning-flow.txt', content);

			const { select } = await import('@clack/prompts');
			vi.mocked(select).mockResolvedValue(true);

			const result = await HeadersHandler.buildCustomHeaders(filePath);

			expect(result).toBeDefined();
			expect(result['User-Agent']).toBe('WarningTest/1.0');
			// Value from the default headers
			expect(result['Accept-Encoding']).toBe('identity');
		});
	});
});
