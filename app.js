const DB_NAME='pocket-budget-db', DB_VERSION=1, STORE='records';
let db, currentType='expense', currentMonth, toastTimer;
const $=s=>document.querySelector(s);
const money=n=>new Intl.NumberFormat(undefined,{style:'currency',currency:'USD'}).format(Number(n)||0);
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
function sums(rows){const m=monthRecords(rows),income=m.filter(x=>x.kind==='income').reduce((s,x)=>s+x.amount,0),allocated=m.filter(x=>x.kind==='allocation').reduce((s,x)=>s+x.amount,0),spent=m.filter(x=>x.kind==='expense').reduce((s,x)=>s+x.amount,0);return{income,allocated,spent,pool:income-allocated}}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function render(){const rows=await all(),m=monthRecords(rows),cats=rows.filter(x=>x.kind==='category'),s=sums(rows);
$('#poolBalance').textContent=money(s.pool);$('#totalIncome').textContent=money(s.income);$('#totalAllocated').textContent=money(s.allocated);$('#totalSpent').textContent=money(s.spent);
const allocations=c=>m.filter(x=>x.kind==='allocation'&&x.category===c.id).reduce((a,x)=>a+x.amount,0);
const expenses=c=>m.filter(x=>x.kind==='expense'&&x.category===c.id).reduce((a,x)=>a+x.amount,0);
$('#categoryList').innerHTML=cats.map(c=>{const budget=allocations(c),spent=expenses(c),left=budget-spent,pct=budget>0?Math.min(100,spent/budget*100):0;return `<article class="category-card"><div class="cat-head"><div class="cat-name-wrap"><span class="cat-dot" style="background:${c.color}"></span><span class="cat-name">${escapeHtml(c.name)}</span></div><span class="cat-amount">${money(left)} <span class="muted" style="font-weight:400">left</span></span></div><div class="cat-sub"><span>${money(spent)} spent</span><span>${money(budget)} budget</span></div><div class="progress"><span style="width:${pct}%;--cat-color:${c.color}"></span></div><div class="cat-actions"><button class="mini-action" data-allocate="${c.id}">＋ Add budget</button></div></article>`}).join('')||'<div class="empty">No categories yet. Add one to get started.</div>';
const filter=$('#categoryFilter'),old=filter.value;filter.innerHTML='<option value="all">All categories</option>'+cats.map(c=>`<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');filter.value=cats.some(c=>c.id===old)?old:'all';
const selected=filter.value;const txs=m.filter(x=>x.kind==='expense'||x.kind==='income').filter(x=>selected==='all'||x.category===selected).sort((a,b)=>b.date.localeCompare(a.date)||b.created-b.created);
$('#transactionCount').textContent=`${txs.length} ${txs.length===1?'entry':'entries'}`;
$('#transactionList').innerHTML=txs.map(t=>{const c=cats.find(x=>x.id===t.category),inc=t.kind==='income';return `<div class="transaction"><div class="transaction-icon">${inc?'↗':'↘'}</div><div class="transaction-info"><strong>${escapeHtml(t.description)}</strong><span>${escapeHtml(c?.name||'Income')} · ${new Date(t.date+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'})}</span></div><div class="transaction-amount ${inc?'income':''}">${inc?'+':'−'}${money(t.amount)}</div><button class="delete-tx" title="Delete transaction" aria-label="Delete transaction" data-delete="${t.id}">×</button></div>`}).join('')||'<div class="empty">No transactions this month yet.</div>';
fillCategorySelects(cats);$('#poolHint').textContent=`Available in your pool: ${money(s.pool)}`;
}
function fillCategorySelects(cats){const opts=cats.map(c=>`<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');$('#transactionCategory').innerHTML=opts;$('#allocateCategory').innerHTML=opts}
function show(dialog){dialog.showModal()}
function closeDialogs(){document.querySelectorAll('dialog[open]').forEach(d=>d.close())}
document.addEventListener('click',async e=>{const close=e.target.closest('[data-close]');if(close){closeDialogs();return}const del=e.target.closest('[data-delete]');if(del){if(confirm('Delete this transaction?')){await remove(del.dataset.delete);await render();toast('Transaction deleted')}return}const alloc=e.target.closest('[data-allocate]');if(alloc){$('#allocateCategory').value=alloc.dataset.allocate;show($('#allocateDialog'))}});
$('#monthPicker').value=currentMonth=new Date().toISOString().slice(0,7);
$('#monthPicker').addEventListener('change',e=>{currentMonth=e.target.value||new Date().toISOString().slice(0,7);render()});
$('#addTransactionBtn').onclick=()=>{const f=$('#transactionForm');f.reset();f.elements.date.value=today();setType('expense');show($('#transactionDialog'))};
function setType(type){currentType=type;document.querySelectorAll('[data-type]').forEach(b=>b.classList.toggle('selected',b.dataset.type===type));$('#transactionCategoryWrap').style.display=type==='income'?'none':'';$('#transactionCategory').required=type==='expense';$('#transactionHint').textContent=type==='income'?'This amount will be added to your unallocated pool.':'This amount will be deducted from the selected category.';$('#transactionTitle').textContent=type==='income'?'Add income':'New transaction'}
document.querySelectorAll('[data-type]').forEach(b=>b.onclick=()=>setType(b.dataset.type));
$('#transactionForm').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,amount=Number(f.amount.value);if(!Number.isFinite(amount)||amount<=0)return;const date=f.date.value;await put({id:id(),kind:currentType,amount,description:f.description.value.trim(),category:currentType==='expense'?f.category.value:null,date,month:monthOf(date),created:Date.now()});closeDialogs();await render();toast(currentType==='income'?'Income added':'Expense recorded')};
$('#allocateBtn').onclick=()=>show($('#allocateDialog'));
$('#allocateForm').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,amount=Number(f.amount.value),s=sums(await all());if(amount<=0)return;if(amount>s.pool){toast('That exceeds your available pool');return}await put({id:id(),kind:'allocation',amount,category:f.category.value,month:currentMonth,created:Date.now()});f.reset();closeDialogs();await render();toast('Budget allocated')};
$('#addCategoryBtn').onclick=()=>{ $('#categoryForm').reset();show($('#categoryDialog'))};
$('#categoryForm').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,name=f.name.value.trim();if(!name)return;const cats=(await all()).filter(x=>x.kind==='category');if(cats.some(c=>c.name.toLowerCase()===name.toLowerCase())){toast('That category already exists');return}await put({id:id(),kind:'category',name,color:f.color.value});closeDialogs();await render();toast('Category created')};
$('#categoryFilter').onchange=render;
$('#exportBtn').onclick=async()=>{const data={app:'Pocket Budget',version:1,exportedAt:new Date().toISOString(),records:await all()};const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='pocket-budget-backup.json';a.click();URL.revokeObjectURL(url);toast('Backup exported')};
$('#importBtn').onclick=()=>$('#importFile').click();
$('#importFile').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{const data=JSON.parse(await file.text());if(!Array.isArray(data.records))throw Error();if(!confirm('Import this backup? Existing records with matching IDs will be replaced.'))return;for(const r of data.records)if(r.id&&r.kind)await put(r);await render();toast('Backup imported')}catch{toast('Could not read that backup file')}e.target.value=''};
$('#navTransactions').onclick=e=>{e.preventDefault();document.querySelector('.transactions-section').scrollIntoView({behavior:'smooth'})};
$('#navCategories').onclick=e=>{e.preventDefault();document.querySelector('.section-block').scrollIntoView({behavior:'smooth'})};
(async()=>{try{db=await openDB();await ensureDefaults();await render();if('serviceWorker'in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('./sw.js').catch(()=>{});}catch(err){console.error(err);toast('Storage could not be opened in this browser')}})();