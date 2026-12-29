import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_ORGS, demoApi, resetPublicDemo } from '../lib/demo-store.ts';
const memory=new Map();
globalThis.localStorage={getItem:key=>memory.get(key)||null,setItem:(key,value)=>memory.set(key,String(value)),removeItem:key=>memory.delete(key)};
const base='/api/';
test('public demo has two clearly labeled synthetic organizations',async()=>{
 const orgs=await demoApi(base+'organizations');
 assert.equal(orgs.length,2);assert(orgs.every(x=>x.org.isDemo));
});
test('every navigation section has substantial isolated data',async()=>{
 for(const o of DEMO_ORGS){
  const q=`?orgId=${o.id}`;
  for(const resource of ['accounts','journals','parties','invoices','treasury','movements','budgets','periods','centers','projects','recurring','installments','statements','members','audit','branches']){
   const rows=await demoApi(`${base}${resource}${q}`);assert(Array.isArray(rows),`${resource} is an array`);assert(rows.length>=6,`${resource} has sample data`);
  }
  assert((await demoApi(base+'journals'+q)).length>=150);
  assert((await demoApi(base+'invoices'+q)).length>=120);
  const metrics=await demoApi(base+'dashboard'+q);assert(metrics.chart.length===6);assert(BigInt(metrics.revenue)>=0n);
  for(const type of ['trial','ledger','income','balance','aging','cashflow','budget','projects','forecast']){
   const report=await demoApi(`${base}reports?orgId=${o.id}&type=${type}`);assert(Array.isArray(report.rows),`${type} rows`);
  }
  const t=await demoApi(base+`reports?orgId=${o.id}&type=trial`);
  assert.equal(t.totalDebit,t.totalCredit,'posted demo accounting remains balanced');
 }
});
test('public edits remain local and never leak across organizations',async()=>{
 resetPublicDemo();const orgId=DEMO_ORGS[0].id,other=DEMO_ORGS[1].id;
 const name='رکورد آزمایشی ویرایش مستقل';
 const n=await demoApi(base+'parties',{method:'POST',body:{orgId,name,kind:'CUSTOMER'}});
 assert((await demoApi(base+`parties?orgId=${orgId}`)).some(x=>x.id===n.id));
 assert(!(await demoApi(base+`parties?orgId=${other}`)).some(x=>x.id===n.id));
 resetPublicDemo();assert(!(await demoApi(base+`parties?orgId=${orgId}`)).some(x=>x.id===n.id));
});
test('public demo rejects unbalanced journal edits before saving',async()=>{
 const orgId=DEMO_ORGS[0].id;
 const journals=await demoApi(base+`journals?orgId=${orgId}`),draft=journals.find(j=>j.status==='DRAFT');
 assert(draft,'contains draft');
 await assert.rejects(()=>demoApi(`${base}journals/${draft.id}/save`,{method:'POST',body:{orgId,lines:draft.lines.map((l,i)=>({...l,credit:i===1?'1':l.credit}))}}),/تراز/);
 const unchanged=(await demoApi(base+`journals?orgId=${orgId}`)).find(j=>j.id===draft.id);
 assert.equal(unchanged.status,'DRAFT');assert.equal(unchanged.lines[1].credit,draft.lines[1].credit);
});

