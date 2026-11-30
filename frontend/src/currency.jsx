import React, {useState} from 'react';

export const codes = ['INR','USD','EUR','GBP','CAD','AUD','SGD','AED','LKR'];
const key = 'pennypilot-display-currency-v1';
export let display = {code:'INR', rate:1};
try {
  const saved = JSON.parse(localStorage.getItem(key) ?? localStorage.getItem('display-currency-v1'));
  if (saved && codes.includes(saved.code) && saved.rate >= 0.000001 && saved.rate <= 100000 && Number.isFinite(saved.rate) && (saved.code !== 'INR' || saved.rate === 1)) display = saved;
} catch {}
export const money = paise => new Intl.NumberFormat('en-IN',{style:'currency',currency:display.code}).format(paise / 100 / display.rate);

export function CurrencyPanel({onApply}){
  const [storageError,setStorageError]=useState('');
  const [code,choose]=useState(display.code), [rate,setRate]=useState(String(display.rate)), [reverse,swap]=useState(false), [amount,setAmount]=useState('1');
  const valid = code==='INR' || (Number(rate)>0 && Number(rate)<=100000 && Number(rate)>=0.000001);
  const fx = code==='INR'?1:Number(rate);
  function apply(){
    try { localStorage.setItem(key,JSON.stringify({code,rate:fx})); } catch { setStorageError('Could not save settings. Enable browser storage and retry.'); return; }
    setStorageError('');
    display={code,rate:fx};
    onApply();
  }
  return <details className="fx"><summary>Settings · Currency · {display.code}</summary><div>
    <label>Default currency<select value={code} onChange={e=>{choose(e.target.value);setRate(e.target.value===display.code?String(display.rate):'')}}>{codes.map(c=><option key={c} value={c}>{c==='LKR'?'LKR — Sri Lankan Rupee':c}</option>)}</select></label>
    {code!=='INR'&&<label>Manual rate · INR per {code}<input type="number" step="any" value={rate} onChange={e=>setRate(e.target.value)}/></label>}
    <label>Convert {reverse?'INR':code}<input type="number" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
    <button type="button" onClick={()=>swap(!reverse)}>⇄ Swap direction</button>
    <output>{valid && amount!==''?new Intl.NumberFormat('en-IN',{style:'currency',currency:reverse?code:'INR'}).format(reverse?amount/fx:amount*fx):'Enter a rate and amount'}</output>
    <button type="button" disabled={!valid} onClick={apply}>Save default currency</button>
    <small>Saved in this browser and restored on refresh. New billing forms use this currency.</small>{storageError&&<p role="alert">{storageError}</p>}
  </div></details>;
}

export function BillingCurrency({onChange}){
  const [code,choose]=useState(display.code), [rate,setRate]=useState(display.code==='INR'?'1':String(display.rate));
  function change(c,r){choose(c);setRate(r);onChange({currency:c,rate:r})}
  return <div className="billing-fx"><label>Billing currency<select value={code} onChange={e=>change(e.target.value,e.target.value==='INR'?'1':e.target.value===display.code?String(display.rate):'')}>{codes.map(c=><option key={c} value={c}>{c==='LKR'?'LKR — Sri Lankan Rupee':c}</option>)}</select></label>
    {code!=='INR'&&<label>Billing rate · INR per {code}<input type="number" required min=".000001" max="100000" step=".000001" value={rate} onChange={e=>change(code,e.target.value)}/></label>}</div>
}
