import { describe, expect, it } from 'vitest';
import { parseId } from './forms.ts';

describe('parseId', () => {
	it('parses positive integers', () => {
		expect(parseId('1')).toBe(1);
		expect(parseId('42')).toBe(42);
		expect(parseId(' 123 ')).toBe(123);
	});

	it('rejects missing, non-numeric, zero, negative, fractional, and unsafe values', () => {
		expect(parseId(null)).toBeNull();
		expect(parseId(undefined)).toBeNull();
		expect(parseId('')).toBeNull();
		expect(parseId('   ')).toBeNull();
		expect(parseId('0')).toBeNull();
		expect(parseId('-5')).toBeNull();
		expect(parseId('1.5')).toBeNull();
		expect(parseId('1e2')).toBeNull();
		expect(parseId('abc')).toBeNull();
		expect(parseId('12abc')).toBeNull();
		expect(parseId('99999999999999999999')).toBeNull();
		expect(parseId(new File(['1'], 'id.txt'))).toBeNull();
	});
});