test('trial balance includes prior-period opening balances',async()=>{
 resetPublicDemo();const orgId=DEMO_ORGS[0].id,journals=await demoApi(base+`journals?orgId=${orgId}`);
 const dates=journals.filter(j=>j.status==='POSTED').map(j=>j.bookedAt).sort(),from=dates[Math.floor(dates.length*.65)];
 const report=await demoApi(base+`reports?orgId=${orgId}&type=trial&from=${from}&to=2100-01-01`);
 const prior=journals.filter(j=>j.status!=='DRAFT'&&j.bookedAt<from),expected=new Map();
 for(const j of prior)for(const l of j.lines)expected.set(l.accountId,(expected.get(l.accountId)||0n)+BigInt(l.debit)-BigInt(l.credit));
 const accounts=await demoApi(base+`accounts?orgId=${orgId}`),account=accounts.find(a=>expected.has(a.id)),row=report.rows.find(x=>x.code===account.code);
 assert(row);assert.equal(BigInt(row.openingDebit)-BigInt(row.openingCredit),expected.get(account.id));
});
test('corruption in either organization resets both demo datasets',async()=>{
 resetPublicDemo();const org0=DEMO_ORGS[0].id,org1=DEMO_ORGS[1].id;
 await demoApi(base+'parties',{method:'POST',body:{orgId:org0,name:'temporary',kind:'CUSTOMER'}});
 const key='hesabino_public_demo_v2',stored=JSON.parse(memory.get(key));stored[org1].journals=[];memory.set(key,JSON.stringify(stored));
 assert((await demoApi(base+`journals?orgId=${org0}`)).length>=150);
 assert((await demoApi(base+`journals?orgId=${org1}`)).length>=150);
 assert(!(await demoApi(base+`parties?orgId=${org0}`)).some(x=>x.name==='temporary'));
});
test('public demo rejects cross-organization ownership in every collection',async()=>{
 const collections=['accounts','journals','parties','invoices','treasury','movements','budgets','periods','centers','projects','recurring','installments','statements','members','audit','branches'];
 const org0=DEMO_ORGS[0].id,org1=DEMO_ORGS[1].id,key='hesabino_public_demo_v2';
 for(const collection of collections){
  resetPublicDemo();
  await demoApi(base+'parties',{method:'POST',body:{orgId:org0,name:'must be discarded',kind:'CUSTOMER'}});
  const stored=JSON.parse(memory.get(key));
  assert(stored[org1][collection].length>0,collection+' has a sample row');
  stored[org1][collection][0].orgId=org0;
  memory.set(key,JSON.stringify(stored));
  const recovered=await demoApi(base+`parties?orgId=${org0}`);
  assert(!recovered.some(x=>x.name==='must be discarded'),collection+' corruption resets both organizations');
  const rows=await demoApi(base+`${collection}?orgId=${org1}`);
  assert(rows.every(row=>row.orgId===org1),collection+' ownership is isolated');
 }
});

test('demo rejects cross-organization references and invalid journal account IDs',async()=>{
 resetPublicDemo();const org0=DEMO_ORGS[0].id,org1=DEMO_ORGS[1].id;
 const localAccounts=await demoApi(base+`accounts?orgId=${org0}`);
 const foreignAccounts=await demoApi(base+`accounts?orgId=${org1}`);
 await assert.rejects(()=>demoApi(base+'journals',{method:'POST',body:{orgId:org0,memo:'ارجاع نامعتبر',bookedAt:'2026-12-27',lines:[{accountId:foreignAccounts[0].id,debit:'1000',credit:'0'},{accountId:localAccounts[0].id,debit:'0',credit:'1000'}]}}),/حساب|مرکز|پروژه|ارتباط رکورد/);
 const invoice=(await demoApi(base+`invoices?orgId=${org0}`))[0];
 const foreignParty=(await demoApi(base+`parties?orgId=${org1}`))[0];
 await assert.rejects(()=>demoApi(base+`invoices/${invoice.id}`,{method:'PATCH',body:{orgId:org0,partyId:foreignParty.id}}),/ارتباط رکورد/);
});
test('hydration rejects missing required references in persisted demo records',async()=>{
 resetPublicDemo();const orgId=DEMO_ORGS[0].id,key='hesabino_public_demo_v2';
 await demoApi(base+'parties',{method:'POST',body:{orgId,name:'initialize required reference fixture',kind:'CUSTOMER'}});
 const stored=JSON.parse(memory.get(key));
 stored[orgId].invoices[0].partyId=null;
 memory.set(key,JSON.stringify(stored));
 const invoices=await demoApi(base+`invoices?orgId=${orgId}`);
 assert(invoices.every(row=>typeof row.partyId==='string'&&row.partyId.length>0));
});
test('hydration resets demo state when a same-org record points to another organization',async()=>{
 resetPublicDemo();const org0=DEMO_ORGS[0].id,org1=DEMO_ORGS[1].id,key='hesabino_public_demo_v2';
 await demoApi(base+'parties',{method:'POST',body:{orgId:org0,name:'initialize demo storage',kind:'CUSTOMER'}});
 const stored=JSON.parse(memory.get(key));
 stored[org0].invoices[0].partyId=stored[org1].parties[0].id;
 memory.set(key,JSON.stringify(stored));
 const rows=await demoApi(base+`invoices?orgId=${org0}`);
 assert(rows.every(row=>stored[org0].parties.some(p=>p.id===row.partyId)));
});

