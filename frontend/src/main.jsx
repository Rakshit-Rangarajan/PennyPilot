import {money,display,CurrencyPanel,BillingCurrency} from './currency.jsx';
import React,{useState,useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';

const now=new Date(), localDate=new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
const sum=(rows,kind)=>rows.filter(r=>r.kind===kind).reduce((n,r)=>n+r.amount,0);
async function api(path,body){
  const res=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  const data=await res.json();
  if(!res.ok) throw Error(typeof data.detail==='string'?data.detail:'Check the entered values.');
  return data;
}
function Field({name,label,type='text',choices,...rest}){
  return <label>{label}{choices?<select aria-label={label} name={name} required {...rest}>{choices.map(([v,t])=><option value={v} key={v}>{t}</option>)}</select>:<input name={name} type={type} required {...rest}/>}</label>;
}
function exportRows(rows,accounts){
  const name=id=>accounts.find(a=>a.id===id)?.name||'';
  const cell=v=>'"'+String(v).replace(/^[=+@\t\r]/,"'$&").replaceAll('"','""')+'"';
  const csv=[['Date','Merchant','Category','Account','Destination','Type','Amount (INR)'],...rows.map(r=>[r.day,r.merchant,r.category,name(r.account),name(r.target),r.kind,(r.amount/100).toFixed(2)])].map(row=>row.map(cell).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'})), a=document.createElement('a');
  a.href=url;a.download='pennypilot-ledger.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),500);
}
function App(){
 const [,refreshCurrency]=useState(0),[fx,setFx]=useState({currency:display.code,rate:display.rate}),[bill,setBill]=useState('');
 const [data,setData]=useState({accounts:[],entries:[],budgets:[]}),[tab,go]=useState('Overview'),[month,setMonth]=useState(localDate.slice(0,7)),[mode,edit]=useState(''),[kind,setKind]=useState('Expense'),[error,fail]=useState(''),[busy,lock]=useState(false),[query,search]=useState(''),[acct,filter]=useState(''),[type,setType]=useState(''),[csv,setCsv]=useState(''),[preview,review]=useState(null);
 const refresh=()=>api('ledger').then(setData);
 useEffect(()=>{refresh().catch(e=>fail(e.message))},[]);
 const {accounts,entries,budgets}=data, choices=accounts.map(a=>[a.id,a.name]);
 const monthly=entries.filter(r=>r.day.startsWith(month)), income=sum(monthly,'Income'),expenses=sum(monthly,'Expense');
 const balance=a=>entries.reduce((n,r)=>n+(r.account===a.id?(r.kind==='Income'?r.amount:-r.amount):0)+(r.target===a.id?r.amount:0),a.opening);
 const spend=category=>sum(monthly.filter(r=>r.category.toLowerCase()===category.toLowerCase()),'Expense');
 const filtered=monthly.filter(r=>(!acct||[r.account,r.target].includes(Number(acct)))&&(!type||r.kind===type)&&[r.category,r.merchant,r.day].join(' ').toLowerCase().includes(query.toLowerCase()));
 function open(m){setFx({currency:display.code,rate:display.rate});setBill('');edit(m);fail('');review(null);setCsv('');setKind('Expense')}
 async function submit(e){
  e.preventDefault();if(busy)return;lock(true);fail('');
  const body=Object.fromEntries(new FormData(e.currentTarget));
  try{
   if(mode==='Import'){
    const payload={...body,content:csv,commit:!!preview};
    const result=await api('statement',payload);
    if(!preview){review(result);return}
   }else{
    if(mode==='Transaction')Object.assign(body,fx);
    if(mode==='Transaction'&&kind!=='Transfer')delete body.target;
    await api({Account:'accounts',Transaction:'entries',Budget:'budgets'}[mode],body);
   }
   await refresh();edit('');
  }catch(e){fail(e.message)}finally{lock(false)}
 }
 const timeline=Array.from({length:6},(_,i)=>{const d=new Date(month+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()-5+i);const m=d.toISOString().slice(0,7),rows=entries.filter(r=>r.day.startsWith(m));return [m,sum(rows,'Income'),sum(rows,'Expense')]});
 const peak=Math.max(1,...timeline.flatMap(v=>v.slice(1)));
 function ledger(rows){return rows.length?<div className="scroll"><table><thead><tr>{['Date','Merchant / description','Account','Category','Type','Amount'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{r.day}</td><td>{r.merchant}{data.conversions?.filter(f=>f.record_id===r.id).map(f=><small key={f.record_id}> · {f.currency} {f.original} at INR {f.rate}</small>)}</td><td>{accounts.find(a=>a.id===r.account)?.name}{r.target?' → '+accounts.find(a=>a.id===r.target)?.name:''}</td><td>{r.category}</td><td>{r.kind}</td><td className={r.kind}>{r.kind==='Expense'?'−':r.kind==='Income'?'+':''}{money(r.amount)}</td></tr>)}</tbody></table></div>:<p className="empty">No matching transactions this month.</p>}
 return <><header><b className="brand"><img src="/brand/pennypilot.png" alt="" width="38" height="38"/> PennyPilot</b><nav>{['Overview','Ledger','Accounts','Budgets'].map(t=><button aria-current={t===tab?'page':undefined} key={t} onClick={()=>go(t)}>{t}</button>)}</nav></header>
 <main><CurrencyPanel onApply={()=>refreshCurrency(n=>n+1)}/>{data.demo&&<p className="demo-note">Private demo ledger · Use sample data. Changes are temporary.</p>}<div className="heading"><h1>{tab==='Overview'?'Financial overview':tab}</h1><input aria-label="Reporting month" type="month" value={month} onChange={e=>e.target.value&&setMonth(e.target.value)}/></div>
 {error&&!mode&&<p role="alert">{error}</p>}
 <div className="actions"><button className="primary" onClick={()=>open(accounts.length?'Transaction':'Account')}>{accounts.length?'＋ Record transaction':'＋ Add your first account'}</button>{accounts.length>0&&<button onClick={()=>open('Import')}>Import CSV</button>}</div>
 {tab==='Overview'&&<><div className="summary">{[['Total balance',accounts.reduce((n,a)=>n+balance(a),0)],['Monthly income',income],['Monthly spending',expenses],['Net cash flow',income-expenses]].map(([t,v])=><div key={t}><small>{t}</small><strong>{money(v)}</strong></div>)}</div>
 <section><h2>Cash flow <small>Six months · {display.code}</small></h2><div className="legend">● Income <em>● Spending</em></div><div className="chart">{timeline.map(([m,i,e])=><div key={m} title={m+' · Income '+money(i)+' · Spending '+money(e)}><div className="bars"><i style={{height:i/peak*100+'%'}}/><i style={{height:e/peak*100+'%'}}/></div><small>{new Date(m+'-15').toLocaleString('en',{month:'short'})}</small></div>)}</div></section>
 <section><h2>Recent transactions</h2>{ledger(monthly.slice(0,6))}</section></>}
 {tab==='Ledger'&&<section><div className="filters"><input aria-label="Search transactions" placeholder="Merchant, category or date" value={query} onChange={e=>search(e.target.value)}/><select aria-label="Filter account" value={acct} onChange={e=>filter(e.target.value)}><option value="">All accounts</option>{choices.map(([id,n])=><option key={id} value={id}>{n}</option>)}</select><select aria-label="Filter type" value={type} onChange={e=>setType(e.target.value)}>{['','Income','Expense','Transfer'].map(k=><option key={k} value={k}>{k||'All types'}</option>)}</select><button onClick={()=>exportRows(filtered,accounts)}>Export CSV</button></div>{ledger(filtered)}</section>}
 {tab==='Accounts'&&<section><h2>Account balances <button onClick={()=>open('Account')}>＋ Account</button></h2>{accounts.map(a=><article key={a.id}><span>{a.name} <small>{a.kind}</small></span><b>{money(balance(a))}</b></article>)}</section>}
 {tab==='Budgets'&&<section><h2>Category limits <button onClick={()=>open('Budget')}>＋ Set limit</button></h2>{!budgets.some(b=>b.month===month)&&<p className="empty">Set your first category limit for this month.</p>}{budgets.filter(b=>b.month===month).map(b=><article key={b.category}><span>{b.category}<small>{money(spend(b.category))} spent of {money(b.amount)}</small></span><b>{money(b.amount-spend(b.category))} left</b></article>)}</section>}
 </main>{mode&&<div className="shade"><form role="dialog" aria-modal="true" aria-label={mode} onSubmit={submit} onChange={()=>review(null)}><h2>{mode==='Import'?'Import statement':mode}<button type="button" disabled={busy} aria-label="Close" onClick={()=>edit('')}>×</button></h2>
 {mode==='Account'&&<><Field name="name" label="Account name"/><Field name="kind" label="Account type" choices={['Cash','Bank','Credit card'].map(k=>[k,k])}/><Field name="opening" label="Opening balance (₹)" type="number" step=".01" defaultValue="0"/></>}
 {mode==='Budget'&&<><Field name="month" label="Month" type="month" defaultValue={month}/><Field name="category" label="Category"/><Field name="amount" label="Limit (₹)" type="number" min=".01" step=".01"/></>}
 {mode==='Transaction'&&<><BillingCurrency onChange={v=>{setFx(v);setBill('')}}/><Field name="kind" label="Transaction type" choices={['Expense','Income','Transfer'].map(k=>[k,k])} value={kind} onChange={e=>setKind(e.target.value)}/><Field name="account" label="Account" choices={choices}/>{kind==='Transfer'&&<Field name="target" label="Destination" choices={choices}/>}<Field name="day" label="Date" type="date" defaultValue={localDate}/><Field name="merchant" label="Merchant or description"/><Field name="category" label="Category" defaultValue={kind==='Transfer'?'Transfer':''}/><Field name="amount" label={"Amount ("+fx.currency+")"} value={bill} onChange={e=>setBill(e.target.value)} type="number" min=".01" step=".01"/></>}
 {mode==='Transaction'&&bill&&fx.rate&&<output>Ledger equivalent · INR {(Number(bill)*Number(fx.rate)).toFixed(2)}</output>}{mode==='Import'&&<><Field name="account" label="Statement account" choices={choices}/><label>CSV file<input type="file" required accept=".csv,text/csv" onChange={async e=>{const f=e.target.files[0];setCsv(f?await f.text():'');review(null)}}/></label><small>Enter column names from the header. Dates use YYYY-MM-DD. Expenses use negative amounts.</small>{[['day','Date column','Date'],['merchant','Merchant column','Merchant'],['amount','Amount column','Amount']].map(([n,l,v])=><Field key={n} name={n} label={l} defaultValue={v}/>)}<label>Category column (optional)<input name="category"/></label>{preview&&<div className="preview">{preview.filter(r=>!r.duplicate).length} new · {preview.filter(r=>r.duplicate).length} duplicates{preview.slice(0,20).map((r,i)=><p key={i}>{r.day} · {r.merchant} · {r.amount} · {r.duplicate?'Skip':'Import'}</p>)}</div>}</>}
 {error&&<p role="alert">{error}</p>}<button className="primary" disabled={busy||(mode==='Import'&&!csv)}>{mode==='Import'?(preview?'Confirm import':'Preview statement'):'Save'}</button></form></div>}</>
}
createRoot(document.getElementById('root')).render(<App/>);
