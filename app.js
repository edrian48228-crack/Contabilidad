// ContaRoja — PWA con sincronización en la nube (Firebase) y modo offline.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, signOut, updatePassword
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js";
import {
  initializeFirestore, doc, setDoc, deleteDoc, collection,
  onSnapshot, persistentLocalCache, persistentMultipleTabManager, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";

/* ============ Estado ============ */
const LS = {
  fb: 'contaroja_fb_config',
  mode: 'contaroja_mode',          // 'cloud' | 'local'
  localDb: 'contaroja_db_v1',
  localPass: 'contaroja_pass',
  settings: 'contaroja_settings',
};
const defaultDB = { productos: {}, ventas: {}, compras: {} };
const defaultSettings = { name: 'ContaRoja', logo: null };

let mode = localStorage.getItem(LS.mode) || null;          // null hasta decidir
let fbConfig = JSON.parse(localStorage.getItem(LS.fb) || 'null');
let app=null, auth=null, fdb=null, user=null;
let unsubscribers = [];
let db = loadLocalDB();
let settings = loadLocalSettings();

function loadLocalDB(){ try{ return JSON.parse(localStorage.getItem(LS.localDb)) || structuredClone(defaultDB); }catch{ return structuredClone(defaultDB); } }
function loadLocalSettings(){ try{ return JSON.parse(localStorage.getItem(LS.settings)) || structuredClone(defaultSettings); }catch{ return structuredClone(defaultSettings); } }
function saveLocal(){ localStorage.setItem(LS.localDb, JSON.stringify(db)); localStorage.setItem(LS.settings, JSON.stringify(settings)); }
const uid = ()=> Date.now().toString(36) + Math.random().toString(36).slice(2,6);
const fmt = n => new Intl.NumberFormat('es-ES',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(n||0);
const today = ()=> new Date().toLocaleString('es-ES',{dateStyle:'short',timeStyle:'short'});

function $(id){ return document.getElementById(id); }
function show(id){ document.querySelectorAll('.screen, #app').forEach(s=>s.classList.add('hidden')); $(id).classList.remove('hidden'); }
function toast(msg){
  const t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast._t); toast._t = setTimeout(()=>t.classList.add('hidden'), 2200);
}
function setSync(state, label){
  const d=$('syncDot'), t=$('syncTxt');
  d.className='dot '+state; t.textContent=label;
}

/* ============ Arranque ============ */
window.addEventListener('online', ()=>{ if(mode==='cloud' && user) setSync('ok','En línea'); });
window.addEventListener('offline', ()=>{ if(mode==='cloud') setSync('off','Sin conexión (modo offline)'); });

start();
function start(){
  if(!mode){
    // primera vez: ofrecer setup de Firebase
    show('setup');
    return;
  }
  if(mode==='cloud'){
    if(!fbConfig){ show('setup'); return; }
    initFirebase();
  } else {
    show('lock');
  }
}

/* ============ Setup Firebase ============ */
$('saveFbBtn').onclick = ()=>{
  const cfg = {
    apiKey: $('fbApiKey').value.trim(),
    authDomain: $('fbAuthDomain').value.trim(),
    projectId: $('fbProjectId').value.trim(),
    appId: $('fbAppId').value.trim(),
  };
  if(!cfg.apiKey || !cfg.authDomain || !cfg.projectId || !cfg.appId){
    return setupError('Completa los 4 campos.');
  }
  try{
    localStorage.setItem(LS.fb, JSON.stringify(cfg));
    localStorage.setItem(LS.mode, 'cloud');
    fbConfig = cfg; mode='cloud';
    initFirebase();
  }catch(e){ setupError(e.message); }
};
$('skipFbBtn').onclick = ()=>{ localStorage.setItem(LS.mode,'local'); mode='local'; show('lock'); };
function setupError(m){ const e=$('setupError'); e.textContent=m; e.classList.remove('hidden'); }
function resetFirebase(){
  localStorage.removeItem(LS.fb); localStorage.removeItem(LS.mode);
  unsubscribers.forEach(u=>{try{u()}catch{}}); unsubscribers=[];
  location.reload();
}
$('resetFbBtn').onclick = resetFirebase;
$('resetFbBtn2').onclick = resetFirebase;
$('disconnectBtn').onclick = ()=>{
  if(!confirm('¿Desconectar la nube y usar solo este dispositivo? Tus datos en la nube no se borran.')) return;
  localStorage.setItem(LS.mode,'local'); location.reload();
};

/* ============ Firebase ============ */
function initFirebase(){
  try{
    app = initializeApp(fbConfig);
    auth = getAuth(app);
    fdb = initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
    });
  }catch(e){
    setupError('Configuración inválida: ' + e.message);
    show('setup'); return;
  }
  onAuthStateChanged(auth, u=>{
    user = u;
    if(u){ enterApp(); } else { show('auth'); }
  });
}

