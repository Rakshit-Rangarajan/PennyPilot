import React, {useState,useEffect,useRef} from 'react';

export const codes = ['INR','USD','EUR','GBP','CAD','AUD','SGD','AED','LKR'];
export const symbols = {"INR":"₹","USD":"$","EUR":"€","GBP":"£","CAD":"C$","AUD":"A$","SGD":"S$","AED":"د.إ","LKR":"රු."};
const key = 'pennypilot-display-currency-v1';
const cacheKey = key + '-rates';
const endpoint = 'https://open.er-api.com/v6/latest/INR';
const validRate = r => Number.isFinite(Number(r)) && Number(r)>=0.000001 && Number(r)<=100000;
export let display = {code:'INR',rate:1,automatic:true};
try {
  const saved=JSON.parse(localStorage.getItem(key) ?? localStorage.getItem('display-currency-v1'));
  if(saved && codes.includes(saved.code) && validRate(saved.rate) && (saved.code!=='INR'||saved.rate===1)) display={...saved,automatic:saved.automatic!==false};
} catch {}
export const formatMoney=(amount,code)=>symbols[code]+' '+new Intl.NumberFormat('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}).format(amount);
export const money=paise=>formatMoney(paise/100/display.rate,display.code);
let pending;
async function latest(){
  let cache;
  try {cache=JSON.parse(localStorage.getItem(cacheKey));}catch{}
  if(cache?.next>Date.now() && codes.every(c=>validRate(cache.rates?.[c]))) return cache;
  if(!pending) pending=(async()=>{
    const response=await fetch(endpoint,{signal:AbortSignal.timeout(8000)});
    if(!response.ok) throw Error('Rates unavailable');
    const data=await response.json();
    if(data.result!=='success'||data.base_code!=='INR') throw Error('Invalid rate response');
    const rates=Object.fromEntries(codes.map(c=>[c,c==='INR'?1:Number((1/data.rates?.[c]).toFixed(6))]));
    if(!codes.every(c=>validRate(rates[c]))) throw Error('Invalid exchange rates');
    const result={rates,updated:data.time_last_update_unix*1000,next:data.time_next_update_unix*1000};
    try{localStorage.setItem(cacheKey,JSON.stringify(result));}catch{}
    return result;
  })().finally(()=>{pending=null});
  return pending;
}
function useRates(){
  const [data,setData]=useState(null),[status,setStatus]=useState('Loading latest rates…');
  useEffect(()=>{let active=true;const refresh=()=>latest().then(r=>{if(active){setData(r);setStatus('Rates as of '+new Date(r.updated).toLocaleString());}}).catch(()=>{if(active)setStatus('Latest rates unavailable; enter a manual rate or use your saved rate.');});refresh();const timer=setInterval(refresh,3600000);return()=>{active=false;clearInterval(timer)};},[]);
  return [data,status];
}
function Source({status}){return <small>{status} · <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">Rates By Exchange Rate API</a></small>}
function Options(){return codes.map(c=><option key={c} value={c}>{symbols[c]} · {c}{c==='LKR'?' — Sri Lankan Rupee':''}</option>)}
export function CurrencyPanel({onApply}){
  const [data,status]=useRates();
  const [code,choose]=useState(display.code),[rate,setRate]=useState(String(display.rate)),[automatic,setAutomatic]=useState(display.automatic),[reverse,swap]=useState(false),[amount,setAmount]=useState('1'),[error,setError]=useState('');
  const callback=useRef(onApply);callback.current=onApply;
  useEffect(()=>{if(data && display.automatic && data.rates[display.code]!==display.rate){
    display={...display,rate:data.rates[display.code]};try{localStorage.setItem(key,JSON.stringify(display));}catch{}callback.current();
  }},[data]);
  useEffect(()=>{if(automatic && data) setRate(String(data.rates[code]));},[automatic,data,code]);
  const fx=code==='INR'?1:Number(rate),valid=validRate(fx);
  function apply(){try{localStorage.setItem(key,JSON.stringify({code,rate:fx,automatic}));}catch{setError('Could not save settings. Enable browser storage and retry.');return;}display={code,rate:fx,automatic};setError('');onApply();}
  return <details className="fx"><summary>Settings · Currency · {symbols[display.code]} {display.code}</summary><div>
    <label>Default currency<select value={code} onChange={e=>{const c=e.target.value;choose(c);setRate(c==='INR'?'1':automatic&&data?String(data.rates[c]):c===display.code?String(display.rate):'');}}><Options/></select></label>
    <label><input type="checkbox" checked={automatic} onChange={e=>setAutomatic(e.target.checked)}/> Automatically update exchange rates</label>
    {code!=='INR'&&<label>Rate · INR per {code}<input type="number" min=".000001" max="100000" step=".000001" value={rate} onChange={e=>{setAutomatic(false);setRate(e.target.value)}}/></label>}
    <label>Convert {reverse?'INR':code}<input type="number" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
    <button type="button" onClick={()=>swap(!reverse)}>⇄ Swap direction</button>
    <output>{valid&&amount!==''?formatMoney(reverse?amount/fx:amount*fx,reverse?code:'INR'):'Enter a rate and amount'}</output>
    <button type="button" disabled={!valid} onClick={apply}>Save default currency</button><Source status={status}/>
    <small>Saved in this browser. New billing forms use this currency.</small>{error&&<p role="alert">{error}</p>}
  </div></details>;
}
export function BillingCurrency({onChange}){
  const [data,status]=useRates();
  const [code,choose]=useState(display.code),[rate,setRate]=useState(String(display.rate)),[automatic,setAutomatic]=useState(display.automatic);
  const callback=useRef(onChange);callback.current=onChange;
  function change(c,r){choose(c);setRate(r);callback.current({currency:c,rate:r});}
  useEffect(()=>{if(automatic&&data){const r=String(data.rates[code]);if(r!==rate)change(code,r);}},[data,code,automatic]);
  return <div className="billing-fx"><label>Billing currency<select value={code} onChange={e=>{const c=e.target.value;setAutomatic(true);change(c,c==='INR'?'1':data?String(data.rates[c]):c===display.code?String(display.rate):'')}}><Options/></select></label>
    {code!=='INR'&&<label>Billing rate · INR per {code}<input type="number" required min=".000001" max="100000" step=".000001" value={rate} onChange={e=>{setAutomatic(false);change(code,e.target.value)}}/></label>}<Source status={status}/></div>;
}
