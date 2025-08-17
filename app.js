(() => {
const $ = sel => document.querySelector(sel);
const LS_KEY = 'wl471_';

const L = k => localStorage.getItem(LS_KEY + k);
const S = (k, v) => localStorage.setItem(LS_KEY + k, v);
const J = (k, v) => localStorage.setItem(LS_KEY + k, JSON.stringify(v));
const G = (k, def) => { try { return JSON.parse(L(k) || ''); } catch { return def; } };

// THEME
function applyTheme() {
  const mode = L('theme') || 'light';
  document.documentElement.classList.toggle('dark', mode === 'dark');
  $('#themeMode').value = mode;
}
function setTheme(mode) { S('theme', mode); applyTheme(); }

// STORE / ACCOUNTS
function uid(){ return Date.now().toString(36)+Math.random().toString(36).slice(2,7); }
function getStore(){ return G('store', null); }
function setStore(s){ J('store', s); }
function getUser(){ return G('user', null); }
function setUser(u){ J('user', u); }

// DATA
function loadLeads(){ return G('leads', []); }
function saveLeads(arr){ J('leads', arr); autoBackup(); }

// BACKUP
function autoBackup(){
  const b = { when: new Date().toISOString(), store:getStore(), user:getUser(), leads:loadLeads() };
  J('backup', b);
  $('#backupInfo') && ($('#backupInfo').textContent = 'Last backup: just now');
}
function restoreBackup(){
  const b = G('backup', null);
  if(!b){ alert('No backup found.'); return; }
  if(b.store) setStore(b.store);
  if(b.user) setUser(b.user);
  if(b.leads) J('leads', b.leads);
  alert('Backup restored.');
  routeHome();
}

// NOTIFICATIONS
async function ensureNotifs(){
  if(!('Notification' in window)) return false;
  if(Notification.permission === 'granted') return true;
  if(Notification.permission === 'denied'){ alert('Notifications blocked in iOS settings'); return false; }
  const perm = await Notification.requestPermission();
  return perm === 'granted';
}
function notify(msg){
  if(Notification.permission === 'granted') new Notification('Wireless Leads', { body: msg });
}
function scheduleDailySummary(){
  const time = $('#dailyTime')?.value || L('dailyTime') || '18:00';
  S('dailyTime', time);
  // poll every minute to match hour:minute
  if(window._dailyTimer) clearInterval(window._dailyTimer);
  window._dailyTimer = setInterval(()=>{
    const now = new Date();
    const hh = String(now.getHours()).padStart(2,'0');
    const mm = String(now.getMinutes()).padStart(2,'0');
    if(hh+':'+mm === (L('dailyTime') || '18:00')){
      const leads = loadLeads();
      const cons = leads.filter(l=>l.type!=='Business').length;
      const biz = leads.filter(l=>l.type==='Business').length;
      const closed = leads.filter(l=>l.stage==='Closed').length;
      notify(`Daily Summary: ${leads.length} leads (${cons} Consumer, ${biz} Business, ${closed} Closed)`);
    }
  }, 60000);
}

// UI HELPERS
function card(title, body){ return `<div class="card"><h3>${title}</h3>${body}</div>`; }
function kpi(label, val){ return `<div class="kpi"><div class="muted">${label}</div><div style="font-size:1.4rem;font-weight:700">${val}</div></div>`; }

// LOGIN FLOW (optional; if user exists, skip)
function showLogin(){
  const dlg = $('#modalLogin');
  dlg.showModal();
  $('#btnDoLogin').onclick = () => {
    const pin = $('#loginPin').value.trim();
    const name = $('#loginName').value.trim();
    const role = $('#loginRole').value;
    if(!pin || !name){ alert('Enter store PIN and name'); return; }

    let store = getStore();
    if(!store){
      // create store profile
      if(!/^[0-9]{4,6}$/.test(pin)){ alert('PIN must be 4–6 digits'); return; }
      store = { id: uid(), name: 'AT&T Store', pin, employees: [] };
      setStore(store);
    }else{
      if(store.pin !== pin){ alert('Incorrect store PIN'); return; }
    }
    // create/find user
    let user = getUser();
    if(!user){ user = { id: uid(), name, role, storeId: store.id }; }
    else { user.name = name; user.role = role; }
    setUser(user);

    // add to store employees list if missing
    store = getStore();
    if(!store.employees.find(e=>e.id===user.id)){
      store.employees.push({ id: user.id, name: user.name, role: user.role });
      setStore(store);
    }

    dlg.close();
    routeHome();
  };
}

// SUPERVISOR: change PIN
function changeStorePin(newPin){
  if(!/^[0-9]{4,6}$/.test(newPin)){ alert('PIN must be 4–6 digits'); return; }
  const user = getUser(); if(!user || user.role!=='Supervisor'){ alert('Supervisor only'); return; }
  const store = getStore(); if(!store){ alert('No store'); return; }
  store.pin = newPin; setStore(store); autoBackup(); alert('Store PIN updated');
}

// DASHBOARDS
function employeeDashboard(){
  const user = getUser();
  const all = loadLeads();
  const mine = all.filter(l => (l.ownerId===user.id || l.owner===user.name));

  const total = mine.length;
  const closed = mine.filter(l=>l.stage==='Closed').length;
  const conv = total? Math.round((closed/total)*100) : 0;
  const cons = mine.filter(l=>l.type!=='Business').length;
  const biz = mine.filter(l=>l.type==='Business').length;

  const recent = mine.slice(-3).reverse().map(l=>`<li>${l.name} — ${l.stage} (${l.type})</li>`).join('') || '<li class="muted">No recent activity</li>';

  const goals = `Close at least 2 leads today • You have ${closed} closed so far.`;

  const home = `
    <div class="kpis">
      ${kpi('My Leads', total)}
      ${kpi('Closed', closed)}
      ${kpi('Conversion', conv + '%')}
      ${kpi('Business / Consumer', biz + ' / ' + cons)}
    </div>
    ${card('Today\'s Goals', `<p>${goals}</p>`)}
    ${card('Recent Activity', `<ul>${recent}</ul>`)}
    ${card('Charts', `<canvas id="typeChart" height="200"></canvas><br/><canvas id="stageChart" height="200"></canvas>`)}
  `;
  $('#content').innerHTML = home;

  // charts
  const typeCounts = [cons, biz];
  new Chart($('#typeChart'), {
    type:'pie', data:{ labels:['Consumer','Business'], datasets:[{ data:typeCounts, backgroundColor:['#0a84ff','#10b981'] }] }
  });
  const stages = ['New','Contacted','Qualified','Closed'];
  const stageCounts = stages.map(s=> mine.filter(l=>l.stage===s).length );
  new Chart($('#stageChart'), {
    type:'bar', data:{ labels:stages, datasets:[{ label:'My Pipeline', data:stageCounts, backgroundColor:'#0057B7' }] }
  });
}

function supervisorDashboard(){
  const all = loadLeads();
  const total = all.length;
  const closed = all.filter(l=>l.stage==='Closed').length;
  const conv = total? Math.round((closed/total)*100) : 0;
  const cons = all.filter(l=>l.type!=='Business').length;
  const biz = all.filter(l=>l.type==='Business').length;

  // by employee
  const store = getStore();
  let empList = '';
  for(const emp of (store?.employees||[])){
    const arr = all.filter(l=>l.ownerId===emp.id || l.owner===emp.name);
    const t = arr.length;
    const c = arr.filter(l=>l.stage==='Closed').length;
    const cv = t? Math.round(100*c/t):0;
    empList += `<tr><td>${emp.name}</td><td>${t}</td><td>${c}</td><td>${cv}%</td></tr>`;
  }
  if(!empList) empList = '<tr><td colspan="4" class="muted">No employees yet</td></tr>';

  const home = `
    <div class="kpis">
      ${kpi('Total Leads', total)}
      ${kpi('Closed', closed)}
      ${kpi('Conversion', conv + '%')}
      ${kpi('Business / Consumer', biz + ' / ' + cons)}
    </div>
    ${card('Team Overview', `<table class="table"><thead><tr><th>Employee</th><th>Total</th><th>Closed</th><th>Conv</th></tr></thead><tbody>${empList}</tbody></table>`)}
    ${card('Charts', `<canvas id="typeChart" height="200"></canvas><br/><canvas id="stageChart" height="200"></canvas>`)}
  `;
  $('#content').innerHTML = home;

  new Chart($('#typeChart'), { type:'pie', data:{ labels:['Consumer','Business'], datasets:[{ data:[cons,biz], backgroundColor:['#0a84ff','#10b981'] }] } });
  const stages = ['New','Contacted','Qualified','Closed'];
  const stageCounts = stages.map(s=> all.filter(l=>l.stage===s).length );
  new Chart($('#stageChart'), { type:'bar', data:{ labels:stages, datasets:[{ label:'Pipeline', data:stageCounts, backgroundColor:'#0057B7' }] } });
}

// STORE PROFILE MODAL
function openStoreProfile(){
  const store = getStore(); if(!store){ alert('No store'); return; }
  const body = $('#storeProfileBody');
  const all = loadLeads();
  const total = all.length, closed = all.filter(l=>l.stage==='Closed').length;
  body.innerHTML = `
    <div>${store.name} • PIN: <b>${store.pin}</b></div>
    <div class="muted">Employees: ${(store.employees||[]).map(e=>e.name).join(', ')||'—'}</div>
    <div>Total Leads: <b>${total}</b> • Closed: <b>${closed}</b></div>
  `;
  $('#modalStoreProfile').showModal();
}

// HOME ROUTER
function routeHome(){
  const u = getUser();
  $('#whoami').textContent = u? (u.name + ' • ' + u.role) : 'Not signed in';
  if(!u){ showLogin(); return; }
  if(u.role === 'Supervisor') supervisorDashboard(); else employeeDashboard();
}

// LEADS CRUD UI
function showAddLead(){
  const u = getUser(); if(!u){ return showLogin(); }
  $('#content').innerHTML = card('Add Lead', `
    <div class="grid cols-2">
      <label>Name <input id="l_name"></label>
      <label>Type <select id="l_type"><option>Consumer</option><option>Business</option></select></label>
      <label>Stage <select id="l_stage"><option>New</option><option>Contacted</option><option>Qualified</option><option>Closed</option></select></label>
      <label>Notes <input id="l_notes" placeholder="Notes"></label>
    </div>
    <div class="row right"><button id="btnSaveLead" class="btn primary">Save Lead</button></div>
  `);
  $('#btnSaveLead').onclick = () => {
    const name = $('#l_name').value.trim();
    if(!name){ alert('Name required'); return; }
    const lead = {
      id: uid(),
      name,
      type: $('#l_type').value,
      stage: $('#l_stage').value,
      notes: $('#l_notes').value.trim(),
      owner: u.name,
      ownerId: u.id,
      created_at: new Date().toISOString()
    };
    const arr = loadLeads(); arr.unshift(lead); saveLeads(arr);
    notify('New lead: ' + lead.name);
    routeHome();
  };
}
function showLeads(){
  const u = getUser(); if(!u){ return showLogin(); }
  const all = loadLeads();
  const mine = (u.role==='Supervisor')? all : all.filter(l=>l.ownerId===u.id || l.owner===u.name);
  let rows = '';
  for(const l of mine){
    rows += `<tr>
      <td>${l.name}</td>
      <td>${l.type}</td>
      <td>${l.stage}</td>
      <td>${l.owner||''}</td>
      <td>
        <button data-act="del" data-id="${l.id}" class="btn small">🗑️</button>
      </td>
    </tr>`;
  }
  if(!rows) rows = `<tr><td colspan="5" class="muted">No leads yet</td></tr>`;
  $('#content').innerHTML = card('Leads', `<table class="table"><thead><tr><th>Name</th><th>Type</th><th>Stage</th><th>Owner</th><th>Actions</th></tr></thead><tbody id="leadRows">${rows}</tbody></table>`);
  $('#leadRows').onclick = (e)=>{
    const b = e.target.closest('button[data-act]'); if(!b) return;
    const id = b.getAttribute('data-id');
    if(b.dataset.act==='del'){
      if(confirm('Delete this lead?')){
        const arr = loadLeads().filter(x=>x.id!==id); saveLeads(arr);
        notify('Lead deleted');
        showLeads();
      }
    }
  };
}

// QUOTES placeholder
function showQuotes(){
  $('#content').innerHTML = card('Quotes', '<p>Quote tool coming next (offline AT&T plans & devices).</p>');
}

// SETTINGS MODAL
function openSettings(){
  $('#acctInfo').textContent = JSON.stringify(getUser()) + ' | Store: ' + (getStore()?.name||'—');
  $('#themeMode').value = L('theme') || 'light';
  $('#dailyTime').value = L('dailyTime') || '18:00';
  $('#backupInfo').textContent = G('backup', null)? ('Last backup: '+G('backup',null).when) : 'No backups yet';
  $('#modalSettings').showModal();
}

// EVENT BINDINGS
$('#btnHome').onclick = routeHome;
$('#btnAdd').onclick = showAddLead;
$('#btnLeads').onclick = showLeads;
$('#btnQuotes').onclick = showQuotes;
$('#btnDashboard').onclick = supervisorDashboard;
$('#btnSettings').onclick = openSettings;
$('#btnEnableNotif').onclick = ensureNotifs;
$('#btnCloseSettings').onclick = ()=> $('#modalSettings').close();
$('#btnBackup').onclick = autoBackup;
$('#btnRestore').onclick = restoreBackup;
$('#btnChangePin').onclick = ()=> changeStorePin($('#newStorePin').value.trim());
$('#btnStoreProfile').onclick = openStoreProfile;
$('#btnCloseStoreProfile').onclick = ()=> $('#modalStoreProfile').close();
$('#themeMode').onchange = (e)=> setTheme(e.target.value);
$('#dailyTime').onchange = scheduleDailySummary;

// FIRST RUN: sample store, accounts, leads (only if nothing exists)
(function seed(){
  if(getStore() || getUser() || loadLeads().length) return;
  const store = { id: uid(), name:'AT&T Store 123', pin:'1234', employees:[] };
  setStore(store);
  const supervisor = { id: uid(), name:'Taylor (Supervisor)', role:'Supervisor', storeId: store.id };
  const emp1 = { id: uid(), name:'Jordan (Employee)', role:'Employee', storeId: store.id };
  setUser(supervisor);
  store.employees = [{id:supervisor.id, name:supervisor.name, role:supervisor.role}, {id:emp1.id, name:emp1.name, role:emp1.role}];
  setStore(store);
  const leads = [
    { id:uid(), name:'John Doe', type:'Consumer', stage:'New', notes:'iPhone 15', owner:emp1.name, ownerId:emp1.id, created_at:new Date().toISOString() },
    { id:uid(), name:'Jane Smith', type:'Business', stage:'Contacted', notes:'Small biz', owner:emp1.name, ownerId:emp1.id, created_at:new Date().toISOString() },
    { id:uid(), name:'Alice Johnson', type:'Consumer', stage:'Qualified', notes:'Family plan', owner:emp1.name, ownerId:emp1.id, created_at:new Date().toISOString() },
    { id:uid(), name:'Bob Williams', type:'Business', stage:'Closed', notes:'10 lines', owner:emp1.name, ownerId:emp1.id, created_at:new Date().toISOString() },
    { id:uid(), name:'Maria Garcia', type:'Consumer', stage:'Closed', notes:'Galaxy S24', owner:emp1.name, ownerId:emp1.id, created_at:new Date().toISOString() }
  ];
  saveLeads(leads);
})();

// INIT
applyTheme();
scheduleDailySummary();
routeHome();
})();