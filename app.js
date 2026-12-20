const DB_NAME='pocket-budget-db', DB_VERSION=1, STORE='records';
let db, currentType='expense', currentMonth, toastTimer;
const $=s=>document.querySelector(s);
const SETTINGS_KEY='pocket-budget-settings',DEFAULT_RATE=30000,SETTINGS_VERSION=2;
// Base currency is IRT (toman). The USD figure is only an approximate display value derived from the editable rate.
function readSettings(){try{return JSON.parse(localStorage.getItem(SETTINGS_KEY))||{}}catch{return{}}}
function loadSettings(){const s=readSettings(),r=Number(s.rate);return{rate:r>0?(s.v===2?r:r/10):DEFAULT_RATE}}
function saveSettings(){try{localStorage.setItem(SETTINGS_KEY,JSON.stringify({v:SETTINGS_VERSION,rate:settings.rate}))}catch{}}
let settings=loadSettings();
const nf=new Intl.NumberFormat('en-US',{maximumFractionDigits:0}),usdf=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const irt=n=>`${nf.format(Math.round(Number(n)||0))} IRT`;
const irtHtml=n=>`${nf.format(Math.round(Number(n)||0))}<span class="cur"> IRT</span>`;
const usdText=n=>`~ ${usdf.format((Number(n)||0)/settings.rate)}`;
const usdSpan=n=>`<span class="usd">${usdText(n)}</span>`;
const money=irt;
const num=v=>Number(String(v).replace(/,/g,''));
const rateNf=new Intl.NumberFormat('en-US',{maximumFractionDigits:6});
const moneyText=n=>`${irt(n)} (${usdText(n)})`;
const moneyHtml=n=>irtHtml(n)+usdSpan(n);
const monthOf=date=>date.slice(0,7);
const today=()=>new Date().toISOString().slice(0,10);
const id=()=>crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random();
const defaults=[
 {id:'rent',name:'Rent',color:'#9DAB86'},{id:'food',name:'Food',color:'#D6A36B'},
 {id:'clothing',name:'Clothing',color:'#C78D9C'},{id:'entertainment',name:'Entertainment',color:'#8D9BC4'},
 {id:'savings',name:'Savings',color:'#7DAFA6'},{id:'other',name:'Other',color:'#A88DC7'}
];
function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,DB_VERSION);req.onupgradeneeded=()=>{const store=req.result.createObjectStore(STORE,{keyPath:'id'});store.createIndex('month','month')};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
function all(){return new Promise((resolve,reject)=>{const req=db.transaction(STORE).objectStore(STORE).getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
function put(record){return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put(record);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
function remove(key){return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).delete(key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
async function records(){return await all()}
async function ensureDefaults(){const rows=await all();if(!rows.some(x=>x.kind==='category'))for(const c of defaults)await put({...c,kind:'category'})}
function toast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2100)}
function monthLabel(m){return new Date(m+'-02').toLocaleDateString(undefined,{month:'long',year:'numeric'})}
function monthRecords(rows){return rows.filter(r=>r.month===currentMonth)}
function sums(rows,month=currentMonth){const m=rows.filter(r=>r.month===month),income=m.filter(x=>x.kind==='income').reduce((s,x)=>s+x.amount,0),allocated=m.filter(x=>x.kind==='allocation').reduce((s,x)=>s+x.amount,0),spent=m.filter(x=>x.kind==='expense').reduce((s,x)=>s+x.amount,0);return{income,allocated,spent,pool:income-allocated}}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function render(){applyCurrencyUI();const rows=await all(),m=monthRecords(rows),cats=rows.filter(x=>x.kind==='category'),s=sums(rows);
$('#poolBalance').innerHTML=moneyHtml(s.pool);$('#totalIncome').innerHTML=moneyHtml(s.income);$('#totalAllocated').innerHTML=moneyHtml(s.allocated);$('#totalSpent').innerHTML=moneyHtml(s.spent);
const allocations=c=>m.filter(x=>x.kind==='allocation'&&x.category===c.id).reduce((a,x)=>a+x.amount,0);
const expenses=c=>m.filter(x=>x.kind==='expense'&&x.category===c.id).reduce((a,x)=>a+x.amount,0);
$('#categoryList').innerHTML=cats.map(c=>{const budget=allocations(c),spent=expenses(c),left=budget-spent,pct=left<0?100:(budget>0?Math.min(100,spent/budget*100):0);return `<article class="category-card${left<0?' is-over':''}"><div class="cat-head"><div class="cat-name-wrap"><span class="cat-dot" style="background:${c.color}"></span><span class="cat-name">${escapeHtml(c.name)}</span>${left<0?`<span class="over-badge" role="img" aria-label="Overspent" title="Overspent by ${irt(-left)}">⚠ Overspent</span>`:''}</div><span class="cat-amount${left<0?' over':''}">${irtHtml(left)} <span class="muted" style="font-weight:400">left</span>${usdSpan(left)}</span></div><div class="cat-sub"><span>${irtHtml(spent)} spent${usdSpan(spent)}</span><span>${irtHtml(budget)} budget${usdSpan(budget)}</span></div><div class="progress"><span style="width:${pct}%;--cat-color:${left<0?'var(--red)':c.color}"></span></div><div class="cat-actions"><button class="mini-action" data-allocate="${c.id}">＋ Add budget</button><button class="mini-action" data-realloc="${c.id}">Edit budget</button><button class="mini-action" data-rename="${c.id}">Rename</button><button class="mini-action danger-action" data-remove-category="${c.id}">Delete</button></div></article>`}).join('')||'<div class="empty">No categories yet. Add one to get started.</div>';
const filter=$('#categoryFilter'),old=filter.value;filter.innerHTML='<option value="all">All categories</option>'+cats.map(c=>`<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');filter.value=cats.some(c=>c.id===old)?old:'all';
const selected=filter.value;const txs=m.filter(x=>x.kind==='expense'||x.kind==='income').filter(x=>selected==='all'||x.category===selected).sort((a,b)=>b.date.localeCompare(a.date)||b.created-a.created);
$('#transactionCount').textContent=`${txs.length} ${txs.length===1?'entry':'entries'}`;
$('#transactionList').innerHTML=txs.map(t=>{const c=cats.find(x=>x.id===t.category),inc=t.kind==='income';return `<div class="transaction"><div class="transaction-icon">${inc?'↗':'↘'}</div><div class="transaction-info"><strong>${escapeHtml(t.description)}</strong><span>${escapeHtml(c?.name||(inc?'Income':'Uncategorized'))} · ${new Date(t.date+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'})}</span></div><div class="transaction-amount ${inc?'income':''}">${inc?'+':'−'}${irtHtml(t.amount)}${usdSpan(t.amount)}</div><button class="delete-tx" title="Delete transaction" aria-label="Delete transaction" data-delete="${t.id}">×</button></div>`}).join('')||'<div class="empty">No transactions this month yet.</div>';
cache.rows=rows;fillCategorySelects(cats);refreshLive();
}
function fillCategorySelects(cats){const opts=cats.map(c=>`<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');for(const sel of [$('#transactionCategory'),$('#allocateCategory')]){const old=sel.value;sel.innerHTML=opts;if(cats.some(c=>c.id===old))sel.value=old}}
const cache={rows:[]};
let reallocCatId=null;
const arrow=(a,b)=>`${irt(a)} <span class="arr">→</span> ${irt(b)}`;
function setPreview(el,html,bad){el.innerHTML=html;el.classList.toggle('over',!!bad)}
const catLeft=(rows,catId,month)=>{const m=rows.filter(x=>x.month===month&&x.category===catId);return m.filter(x=>x.kind==='allocation').reduce((a,x)=>a+x.amount,0)-m.filter(x=>x.kind==='expense').reduce((a,x)=>a+x.amount,0)};
function budgetState(rows,catId,next){const m=rows.filter(x=>x.month===currentMonth&&x.category===catId),budget=m.filter(x=>x.kind==='allocation').reduce((a,x)=>a+x.amount,0),spent=m.filter(x=>x.kind==='expense').reduce((a,x)=>a+x.amount,0),pool=sums(rows).pool,delta=next-budget;let msg='';if(next<spent)msg=`Can't go lower than what's already spent (${irt(spent)})`;else if(delta>pool)msg=`Not enough in your pool (${irt(pool)} available)`;return{budget,spent,pool,delta,newPool:pool-delta,msg}}
function setBudget(catId,month,amount){return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite'),st=tx.objectStore(STORE),req=st.getAll();req.onsuccess=()=>{for(const r of req.result)if(r.kind==='allocation'&&r.category===catId&&r.month===month)st.delete(r.id);if(amount>0)st.put({id:id(),kind:'allocation',amount,category:catId,month,created:Date.now()})};tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
function updateCategoryLeft(rows){rows=rows||cache.rows;const el=$('#categoryLeft'),inc=$('#incomePreview'),f=$('#transactionForm').elements,amt=Math.round(num(f.amount.value))||0,month=monthOf(f.date.value||today()),tag=month!==currentMonth?` · ${monthLabel(month)}`:'';
if(currentType==='income'){el.innerHTML='';const pool=sums(rows,month).pool,next=pool+amt;setPreview(inc,`Available to allocate: ${amt>0?arrow(pool,next):irt(pool)} <span class="muted">(${usdText(amt>0?next:pool)})${tag}</span>`,false);return}
inc.innerHTML='';const catId=$('#transactionCategory').value;if(!catId){el.innerHTML='';return}
const m=rows.filter(x=>x.month===month&&x.category===catId),budget=m.filter(x=>x.kind==='allocation').reduce((a,x)=>a+x.amount,0),spent=m.filter(x=>x.kind==='expense').reduce((a,x)=>a+x.amount,0),left=budget-spent,next=left-amt,bad=(amt>0?next:left)<0;
let html=budget===0&&spent===0&&amt===0?`No budget allocated<span class="muted">${tag}</span>`:`Left in category: ${amt>0?arrow(left,next):irt(left)} <span class="muted">(${usdText(amt>0?next:left)}) · ${irt(budget)} budget${tag}</span>`;
if(bad)html+=`<br>⚠ ${amt>0?`Over budget by ${irt(-next)} — it will still be saved`:`Already over budget by ${irt(-left)}`}`;
el.classList.toggle('over',bad);el.innerHTML=html}
function updateAllocatePreview(rows){rows=rows||cache.rows;const s=sums(rows),amt=Math.round(num($('#allocateForm').elements.amount.value))||0,catId=$('#allocateCategory').value,next=s.pool-amt;
setPreview($('#poolHint'),`Available in your pool: ${amt>0?arrow(s.pool,next):irt(s.pool)} <span class="muted">(${usdText(amt>0?next:s.pool)})</span>`+(next<0?'<br>⚠ Exceeds your available pool':''),next<0);
const left=catId?catLeft(rows,catId,currentMonth):0;setPreview($('#allocateCatPreview'),catId?`Left in category: ${amt>0?arrow(left,left+amt):irt(left)}`:'',false)}
function updateReallocPreview(rows){if(!reallocCatId)return;rows=rows||cache.rows;const f=$('#reallocForm'),raw=f.elements.budget.value,next=Math.round(num(raw)),valid=raw!==''&&Number.isFinite(next)&&next>=0,el=$('#reallocPreview'),usd=$('#reallocUsd'),btn=$('#reallocSubmit'),base=budgetState(rows,reallocCatId,0);
if(!valid){setPreview(el,`Available in your pool: ${irt(base.pool)} <span class="muted">(${usdText(base.pool)})</span>`,false);usd.textContent='';btn.disabled=true;return}
const st=budgetState(rows,reallocCatId,next);
setPreview(el,`Available in your pool: ${arrow(st.pool,st.newPool)} <span class="muted">(${usdText(st.newPool)})</span><br>Left in category: ${arrow(st.budget-st.spent,next-st.spent)}`+(st.msg?`<br>⚠ ${st.msg}`:''),!!st.msg);usd.textContent=usdText(next);btn.disabled=!!st.msg||st.delta===0}
function refreshLive(){refreshAmountPreviews();updateCategoryLeft();updateAllocatePreview();updateReallocPreview()}
function show(dialog){dialog.showModal();refreshLive()}
function closeDialogs(){document.querySelectorAll('dialog[open]').forEach(d=>d.close())}
document.addEventListener('click',async e=>{const close=e.target.closest('[data-close]');if(close){closeDialogs();return}const del=e.target.closest('[data-delete]');if(del){if(confirm('Delete this transaction?')){await remove(del.dataset.delete);await render();toast('Transaction deleted')}return}const rename=e.target.closest('[data-rename]');if(rename){const rows=await all(),cat=rows.find(x=>x.id===rename.dataset.rename&&x.kind==='category');if(!cat)return;const next=prompt('Rename category:',cat.name);if(next===null)return;const name=next.trim();if(!name){toast('Category name cannot be empty');return}if(rows.some(x=>x.kind==='category'&&x.id!==cat.id&&x.name.toLowerCase()===name.toLowerCase())){toast('That category already exists');return}cat.name=name;await put(cat);await render();toast('Category renamed');return}const removeCat=e.target.closest('[data-remove-category]');if(removeCat){const rows=await all(),cat=rows.find(x=>x.id===removeCat.dataset.removeCategory&&x.kind==='category');if(!cat)return;const linked=rows.filter(x=>x.category===cat.id);if(!confirm(`Delete “${cat.name}”? Its budget allocations will be removed and its expenses will remain as uncategorized transactions.`))return;for(const r of linked){if(r.kind==='allocation')await remove(r.id);else if(r.kind==='expense'){r.category=null;await put(r)}}await remove(cat.id);await render();toast('Category deleted');return}const alloc=e.target.closest('[data-allocate]');if(alloc){$('#allocateCategory').value=alloc.dataset.allocate;show($('#allocateDialog'))}});
$('#monthPicker').value=currentMonth=new Date().toISOString().slice(0,7);
$('#monthPicker').addEventListener('change',e=>{currentMonth=e.target.value||new Date().toISOString().slice(0,7);render()});
$('#addTransactionBtn').onclick=()=>{const f=$('#transactionForm');f.reset();f.elements.date.value=today();setType('expense');show($('#transactionDialog'))};
function setType(type){currentType=type;document.querySelectorAll('[data-type]').forEach(b=>b.classList.toggle('selected',b.dataset.type===type));$('#transactionCategoryWrap').style.display=type==='income'?'none':'';$('#transactionCategory').required=type==='expense';$('#transactionHint').textContent=type==='income'?'This amount will be added to your unallocated pool.':'This amount will be deducted from the selected category.';$('#transactionTitle').textContent=type==='income'?'Add income':'New transaction';updateCategoryLeft()}
document.querySelectorAll('[data-type]').forEach(b=>b.onclick=()=>setType(b.dataset.type));
$('#transactionForm').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,amount=Math.round(num(f.amount.value));if(!Number.isFinite(amount)||amount<=0)return;const date=f.date.value;await put({id:id(),kind:currentType,amount,description:f.description.value.trim(),category:currentType==='expense'?f.category.value:null,date,month:monthOf(date),created:Date.now()});const over=currentType==='expense'&&catLeft(cache.rows,f.category.value,monthOf(date))-amount<0;closeDialogs();await render();toast(currentType==='income'?'Income added':over?'Saved — category is over budget ⚠':'Expense recorded')};
$('#transactionCategory').onchange=()=>updateCategoryLeft();
$('#transactionForm').elements.date.oninput=()=>updateCategoryLeft();
document.addEventListener('click',e=>{const b=e.target.closest('[data-realloc]');if(!b)return;const cat=cache.rows.find(x=>x.kind==='category'&&x.id===b.dataset.realloc);if(!cat)return;reallocCatId=cat.id;const st=budgetState(cache.rows,cat.id,0),f=$('#reallocForm');$('#reallocTitle').textContent=`Edit budget · ${cat.name}`;$('#reallocInfo').textContent=`Currently ${irt(st.budget)} budgeted and ${irt(st.spent)} spent. You can't set it lower than what's already spent.`;f.elements.budget.value=nf.format(st.budget);show($('#reallocDialog'))});
$('#reallocDialog').addEventListener('close',()=>{reallocCatId=null});
$('#reallocForm').onsubmit=async e=>{e.preventDefault();const next=Math.round(num(e.currentTarget.elements.budget.value));if(!reallocCatId||!Number.isFinite(next)||next<0)return;const st=budgetState(await all(),reallocCatId,next);if(st.msg){toast(st.msg);return}if(st.delta===0){closeDialogs();return}await setBudget(reallocCatId,currentMonth,next);closeDialogs();await render();toast('Budget updated')};
$('#allocateBtn').onclick=()=>show($('#allocateDialog'));
$('#allocateForm').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,amount=Math.round(num(f.amount.value)),s=sums(await all());if(!(amount>0))return;if(amount>s.pool){toast('That exceeds your available pool');return}await put({id:id(),kind:'allocation',amount,category:f.category.value,month:currentMonth,created:Date.now()});f.reset();closeDialogs();await render();toast('Budget allocated')};
$('#addCategoryBtn').onclick=()=>{ $('#categoryForm').reset();show($('#categoryDialog'))};
$('#categoryForm').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,name=f.name.value.trim();if(!name)return;const cats=(await all()).filter(x=>x.kind==='category');if(cats.some(c=>c.name.toLowerCase()===name.toLowerCase())){toast('That category already exists');return}await put({id:id(),kind:'category',name,color:f.color.value});closeDialogs();await render();toast('Category created')};
$('#categoryFilter').onchange=render;
$('#exportBtn').onclick=async()=>{const data={app:'PnS Finance',version:2,currency:'IRT',exportedAt:new Date().toISOString(),records:await all()};const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='pns-finance-backup.json';a.click();URL.revokeObjectURL(url);toast('Backup exported')};
$('#importBtn').onclick=()=>$('#importFile').click();
$('#importFile').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{const data=JSON.parse(await file.text());if(!Array.isArray(data.records))throw Error();const legacy=!(data.version>=2);if(!confirm(legacy?`This backup uses the old USD format. Amounts will be converted at 1 USD = ${nf.format(settings.rate)} IRT. Import?`:'Import this backup? Existing records with matching IDs will be replaced.'))return;for(const r of data.records)if(r.id&&r.kind&&r.kind!=='meta')await put(legacy&&typeof r.amount==='number'?{...r,amount:Math.round(r.amount*settings.rate)}:r);await render();toast('Backup imported')}catch{toast('Could not read that backup file')}e.target.value=''};
$('#navTransactions').onclick=e=>{e.preventDefault();document.querySelector('.transactions-section').scrollIntoView({behavior:'smooth'})};
$('#navCategories').onclick=e=>{e.preventDefault();document.querySelector('.section-block').scrollIntoView({behavior:'smooth'})};
function applyCurrencyUI(){document.querySelectorAll('.amt-label').forEach(s=>s.textContent='Amount (IRT)');document.querySelectorAll('input[name="amount"]').forEach(i=>{i.min='1';i.step='1';i.placeholder='0 IRT';i.inputMode='numeric'});refreshAmountPreviews()}
function refreshAmountPreviews(){document.querySelectorAll('input[name="amount"]').forEach(i=>{const el=i.closest('label').querySelector('.amt-usd'),v=num(i.value);if(el)el.textContent=v>0?usdText(v):''})}
// Live thousands separators for number fields (caret-safe).
function formatNumField(el){const dec=el.dataset.decimal==='1',keep=dec?/[\d.]/:/\d/,before=el.value,pos=el.selectionStart??before.length;let raw=before.replace(dec?/[^\d.]/g:/\D/g,'');if(dec){const i=raw.indexOf('.');if(i>-1)raw=raw.slice(0,i+1)+raw.slice(i+1).replace(/\./g,'')}
const[int0,frac]=raw.split('.'),int=int0.replace(/^0+(?=\d)/,''),out=int.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(frac!==undefined?'.'+frac:''),want=[...before.slice(0,pos)].filter(ch=>keep.test(ch)).length;
el.value=out;let p=out.length;if(want===0)p=0;else{let n=0;for(let i=0;i<out.length;i++){if(keep.test(out[i]))n++;if(n===want){p=i+1;break}}}try{el.setSelectionRange(p,p)}catch{}}
document.addEventListener('input',e=>{if(e.target.classList&&e.target.classList.contains('num-input'))formatNumField(e.target)},true);
document.addEventListener('input',e=>{if(['amount','date','budget'].includes(e.target.name))refreshLive()});
document.addEventListener('change',e=>{if(['transactionCategory','allocateCategory'].includes(e.target.id))refreshLive()});
function updateRatePreview(){const r=num($('#rateInput').value);$('#ratePreview').textContent=r>0?`1 USD = ${nf.format(r)} IRT`:'Enter a rate greater than 0'}
$('#settingsBtn').onclick=()=>{$('#rateInput').value=rateNf.format(settings.rate);updateRatePreview();show($('#settingsDialog'))};
$('#rateInput').oninput=updateRatePreview;
$('#settingsForm').onsubmit=async e=>{e.preventDefault();const r=num($('#rateInput').value);if(!Number.isFinite(r)||r<=0){toast('Enter a rate greater than 0');return}settings.rate=r;saveSettings();closeDialogs();await render();toast('Conversion rate saved')};
function clearAll(){return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).clear();tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
const isDeletePhrase=()=>$('#deleteConfirmInput').value.trim().toLowerCase()==='delete';
$('#deleteDataBtn').onclick=()=>{closeDialogs();$('#deleteConfirmInput').value='';$('#confirmDeleteBtn').disabled=true;show($('#deleteDialog'))};
$('#deleteConfirmInput').oninput=()=>{$('#confirmDeleteBtn').disabled=!isDeletePhrase()};
$('#deleteForm').onsubmit=async e=>{e.preventDefault();if(!isDeletePhrase())return;await clearAll();await put({id:'meta',kind:'meta',version:2});try{localStorage.removeItem(SETTINGS_KEY)}catch{}settings=loadSettings();await ensureDefaults();closeDialogs();await render();toast('All data deleted')};
// One-time, atomic conversion of older USD-based records to IRT (flagged by a meta record).
function migrateToIRT(){return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite'),st=tx.objectStore(STORE),req=st.getAll();req.onsuccess=()=>{const rows=req.result;if(!rows.some(x=>x.kind==='meta')){for(const r of rows)if(typeof r.amount==='number')st.put({...r,amount:Math.round(r.amount*settings.rate)});st.put({id:'meta',kind:'meta',version:2})}};tx.oncomplete=()=>{saveSettings();resolve()};tx.onerror=()=>reject(tx.error)})}
(async()=>{try{db=await openDB();await migrateToIRT();await ensureDefaults();await render();if('serviceWorker'in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('./sw.js').catch(()=>{});}catch(err){console.error(err);toast('Storage could not be opened in this browser')}})();