test('demo refuses deleting an invoice referenced by movements or installments without resetting local edits',async()=>{
 resetPublicDemo();const orgId=DEMO_ORGS[0].id;
 const invoice=(await demoApi(base+`invoices?orgId=${orgId}`))[0];
 const markerName='local edit survives blocked delete';
 await demoApi(base+'parties',{method:'POST',body:{orgId,name:markerName,kind:'CUSTOMER'}});
 await assert.rejects(()=>demoApi(base+`invoices/${invoice.id}`,{method:'DELETE',body:{orgId}}),/قابل حذف نیست/);
 assert((await demoApi(base+`invoices?orgId=${orgId}`)).some(row=>row.id===invoice.id));
 assert((await demoApi(base+`parties?orgId=${orgId}`)).some(row=>row.name===markerName));
});

test('localStorage write failures produce a visible Persian error',async()=>{
 resetPublicDemo();const original=globalThis.localStorage.setItem;globalThis.localStorage.setItem=()=>{throw new Error('quota exceeded');};
 try{await assert.rejects(()=>demoApi(base+'parties',{method:'POST',body:{orgId:DEMO_ORGS[0].id,name:'not saved',kind:'CUSTOMER'}}),/ذخیره تغییرات/);}
 finally{globalThis.localStorage.setItem=original;}
});

test('demo ledger running balances stay isolated per account and include opening activity',async()=>{
 resetPublicDemo();const orgId=DEMO_ORGS[0].id,from='1900-01-01',to='2100-01-01';
 const journals=await demoApi(base+`journals?orgId=${orgId}`),accounts=await demoApi(base+`accounts?orgId=${orgId}`);
 const byId=new Map(accounts.map(a=>[a.id,a])),expected=new Map();
 const lines=journals.filter(j=>j.status!=='DRAFT').flatMap(j=>j.lines.map(l=>({date:j.bookedAt,journalId:j.id,accountId:l.accountId,debit:BigInt(l.debit),credit:BigInt(l.credit)}))).sort((a,b)=>a.date.localeCompare(b.date)||a.journalId.localeCompare(b.journalId));
 const report=await demoApi(base+`reports?orgId=${orgId}&type=ledger&from=${from}&to=${to}`);
 assert.equal(report.rows.length,lines.length);
 for(let i=0;i<lines.length;i++){const l=lines[i],balance=(expected.get(l.accountId)||0n)+l.debit-l.credit;expected.set(l.accountId,balance);assert.equal(BigInt(report.rows[i].balance),balance);assert(byId.has(l.accountId));}
});
test('demo income report excludes activity before the selected period',async()=>{
 resetPublicDemo();const orgId=DEMO_ORGS[0].id,journals=await demoApi(base+`journals?orgId=${orgId}`),accounts=await demoApi(base+`accounts?orgId=${orgId}`);
 const from=journals.filter(j=>j.status==='POSTED').map(j=>j.bookedAt).sort()[Math.floor(journals.length*.65)],types=new Map(accounts.map(a=>[a.id,a.type]));
 let revenue=0n,expenses=0n;
 for(const j of journals.filter(j=>j.status!=='DRAFT'&&j.bookedAt>=from))for(const l of j.lines){const debit=BigInt(l.debit),credit=BigInt(l.credit);if(types.get(l.accountId)==='REVENUE')revenue+=credit-debit;if(types.get(l.accountId)==='EXPENSE')expenses+=debit-credit;}
 const report=await demoApi(base+`reports?orgId=${orgId}&type=income&from=${from}&to=2100-01-01`);
 assert.equal(BigInt(report.revenue),revenue);assert.equal(BigInt(report.expenses),expenses);assert.equal(BigInt(report.profit),revenue-expenses);
});

