import { parseCamt } from './camt.ts';
import { parseCsvStatement } from './csv.ts';
import { decodeText, MAX_FILE_BYTES, StatementError, type Statement } from './statement.ts';

/** Reads a file from a bank. What kind it is follows from its content, not from its name. */
export function readStatement(bytes: Uint8Array): Statement {
	if (bytes.length > MAX_FILE_BYTES) throw new StatementError('too-large');
	// "PK": a zip file, as banks use for a CAMT.053 download of several days.
	if (bytes[0] === 0x50 && bytes[1] === 0x4b) throw new StatementError('zip');
	const text = decodeText(bytes);
	if (text.includes('\u0000')) throw new StatementError('unknown-format');
	return /^\ufeff?\s*</.test(text) ? parseCamt(text) : parseCsvStatement(text);
}
