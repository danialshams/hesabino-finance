import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAccountBalances, buildLedgerRows } from '../lib/report-balances.ts';
test('period movements are combined with per-account opening balances',()=>{
 const accounts=[{id:'cash'},{id:'payable'}],opening=[{accountId:'cash',debit:1000n,credit:0n},{accountId:'payable',debit:0n,credit:400n}],period=[{accountId:'cash',debit:0n,credit:250n},{accountId:'payable',debit:100n,credit:0n}];
 const rows=buildAccountBalances(accounts,period,opening);assert.equal(rows[0].balance,750n);assert.equal(rows[1].balance,-300n);assert.equal(rows[0].credit,250n);
});
test('ledger running balances are isolated by account and include opening balances',()=>{
 const opening=[{accountId:'a',debit:500n,credit:0n},{accountId:'b',debit:0n,credit:200n}],lines=[{accountId:'a',debit:100n,credit:0n},{accountId:'b',debit:0n,credit:50n},{accountId:'a',debit:0n,credit:80n}];
 assert.deepEqual(buildLedgerRows(lines,opening).map(x=>x.balance),[600n,-250n,520n]);
});