test('demo refuses deleting an account that still has child accounts',async()=>{
 resetPublicDemo();const orgId=DEMO_ORGS[0].id;
 const accounts=await demoApi(base+`accounts?orgId=${orgId}`);
 const parent=accounts[0];
 const child=await demoApi(base+'accounts',{method:'POST',body:{orgId,code:'9901',name:'حساب فرزند آزمایشی',type:'ASSET',parentId:parent.id}});
 await assert.rejects(()=>demoApi(base+`accounts/${parent.id}`,{method:'DELETE',body:{orgId}}),/قابل حذف نیست/);
 const saved=await demoApi(base+`accounts?orgId=${orgId}`);
 assert(saved.some(row=>row.id===parent.id));
 assert.equal(saved.find(row=>row.id===child.id).parentId,parent.id);
});


test('demo refuses deleting an account used as a movement category account',async()=>{
 resetPublicDemo();const orgId=DEMO_ORGS[0].id;
 const accounts=await demoApi(base+`accounts?orgId=${orgId}`);
 const category=await demoApi(base+'accounts',{method:'POST',body:{orgId,code:'9902',name:'حساب دسته‌بندی آزمایشی',type:'EXPENSE'}});
 const movement=await demoApi(base+'movements',{method:'POST',body:{orgId,kind:'PAYMENT',amount:'1000',occurredAt:'2026-12-28',sourceId:(await demoApi(base+`treasury?orgId=${orgId}`))[0].id,categoryAccountId:category.id}});
 await assert.rejects(()=>demoApi(base+`accounts/${category.id}`,{method:'DELETE',body:{orgId}}),/قابل حذف نیست/);
 const saved=(await demoApi(base+`movements?orgId=${orgId}`)).find(row=>row.id===movement.id);
 assert.equal(saved.categoryAccountId,category.id);
});

test('demo rejects changing an existing record organization through PATCH',async()=>{
 resetPublicDemo();const org0=DEMO_ORGS[0].id,org1=DEMO_ORGS[1].id;
 const party=(await demoApi(base+`parties?orgId=${org0}`))[0];
 await assert.rejects(()=>demoApi(base+`parties/${party.id}`,{method:'PATCH',body:{orgId:org1,name:'cross-org mutation'}}),/سازمان رکورد قابل تغییر نیست/);
 const saved=(await demoApi(base+`parties?orgId=${org0}`)).find(row=>row.id===party.id);
 assert.equal(saved.orgId,org0);assert.notEqual(saved.name,'cross-org mutation');
 assert(!(await demoApi(base+`parties?orgId=${org1}`)).some(row=>row.id===party.id));
});
test('demo rejects changing an existing draft journal organization through save',async()=>{
 resetPublicDemo();const org0=DEMO_ORGS[0].id,org1=DEMO_ORGS[1].id;
 const draft=(await demoApi(base+`journals?orgId=${org0}`)).find(row=>row.status==='DRAFT');
 assert(draft);
 await assert.rejects(()=>demoApi(base+`journals/${draft.id}/save`,{method:'POST',body:{orgId:org1,lines:draft.lines}}),/سازمان رکورد قابل تغییر نیست/);
 const saved=(await demoApi(base+`journals?orgId=${org0}`)).find(row=>row.id===draft.id);
 assert.equal(saved.orgId,org0);assert.equal(saved.status,'DRAFT');
 assert(!(await demoApi(base+`journals?orgId=${org1}`)).some(row=>row.id===draft.id));
});