$('authLoginBtn').onclick = async ()=>{
  const email=$('authEmail').value.trim(), pass=$('authPass').value;
  try{ await signInWithEmailAndPassword(auth, email, pass); }
  catch(e){ authError(traduceErr(e)); }
};
$('authRegisterBtn').onclick = async ()=>{
  const email=$('authEmail').value.trim(), pass=$('authPass').value;
  try{ await createUserWithEmailAndPassword(auth, email, pass); toast('Cuenta creada'); }
  catch(e){ authError(traduceErr(e)); }
};
function authError(m){ const e=$('authError'); e.textContent=m; e.classList.remove('hidden'); }
function traduceErr(e){
  const c=e.code||''; const map={
    'auth/invalid-email':'Correo no válido',
    'auth/missing-password':'Falta la contraseña',
    'auth/weak-password':'Contraseña muy corta (mín. 6)',
    'auth/invalid-credential':'Credenciales incorrectas',
    'auth/email-already-in-use':'Ese correo ya tiene cuenta',
    'auth/network-request-failed':'Sin conexión — intenta de nuevo',
  };
  return map[c] || e.message || 'Error';
}

/* ============ Entrada a la app ============ */
function enterApp(){
  show('app');
  if(mode==='cloud'){
    setSync(navigator.onLine?'ok':'off', navigator.onLine?'En línea':'Sin conexión');
    $('cloudInfo').textContent = `Conectado como ${user.email} · proyecto ${fbConfig.projectId}`;
    $('passSetting').classList.add('hidden'); // se gestiona con Firebase
    suscribirNube();
  } else {
    setSync('off','Local');
    $('cloudInfo').textContent = 'Modo local (sin sincronización).';
    $('passSetting').classList.remove('hidden');
    renderAll();
  }
  applySettings();
}

/* ============ Sincronización en la nube ============ */
function userRoot(){ return `businesses/${user.uid}`; }

function suscribirNube(){
  unsubscribers.forEach(u=>{try{u()}catch{}}); unsubscribers=[];
  db = { productos:{}, ventas:{}, compras:{} };

  // Settings
  unsubscribers.push(onSnapshot(doc(fdb, `${userRoot()}/meta/settings`), snap=>{
    if(snap.exists()){ settings = { ...defaultSettings, ...snap.data() }; applySettings(); }
  }));

  // Colecciones
  ['productos','ventas','compras'].forEach(col=>{
    unsubscribers.push(onSnapshot(collection(fdb, `${userRoot()}/${col}`), snap=>{
      const m = {}; snap.forEach(d=> m[d.id] = { id:d.id, ...d.data() });
      db[col] = m;
      renderAll();
    }, err=>{
      console.error(err);
      setSync('err','Error: '+err.code);
      if(err.code==='permission-denied') toast('Configura las reglas de Firestore (ver README)');
    }));
  });
}

async function cloudSet(col, id, data){
  if(mode!=='cloud') return;
  try{ await setDoc(doc(fdb, `${userRoot()}/${col}/${id}`), { ...data, updatedAt: serverTimestamp() }); }
  catch(e){ console.error(e); toast('Error al guardar: '+e.code); }
}
async function cloudDel(col, id){
  if(mode!=='cloud') return;
  try{ await deleteDoc(doc(fdb, `${userRoot()}/${col}/${id}`)); }
  catch(e){ console.error(e); }
}
async function cloudSettings(){
  if(mode!=='cloud') return;
  try{ await setDoc(doc(fdb, `${userRoot()}/meta/settings`), settings); }
  catch(e){ console.error(e); }
}

