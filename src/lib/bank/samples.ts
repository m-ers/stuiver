/*
  Made-up bank files for the tests, laid out as the banks lay them out. Every name and
  account number is invented.
*/

export const OWN = 'NL91ABNA0417164300';

export type Entry = {
	ref?: string;
	date?: string;
	amount: string;
	way: 'CRDT' | 'DBIT';
	name?: string;
	iban?: string;
	text?: string;
	status?: string;
	ntryRef?: string;
};

export function camt(
	entries: Entry[],
	options: {
		iban?: string;
		version?: '02' | '08';
		opening?: { code: 'OPBD' | 'PRCD'; date: string };
	} = {}
) {
	const { iban = OWN, version = '02' } = options;
	const opening = options.opening ?? { code: 'OPBD', date: '2026-04-01' };
	const wrap = (name: string) =>
		version === '08' ? `<Pty><Nm>${name}</Nm></Pty>` : `<Nm>${name}</Nm>`;
	const entry = (one: Entry) => {
		const role = one.way === 'CRDT' ? 'Dbtr' : 'Cdtr';
		const status = one.status ?? 'BOOK';
		return `<Ntry>
			<Amt Ccy="EUR">${one.amount}</Amt><CdtDbtInd>${one.way}</CdtDbtInd>
			<Sts>${version === '08' ? `<Cd>${status}</Cd>` : status}</Sts>
			<BookgDt><Dt>${one.date ?? '2026-04-02'}</Dt></BookgDt>
			${one.ntryRef ? `<NtryRef>${one.ntryRef}</NtryRef>` : ''}
			${one.ref ? `<AcctSvcrRef>${one.ref}</AcctSvcrRef>` : ''}
			<NtryDtls><TxDtls>
				<RltdPties><${role}>${wrap(one.name ?? '')}</${role}>
					<${role}Acct><Id><IBAN>${one.iban ?? ''}</IBAN></Id></${role}Acct></RltdPties>
				<RmtInf><Ustrd>${one.text ?? ''}</Ustrd></RmtInf>
			</TxDtls></NtryDtls>
		</Ntry>`;
	};
	const balance = (code: string, amount: string, date: string) =>
		`<Bal><Tp><CdOrPrtry><Cd>${code}</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">${amount}</Amt>
			<CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>${date}</Dt></Dt></Bal>`;
	return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.${version}">
	<BkToCstmrStmt><GrpHdr><MsgId>1</MsgId></GrpHdr><Stmt>
		<Id>1</Id><Acct><Id><IBAN>${iban}</IBAN></Id></Acct>
		${balance(opening.code, '1000.00', opening.date)}${balance('CLBD', '1121.00', '2026-04-02')}
		${entries.map(entry).join('')}
	</Stmt></BkToCstmrStmt>
</Document>`;
}

export const bytes = (text: string) => new TextEncoder().encode(text);
