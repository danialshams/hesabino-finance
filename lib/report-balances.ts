export type BalanceLine = { accountId: string; debit: bigint; credit: bigint };

export function buildAccountBalances<T extends Record<string, any>>(accounts:T[], periodLines:BalanceLine[], openingLines:BalanceLine[] = []) {
  const opening=new Map<string,{debit:bigint;credit:bigint}>(), period=new Map<string,{debit:bigint;credit:bigint}>();
  for(const line of openingLines){const x=opening.get(line.accountId)??{debit:0n,credit:0n};x.debit+=line.debit;x.credit+=line.credit;opening.set(line.accountId,x);}
  for(const line of periodLines){const x=period.get(line.accountId)??{debit:0n,credit:0n};x.debit+=line.debit;x.credit+=line.credit;period.set(line.accountId,x);}
  return accounts.map(account=>{const accountId=String(account.id),o=opening.get(accountId)??{debit:0n,credit:0n},p=period.get(accountId)??{debit:0n,credit:0n},openingBalance=o.debit-o.credit;return {...account,openingDebit:o.debit,openingCredit:o.credit,openingBalance,debit:p.debit,credit:p.credit,balance:openingBalance+p.debit-p.credit};});
}
export function buildLedgerRows<T extends BalanceLine>(lines:T[], openingLines:BalanceLine[] = []) {
  const running=new Map<string,bigint>();
  for(const line of openingLines)running.set(line.accountId,(running.get(line.accountId)??0n)+line.debit-line.credit);
  return lines.map(line=>{const balance=(running.get(line.accountId)??0n)+line.debit-line.credit;running.set(line.accountId,balance);return {...line,balance};});
}