/* ============ Bloqueo local ============ */
function getLocalPass(){ return localStorage.getItem(LS.localPass) || '1234'; }
$('lockBtn').onclick = tryLocalUnlock;
$('lockPass').addEventListener('keydown', e=>{ if(e.key==='Enter') tryLocalUnlock(); });
function tryLocalUnlock(){
  const v=$('lockPass').value;
  if(v === getLocalPass()){
    $('lockError').classList.add('hidden'); $('lockPass').value='';
    enterApp();
  } else { $('lockError').classList.remove('hidden'); }
}
$('logoutBtn').onclick = async ()=>{
  if(mode==='cloud' && user){ try{ await signOut(auth); }catch{} }
  else { show('lock'); }
};

/* ============ Tabs ============ */
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>{
  document.querySelectorAll('.tab').forEach(x=>x.classList.remove('active'));
  document.querySelectorAll('.panel').forEach(x=>x.classList.remove('active'));
  b.classList.add('active'); $('tab-'+b.dataset.tab).classList.add('active');
});

/* ============ CRUD ============ */
function listProductos(){ return Object.values(db.productos).sort((a,b)=> (a.nombre||'').localeCompare(b.nombre||'')); }
function listVentas(){ return Object.values(db.ventas).sort((a,b)=> (b.ts||0)-(a.ts||0)); }
function listCompras(){ return Object.values(db.compras).sort((a,b)=> (b.ts||0)-(a.ts||0)); }

$('formProducto').onsubmit = async e=>{
  e.preventDefault();
  const nombre = pNombre.value.trim(); if(!nombre) return;
  const id = uid();
  const prod = { id, nombre, categoria: pCategoria.value, stock: +pStock.value||0 };
  db.productos[id]=prod; persistAndRender();
  await cloudSet('productos', id, prod);
  e.target.reset(); pStock.value=0; toast('Producto añadido');
};
async function delProducto(id){
  if(!confirm('¿Eliminar producto?')) return;
  delete db.productos[id]; persistAndRender();
  await cloudDel('productos', id);
}

$('formVenta').onsubmit = async e=>{
  e.preventDefault();
  const pid=vProducto.value; if(!pid) return toast('Crea un producto primero');
  const prod = db.productos[pid];
  const cant=+vCantidad.value, precio=+vPrecio.value;
  if(cant > (prod.stock||0)) return toast('Stock insuficiente');
  prod.stock -= cant;
  const id=uid(), ts=Date.now();
  const venta = { id, ts, fecha:today(), productoId:pid, productoNombre:prod.nombre, cantidad:cant, precio, total:cant*precio, cliente:vCliente.value.trim() };
  db.ventas[id]=venta; persistAndRender();
  await Promise.all([ cloudSet('ventas', id, venta), cloudSet('productos', pid, prod) ]);
  e.target.reset(); vCantidad.value=1; toast('Venta registrada');
};
async function delVenta(id){
  if(!confirm('¿Eliminar venta?')) return;
  const v=db.ventas[id]; const p=db.productos[v.productoId];
  if(p){ p.stock=(p.stock||0)+v.cantidad; await cloudSet('productos', p.id, p); }
  delete db.ventas[id]; persistAndRender();
  await cloudDel('ventas', id);
}

$('formCompra').onsubmit = async e=>{
  e.preventDefault();
  const pid=cProducto.value; if(!pid) return toast('Crea un producto primero');
  const prod = db.productos[pid];
  const cant=+cCantidad.value, costo=+cCosto.value;
  prod.stock = (prod.stock||0) + cant;
  const id=uid(), ts=Date.now();
  const compra = { id, ts, fecha:today(), productoId:pid, productoNombre:prod.nombre, cantidad:cant, costo, total:cant*costo, proveedor:cProveedor.value.trim() };
  db.compras[id]=compra; persistAndRender();
  await Promise.all([ cloudSet('compras', id, compra), cloudSet('productos', pid, prod) ]);
  e.target.reset(); cCantidad.value=1; toast('Compra registrada');
};
async function delCompra(id){
  if(!confirm('¿Eliminar compra?')) return;
  const c=db.compras[id]; const p=db.productos[c.productoId];
  if(p){ p.stock=Math.max(0,(p.stock||0)-c.cantidad); await cloudSet('productos', p.id, p); }
  delete db.compras[id]; persistAndRender();
  await cloudDel('compras', id);
}

function persistAndRender(){ if(mode==='local') saveLocal(); renderAll(); }

/* ============ Render ============ */
function renderProductos(){
  const ps = listProductos();
  const tb = document.querySelector('#tablaProductos tbody');
  tb.innerHTML = ps.map(p=>`
    <tr><td><b>${esc(p.nombre)}</b></td><td>${esc(p.categoria)}</td><td>${p.stock||0}</td>
    <td><button class="del" data-id="${p.id}" data-act="dp">Eliminar</button></td></tr>`).join('')
    || `<tr><td colspan="4" class="muted" style="padding:1.4rem">Aún no hay productos.</td></tr>`;
  tb.querySelectorAll('[data-act="dp"]').forEach(b=>b.onclick=()=>delProducto(b.dataset.id));
  const opts = ps.map(p=>`<option value="${p.id}">${esc(p.nombre)} (stock ${p.stock||0})</option>`).join('');
  vProducto.innerHTML = opts || '<option value="">Crea un producto primero</option>';
  cProducto.innerHTML = opts || '<option value="">Crea un producto primero</option>';
  kpiProductos.textContent = ps.length;
}
function renderVentas(){
  const tb = document.querySelector('#tablaVentas tbody');
  const arr = listVentas().slice(0,80);
  tb.innerHTML = arr.map(v=>`
    <tr><td>${esc(v.fecha)}</td><td>${esc(v.productoNombre)}</td><td>${v.cantidad}</td>
    <td><b>${fmt(v.total)}</b></td><td>${esc(v.cliente||'—')}</td>
    <td><button class="del" data-id="${v.id}" data-act="dv">×</button></td></tr>`).join('')
    || `<tr><td colspan="6" class="muted" style="padding:1.4rem">Sin ventas todavía.</td></tr>`;
  tb.querySelectorAll('[data-act="dv"]').forEach(b=>b.onclick=()=>delVenta(b.dataset.id));
}
function renderCompras(){
  const tb = document.querySelector('#tablaCompras tbody');
  const arr = listCompras().slice(0,80);
  tb.innerHTML = arr.map(c=>`
    <tr><td>${esc(c.fecha)}</td><td>${esc(c.productoNombre)}</td><td>${c.cantidad}</td>
    <td><b>${fmt(c.total)}</b></td><td>${esc(c.proveedor||'—')}</td>
    <td><button class="del" data-id="${c.id}" data-act="dc">×</button></td></tr>`).join('')
    || `<tr><td colspan="6" class="muted" style="padding:1.4rem">Sin compras todavía.</td></tr>`;
  tb.querySelectorAll('[data-act="dc"]').forEach(b=>b.onclick=()=>delCompra(b.dataset.id));
}
function renderDashboard(){
  const ventas = listVentas(), compras = listCompras();
  const ingresos = ventas.reduce((s,v)=>s+(v.total||0),0);
  const egresos = compras.reduce((s,c)=>s+(c.total||0),0);
  kpiIngresos.textContent = fmt(ingresos);
  kpiEgresos.textContent = fmt(egresos);
  kpiGanancia.textContent = fmt(ingresos-egresos);
  const movs = [
    ...ventas.map(v=>({ts:v.ts,fecha:v.fecha,tipo:'Venta',concepto:`${v.cantidad} × ${v.productoNombre}${v.cliente?' → '+v.cliente:''}`,monto:v.total,sign:'+'})),
    ...compras.map(c=>({ts:c.ts,fecha:c.fecha,tipo:'Compra',concepto:`${c.cantidad} × ${c.productoNombre}${c.proveedor?' ← '+c.proveedor:''}`,monto:c.total,sign:'-'})),
  ].sort((a,b)=>(b.ts||0)-(a.ts||0)).slice(0,10);
  const tb = document.querySelector('#tablaMovs tbody');
  tb.innerHTML = movs.map(m=>`
    <tr><td>${esc(m.fecha)}</td>
    <td><b style="color:${m.sign==='+'?'var(--good)':'var(--bad)'}">${m.tipo}</b></td>
    <td>${esc(m.concepto)}</td>
    <td style="color:${m.sign==='+'?'var(--good)':'var(--bad)'};font-weight:700">${m.sign} ${fmt(m.monto)}</td></tr>`).join('')
    || `<tr><td colspan="4" class="muted" style="padding:1.4rem">Aún no hay movimientos.</td></tr>`;
}
function renderAll(){ renderProductos(); renderVentas(); renderCompras(); renderDashboard(); }
function esc(s){ return String(s??'').replace(/[<>&"]/g, c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c])); }

/* ============ Ajustes ============ */
function applySettings(){
  $('brandName').textContent = settings.name;
  $('lockName').textContent = settings.name;
  $('authTitle').textContent = settings.name;
  document.title = settings.name + ' — Contabilidad';
  $('setName').value = settings.name;
  const logo = settings.logo || './icons/icon-512.png';
  $('brandLogo').src = logo; $('lockLogo').src = logo; $('authLogo').src = logo;
}
$('saveName').onclick = async ()=>{
  const v=$('setName').value.trim(); if(!v) return;
  settings.name=v; saveLocal(); applySettings(); await cloudSettings(); toast('Nombre actualizado');
};
$('setLogo').addEventListener('change', e=>{
  const f=e.target.files[0]; if(!f) return;
  if(f.size > 700*1024) return toast('Logo demasiado grande (máx ~700KB)');
  const r=new FileReader();
  r.onload = async ()=>{ settings.logo=r.result; saveLocal(); applySettings(); await cloudSettings(); toast('Logo actualizado'); };
  r.readAsDataURL(f);
});
$('resetLogo').onclick = async ()=>{ settings.logo=null; saveLocal(); applySettings(); await cloudSettings(); toast('Logo restablecido'); };

$('savePass').onclick = async ()=>{
  const o=$('oldPass').value, n=$('newPass').value, msg=$('passMsg');
  if(mode==='cloud'){
    try{ await updatePassword(user, n); msg.textContent='✓ Contraseña actualizada'; msg.style.color='var(--good)'; }
    catch(e){ msg.textContent = traduceErr(e); msg.style.color='var(--bad)'; }
    return;
  }
  if(o!==getLocalPass()){ msg.textContent='Contraseña actual incorrecta'; msg.style.color='var(--bad)'; return; }
  if(!n||n.length<3){ msg.textContent='Mínimo 3 caracteres'; msg.style.color='var(--bad)'; return; }
  localStorage.setItem(LS.localPass, n); $('oldPass').value=''; $('newPass').value='';
  msg.textContent='✓ Contraseña actualizada'; msg.style.color='var(--good)';
};

$('exportData').onclick = ()=>{
  const blob = new Blob([JSON.stringify({db,settings},null,2)],{type:'application/json'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob);
  a.download=`contaroja-backup-${new Date().toISOString().slice(0,10)}.json`; a.click();
};
$('importBtn').onclick = ()=> importFile.click();
$('importFile').addEventListener('change', e=>{
  const f=e.target.files[0]; if(!f) return;
  const r=new FileReader();
  r.onload = async ()=>{
    try{
      const data = JSON.parse(r.result);
      if(data.settings){ settings=data.settings; await cloudSettings(); }
      if(data.db){
        if(mode==='cloud'){
          for(const col of ['productos','ventas','compras'])
            for(const [id,obj] of Object.entries(data.db[col]||{})) await cloudSet(col, id, obj);
        } else { db=data.db; saveLocal(); }
      }
      applySettings(); renderAll(); toast('Datos importados');
    }catch{ toast('Archivo inválido'); }
  };
  r.readAsText(f);
});
$('wipeData').onclick = async ()=>{
  if(!confirm('Esto borrará TODOS los datos. ¿Continuar?')) return;
  if(mode==='cloud'){
    for(const col of ['productos','ventas','compras'])
      for(const id of Object.keys(db[col])) await cloudDel(col, id);
  } else {
    db = structuredClone(defaultDB); saveLocal(); renderAll();
  }
  toast('Datos borrados');
};

/* ============ Service worker ============ */
if('serviceWorker' in navigator){
  window.addEventListener('load', ()=> navigator.serviceWorker.register('./sw.js').catch(()=>{}));
}
