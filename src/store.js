/* Vedettencup persistence. No existing Pool production project is selected. */
(function (root, factory) {
  const api = factory(root, root.VCEngine || (typeof module === 'object' && module.exports ? require('./engine.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.VCStore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root, Engine) {
  'use strict';
  const DB_NAME = 'vedettencup-functional-v1';
  const shared = root.__vcMemoryStorage || (root.__vcMemoryStorage = {states:new Map(),meta:new Map(),listeners:new Set(),lock:Promise.resolve()});
  const copy = x => x == null ? x : JSON.parse(JSON.stringify(x));
  const now = () => new Date().toISOString();
  const id = () => root.crypto && root.crypto.randomUUID ? root.crypto.randomUUID() : 'vc-' + Date.now().toString(36) + Math.random().toString(36).slice(2);
  const failure = (message,code,details) => Object.assign(new Error(message),{code:code || 'STORE_ERROR',details:details || null});
  function secureToken() {
    if (root.crypto && root.crypto.getRandomValues) { const a=new Uint8Array(32);root.crypto.getRandomValues(a);return Array.from(a,x=>x.toString(16).padStart(2,'0')).join(''); }
    return id()+id(); // Only used in the clearly labelled local test adapter.
  }
  function safeSessionGet(k) { try { return JSON.parse(root.sessionStorage.getItem(k) || 'null'); } catch (_) { return null; } }
  function safeSessionSet(k,v) { try { root.sessionStorage.setItem(k,JSON.stringify(v)); } catch (_) {} }
  function validateState(input) {
    let s;
    try { s=copy(input); } catch (_) { throw failure('Het bestand bevat geen leesbaar toernooi.','INVALID_STATE'); }
    if (!s || s.schemaVersion !== 1 || typeof s.id !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(s.id) || !s.name || typeof s.name !== 'string' || s.name.length > 180 || !Number.isInteger(s.revision) || s.revision < 0 || !Array.isArray(s.pairs) || s.pairs.length > 128 || !Array.isArray(s.tables) || s.tables.length < 1 || s.tables.length > 32 || !Array.isArray(s.stages) || !s.settings) throw failure('Dit bestand is geen geldige Vedettencup-back-up van deze versie.','INVALID_STATE');
    if (JSON.stringify(s).length > 850000) throw failure('Deze back-up is te groot (maximaal 850 kB).','INVALID_STATE');
    const pairIds=new Set(),tableIds=new Set(),matchIds=new Set(),stageIds=new Set();
    function checkKey(v) { return typeof v === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(v); }
    for (const p of s.pairs) { if (!checkKey(p.id) || pairIds.has(p.id) || typeof p.name !== 'string' || !p.name.trim() || p.name.length > 240) throw failure('Ongeldige of dubbele koppels.','INVALID_STATE'); pairIds.add(p.id); }
    for (const t of s.tables) { if (!checkKey(String(t.id)) || tableIds.has(String(t.id)) || !['tablet','central'].includes(t.mode)) throw failure('Ongeldige tafels.','INVALID_STATE');tableIds.add(String(t.id)); }
    for (const stage of s.stages) {
      if (!checkKey(stage.id) || stageIds.has(stage.id) || !Array.isArray(stage.matches) || !Array.isArray(stage.pools)) throw failure('Ongeldige ronde.','INVALID_STATE');stageIds.add(stage.id);
      const assigned=new Set();
      for (const pool of stage.pools) { if (!checkKey(pool.id) || !tableIds.has(String(pool.tableId)) || !Array.isArray(pool.pairIds)) throw failure('Ongeldige poule.','INVALID_STATE'); for (const p of pool.pairIds) { if (!pairIds.has(p) || assigned.has(p)) throw failure('Een koppel ontbreekt of staat dubbel in de ronde.','INVALID_STATE'); assigned.add(p); } }
      for (const m of stage.matches) {
        if (!checkKey(m.id) || matchIds.has(m.id) || m.stageId !== stage.id || !pairIds.has(m.a) || !pairIds.has(m.b) || m.a === m.b || !tableIds.has(String(m.tableId)) || !['scheduled','completed','void'].includes(m.status) || !Number.isInteger(m.revision) || m.revision < 0) throw failure('Ongeldige wedstrijd.','INVALID_STATE');
        if (m.status === 'completed' && ![m.a,m.b].includes(m.winner)) throw failure('Afgeronde wedstrijd zonder winnaar.','INVALID_STATE');
        for (const k of ['bankA','bankB','framesA','framesB']) if (!Number.isInteger(m[k]) || m[k] < 0) throw failure('Ongeldige wedstrijdscore.','INVALID_STATE');
        matchIds.add(m.id);
      }
    }
    if (s.activeStageId && !stageIds.has(s.activeStageId)) throw failure('Actieve ronde ontbreekt.','INVALID_STATE');
    if (Engine.validateState) { const result=Engine.validateState(s);if(!result.ok)throw failure(result.errors.join(' '),'INVALID_STATE'); }
    return s;
  }
  function brief(s) { return {id:s.id,name:s.name,isTest:!!s.isTest,updatedAt:s.updatedAt,published:!!s.published}; }
  function normalizedAction(a) { return {id:a.id || id(),type:a.type,payload:copy(a.payload || {})}; }

  class Persistence {
    constructor(db) { this.db=db;this.persistent=!!db; }
    static async open() {
      if (!root.indexedDB) return new Persistence(null);
      try {
        const db=await new Promise((resolve,reject)=>{
          const req=root.indexedDB.open(DB_NAME,1);
          req.onupgradeneeded=()=>{ const db=req.result;db.createObjectStore('states',{keyPath:'id'});db.createObjectStore('meta',{keyPath:'key'}); };
          req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(failure('Lokale opslag wordt geblokkeerd.'));
        });
        return new Persistence(db);
      } catch (_) { return new Persistence(null); }
    }
    async get(store,key) {
      if (!this.db) return copy(shared[store].get(key));
      return new Promise((resolve,reject)=>{ const q=this.db.transaction(store).objectStore(store).get(key);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error); });
    }
    async all(store) {
      if (!this.db) return copy([...shared[store].values()]);
      return new Promise((resolve,reject)=>{ const q=this.db.transaction(store).objectStore(store).getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error); });
    }
    async putMeta(key,value) {
      if (!this.db) { shared.meta.set(key,{key,value:copy(value)});return; }
      return new Promise((resolve,reject)=>{ const tx=this.db.transaction('meta','readwrite');tx.objectStore('meta').put({key,value});tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error); });
    }
    async atomic(tournamentId,callback) {
      // Callback is synchronous. Reads and writes stay inside one IDB transaction.
      if (!this.db) {
        const run=shared.lock.then(()=>{
          const meta=new Map([...shared.meta].map(([k,v])=>[k,copy(v.value)]));
          const result=callback(copy(shared.states.get(tournamentId)),meta);
          if (result.state) shared.states.set(tournamentId,copy(result.state));
          for (const [k,v] of result.meta || []) shared.meta.set(k,{key:k,value:copy(v)});
          return copy(result.value !== undefined ? result.value : result.state);
        });
        shared.lock=run.catch(()=>{});return run;
      }
      return new Promise((resolve,reject)=>{
        const tx=this.db.transaction(['states','meta'],'readwrite'),st=tx.objectStore('states'),mt=tx.objectStore('meta');
        let state,meta,remaining=2,result,error;
        const complete=()=>{
          if (--remaining) return;
          try {
            const r=callback(state,new Map(meta.map(x=>[x.key,x.value])));
            if (r.state) st.put(r.state);
            for (const [key,value] of r.meta || []) mt.put({key,value});
            result=r.value !== undefined ? r.value : r.state;
          } catch(e) { error=e;tx.abort(); }
        };
        const q=st.get(tournamentId),m=mt.getAll();q.onsuccess=()=>{state=q.result;complete();};m.onsuccess=()=>{meta=m.result;complete();};
        tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(error || tx.error);tx.onabort=()=>reject(error || tx.error || failure('Opslaan afgebroken.'));
      });
    }
    close() { if (this.db) this.db.close(); }
  }

  class LocalStore {
    constructor(persistence,options) {
      this.db=persistence;this.kind='local';this.role=options.role || 'admin';this.tableId=null;this.tournamentId=null;this.session=null;
      this.uid=id();this.onStatus=options.onStatus || (()=>{});this.listeners=new Map();this.closed=false;
      this.receive=msg=>{ if (msg && msg.tournamentId) this.emit(msg.tournamentId); };
      shared.listeners.add(this.receive);
      if (root.BroadcastChannel) { this.channel=new root.BroadcastChannel('vedettencup-local-v1');this.channel.onmessage=e=>this.receive(e.data); }
      this.status();
    }
    status(error) { this.onStatus({online:true,pending:0,error:error || null,label:this.db.persistent ? 'Lokaal opgeslagen · alleen deze browser' : 'Tijdelijke opslag · exporteer een back-up',persistent:this.db.persistent}); }
    changed(tid) { for(const fn of shared.listeners) fn({tournamentId:tid});if(this.channel)this.channel.postMessage({tournamentId:tid});this.status(); }
    async emit(tid) { if(this.closed)return;const listeners=this.listeners.get(tid);if(!listeners)return;const state=await this.get(tid);for(const cb of listeners)cb(copy(state)); }
    async list() { return (await this.db.all('states')).map(brief).sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt))); }
    async get(tid) { return (await this.db.get('states',tid)) || null; }
    async getServerState(tid) { return this.get(tid); }
    async create(input) {
      if(this.role!=='admin')throw failure('Alleen beheer kan een toernooi maken.','PERMISSION_DENIED');
      const state=validateState(input);
      const result=await this.db.atomic(state.id,current=>{if(current)throw failure('Dit toernooi bestaat al.','ALREADY_EXISTS');return {state};});
      this.changed(state.id);return result;
    }
    async import(input) {
      const state=validateState(input);state.id='import-'+id();state.name=state.name+' · import';state.published=false;state.updatedAt=now();
      return this.create(state);
    }
    async subscribe(tid,callback) {
      if(!this.listeners.has(tid))this.listeners.set(tid,new Set());this.listeners.get(tid).add(callback);callback(await this.get(tid));
      return ()=>{const list=this.listeners.get(tid);if(list)list.delete(callback);};
    }
    async setRole({role,tableId,tournamentId}) {
      if(!['admin','table','viewer'].includes(role))throw failure('Ongeldige rol.');
      this.role=role;this.tableId=tableId==null?null:String(tableId);this.tournamentId=tournamentId || null;
      if(role==='table') {
        if(!tableId || !tournamentId)throw failure('Kies eerst een tafel en toernooi.');
        await this.db.atomic(tournamentId,(s,meta)=>{
          if(!s || !s.tables.some(t=>String(t.id)===this.tableId))throw failure('Tafel niet gevonden.');
          const key='session:'+tournamentId+':'+this.tableId,old=meta.get(key) || {};
          this.session={tournamentId,tableId:this.tableId,uid:this.uid,epoch:(old.epoch || 0)+1,claimedAt:now(),revoked:false};
          const moved=[...meta].filter(([k,v])=>k.startsWith('session:')&&k!==key&&v.uid===this.uid&&!v.revoked).map(([k,v])=>[k,{...v,revoked:true,epoch:(v.epoch||0)+1}]);
          return {meta:[...moved,[key,this.session]],value:true};
        });
      } else this.session=null;
      return {role:this.role,tableId:this.tableId,tournamentId:this.tournamentId};
    }
    checkActor(state,meta) {
      if(this.role==='viewer')throw failure('Kijken is alleen-lezen.','PERMISSION_DENIED');
      if(this.role==='table') {
        const s=this.session,active=meta.get('session:'+state.id+':'+this.tableId);
        if(!s || s.tournamentId!==state.id || !active || active.uid!==s.uid || active.epoch!==s.epoch || active.revoked)throw failure('Deze tafel is overgenomen. Koppel dit apparaat opnieuw.','SESSION_REVOKED');
        const table=state.tables.find(t=>String(t.id)===this.tableId);
        if(!table || table.mode!=='tablet' || table.released || !table.enabled)throw failure('Deze tafel wordt centraal bijgehouden of is vrijgegeven.','TABLE_CENTRAL');
      }
      return {role:this.role,tableId:this.tableId,uid:this.uid,now:now()};
    }
    async dispatch(tid,input) {
      const action=normalizedAction(input);
      const result=await this.db.atomic(tid,(state,meta)=>{
        if(!state)throw failure('Toernooi niet gevonden.','NOT_FOUND');
        const actor=this.checkActor(state,meta);return {state:Engine.dispatch(state,action,actor)};
      });
      this.changed(tid);return result;
    }
    async publish(tid,published) {
      if(this.role!=='admin')throw failure('Alleen beheer kan publiceren.','PERMISSION_DENIED');
      const state=await this.db.atomic(tid,s=>{if(!s)throw failure('Toernooi niet gevonden.');return {state:{...s,published:published===true,updatedAt:now(),revision:s.revision+1}};});this.changed(tid);return state;
    }
    async issuePairing(tid,tableId) {
      if(this.role!=='admin')throw failure('Alleen beheer kan een tafel koppelen.','PERMISSION_DENIED');
      tableId=String(tableId);const token=secureToken(),expiresAt=Date.now()+900000;
      await this.db.atomic(tid,(state,meta)=>{
        if(!state || !state.tables.some(t=>String(t.id)===tableId && t.enabled && !t.released))throw failure('Tafel is niet beschikbaar.');
        const sk='session:'+tid+':'+tableId,old=meta.get(sk) || {},generation=(old.pairingGeneration || 0)+1;
        return {meta:[[sk,{...old,pairingGeneration:generation}],['pairing:'+token,{tournamentId:tid,tableId,expiresAt,generation,used:false}]],value:true};
      });return {token,expiresAt};
    }
    async claimPairing(token) {
      const pairMeta=await this.db.get('meta','pairing:'+token);
      if(!pairMeta)throw failure('Koppelcode niet gevonden. Deze lokale test werkt alleen in dezelfde browser.','PAIRING_NOT_FOUND');
      const pair=pairMeta.value;
      const result=await this.db.atomic(pair.tournamentId,(state,meta)=>{
        const p=meta.get('pairing:'+token),sk='session:'+pair.tournamentId+':'+pair.tableId,old=meta.get(sk) || {};
        if(!p || p.used || p.expiresAt<Date.now() || old.pairingGeneration!==p.generation)throw failure('Koppelcode is verlopen of al gebruikt.','PAIRING_EXPIRED');
        const table=state.tables.find(t=>String(t.id)===p.tableId);
        if(!table || table.mode!=='tablet' || table.released || !table.enabled)throw failure('Tafel is niet beschikbaar voor tabletinvoer.','TABLE_CENTRAL');
        const session={...old,tournamentId:p.tournamentId,tableId:p.tableId,uid:this.uid,epoch:(old.epoch || 0)+1,claimedAt:now(),revoked:false};
        const moved=[...meta].filter(([k,v])=>k.startsWith('session:')&&k!==sk&&v.uid===this.uid&&!v.revoked).map(([k,v])=>[k,{...v,revoked:true,epoch:(v.epoch||0)+1}]);
        return {meta:[...moved,[sk,session],['pairing:'+token,{...p,used:true}]],value:session};
      });
      this.session=result;this.role='table';this.tableId=result.tableId;this.tournamentId=result.tournamentId;return {tournamentId:result.tournamentId,tableId:result.tableId};
    }
    async revokeTable(tid,tableId) {
      if(this.role!=='admin')throw failure('Alleen beheer kan een koppeling intrekken.','PERMISSION_DENIED');
      await this.db.atomic(tid,(state,meta)=>{const key='session:'+tid+':'+tableId,old=meta.get(key)||{};return {meta:[[key,{...old,revoked:true,epoch:(old.epoch||0)+1,pairingGeneration:(old.pairingGeneration||0)+1}]],value:true};});return {ok:true};
    }
    async getPairingStatus(tid) {
      if(this.role!=='admin')throw failure('Alleen beheer kan koppelingen bekijken.','PERMISSION_DENIED');
      const state=await this.get(tid),meta=await this.db.all('meta');
      return meta.filter(x=>x.key.startsWith('session:'+tid+':')).map(x=>{const s=x.value,table=state.tables.find(t=>String(t.id)===s.tableId);return {tableId:s.tableId,active:!!s.uid && !s.revoked,epoch:s.epoch || 0,claimedAt:s.claimedAt || null,mode:table?table.mode:null};});
    }
    async getBinding(){return this.session?{role:'table',tableId:this.tableId,tournamentId:this.tournamentId}:null;}
    currentUser(){return {uid:this.uid,local:true,role:this.role};}
    async login(){return this.currentUser();}async logout(){this.role='viewer';this.session=null;this.tableId=null;}
    async getPending(){return [];}async reconcile(tid){return this.get(tid);}async discardPending(tid){return this.get(tid);}
    close(){this.closed=true;shared.listeners.delete(this.receive);this.listeners.clear();if(this.channel)this.channel.close();this.db.close();}
  }

  const isConnectionError = e => /unavailable|deadline-exceeded|network-request-failed|networkerror|failed to fetch/i.test(String(e && (e.code || e.message)));
  class CloudStore {
    constructor(options,persistence,modules,app,auth,db,functions) {
      this.kind='cloud';this.role='viewer';this.tableId=null;this.tournamentId=null;this.binding=null;this.options=options;this.local=persistence;
      this.M=modules;this.app=app;this.auth=auth;this.db=db;this.functions=functions;this.onStatus=options.onStatus || (()=>{});this.listeners=new Map();this.unsubs=new Set();this.cache=new Map();this.pending=new Map();this.conflicts=new Map();this.running=new Map();this.closed=false;this.networkOnline=root.navigator?root.navigator.onLine!==false:true;this.serverConfirmed=false;
      this.onOnline=()=>{this.networkOnline=true;this.status();};this.onOffline=()=>{this.networkOnline=false;this.serverConfirmed=false;this.status();};
      if(root.addEventListener){root.addEventListener('online',this.onOnline);root.addEventListener('offline',this.onOffline);}
    }
    async initialize() {
      await this.auth.authStateReady();
      if(this.auth.currentUser)try{await this.refreshIdentity();}catch(e){
        if(!isConnectionError(e))throw e;
        const previous=await this.local.get('meta','identity:'+this.app.options.projectId+':'+this.auth.currentUser.uid);
        // A cached admin identity only enables local pending work. The server
        // authorizes every command again during explicit reconciliation.
        if(previous && previous.value.role==='admin'){this.role='admin';this.binding=previous.value;}
        this.status(e.message);
      }
      this.status();return this;
    }
    status(error) {
      let n=0;for(const q of this.pending.values())n+=q.length;
      const conflict=[...this.conflicts.values()].find(Boolean);
      const label=conflict?'Conflict: controleer lokale invoer':n?n+' lokale wijziging'+(n===1?'':'en')+' · nog niet online bevestigd':!this.networkOnline?'Verbinding verbroken · laatste opgeslagen stand':this.serverConfirmed?'Online bevestigd':'Verbinden met Firebase';
      this.onStatus({online:this.networkOnline && this.serverConfirmed,pending:n,error:error || (conflict&&conflict.message) || null,label,conflict:!!conflict,persistent:this.local.persistent});
    }
    cacheKey(tid){return 'cloud:'+this.app.options.projectId+':'+(this.auth.currentUser?this.auth.currentUser.uid:'public')+':'+tid;}
    async loadCache(tid){
      if(this.cache.has(tid))return;
      const item=await this.local.get('meta',this.cacheKey(tid));
      if(item){
        this.cache.set(tid,item.value);this.pending.set(tid,item.value.pending || []);
        const conflict=(item.value.pending || []).find(x=>x.status==='conflict');
        if(conflict)this.conflicts.set(tid,{message:conflict.error || 'Controleer de lokale wijziging.',actionId:conflict.action.id});
      }else this.pending.set(tid,[]);
    }
    async saveCache(tid){const c=this.cache.get(tid);if(c)await this.local.putMeta(this.cacheKey(tid),{...c,pending:this.pending.get(tid)||[]});}
    async rawCall(name,data){
      try{const r=await this.M.fn.httpsCallable(this.functions,name,{timeout:15000})(data);this.networkOnline=true;this.serverConfirmed=true;return r.data;}
      catch(e){if(isConnectionError(e)){this.serverConfirmed=false;this.networkOnline=false;}this.status(e.message);throw e;}
    }
    async refreshIdentity(){
      if(!this.auth.currentUser){this.role='viewer';this.binding=null;return;}
      const who=await this.rawCall('vcWhoAmI',{});this.role=who.role;this.tableId=who.tableId || null;this.tournamentId=who.tournamentId || null;this.binding=who;
      await this.local.putMeta('identity:'+this.app.options.projectId+':'+this.auth.currentUser.uid,who);this.status();
    }
    currentUser(){const u=this.auth.currentUser;return u?{uid:u.uid,email:u.email,anonymous:u.isAnonymous,role:this.role}:null;}
    async login(email,password){await this.M.au.signInWithEmailAndPassword(this.auth,email,password);await this.refreshIdentity();if(this.role!=='admin')throw failure('Dit account heeft nog geen beheerrechten in admins/{uid}.','PERMISSION_DENIED');return this.currentUser();}
    async logout(){await this.M.au.signOut(this.auth);this.role='viewer';this.binding=null;this.tableId=null;this.tournamentId=null;this.cache.clear();this.pending.clear();this.status();}
    async getBinding(){if(this.auth.currentUser)await this.refreshIdentity();return this.binding;}
    async setRole(){throw failure('Online bepaalt de server je rol. Meld je aan of koppel de tafel via de QR-code.','PERMISSION_DENIED');}
    async list(){
      const F=this.M.fs,base=F.collection(this.db,'vcTournaments');
      const q=this.role==='admin'?base:F.query(base,F.where('published','==',true));
      const snap=await F.getDocs(q);return snap.docs.map(d=>brief(d.data())).sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
    }
    async receiveServer(tid,state,confirmed){
      await this.loadCache(tid);const old=this.cache.get(tid)||{},queue=this.pending.get(tid)||[];
      // Never replace an unresolved offline draft with a server snapshot silently.
      this.cache.set(tid,{server:copy(state),local:queue.length?old.local:copy(state),pending:queue});
      if(confirmed){this.serverConfirmed=true;this.networkOnline=true;}
      await this.saveCache(tid);this.notify(tid);this.status();
    }
    notify(tid){const c=this.cache.get(tid),s=c && ((this.pending.get(tid)||[]).length?c.local:c.server);for(const cb of this.listeners.get(tid)||[])cb(copy(s));}
    async get(tid){
      await this.loadCache(tid);
      try {const snap=await this.M.fs.getDocFromServer(this.M.fs.doc(this.db,'vcTournaments',tid));if(!snap.exists())return null;await this.receiveServer(tid,snap.data(),true);}
      catch(e){const c=this.cache.get(tid);if(!c || !isConnectionError(e))throw e;this.serverConfirmed=false;this.status();}
      const c=this.cache.get(tid);return copy(c && ((this.pending.get(tid)||[]).length?c.local:c.server));
    }
    async getServerState(tid){
      await this.loadCache(tid);
      const snap=await this.M.fs.getDocFromServer(this.M.fs.doc(this.db,'vcTournaments',tid));
      if(!snap.exists())return null;
      await this.receiveServer(tid,snap.data(),true);return copy(snap.data());
    }
    async subscribe(tid,callback){
      await this.loadCache(tid);if(!this.listeners.has(tid))this.listeners.set(tid,new Set());this.listeners.get(tid).add(callback);
      if(this.cache.has(tid))this.notify(tid);
      const stop=this.M.fs.onSnapshot(this.M.fs.doc(this.db,'vcTournaments',tid),{includeMetadataChanges:true},snap=>{
        if(snap.exists())this.receiveServer(tid,snap.data(),!snap.metadata.fromCache && !snap.metadata.hasPendingWrites).catch(e=>this.status(e.message));
        else if(!snap.metadata.fromCache)callback(null);
      },e=>{this.serverConfirmed=false;this.status(e.message);});
      this.unsubs.add(stop);return ()=>{stop();this.unsubs.delete(stop);const s=this.listeners.get(tid);if(s)s.delete(callback);};
    }
    async create(input){if(this.role!=='admin')throw failure('Meld je aan als wedstrijdleiding.','PERMISSION_DENIED');const state=validateState(input),result=await this.rawCall('vcCreate',{state});await this.receiveServer(result.id,result,true);return result;}
    async import(input){const s=validateState(input);s.id='import-'+id();s.name=s.name+' · import';s.updatedAt=now();s.published=false;return this.create(s);}
    async queueOffline(tid,action){
      if(this.role!=='admin')throw failure('Geen verbinding: geef de uitslag door aan de wedstrijdtafel. Een tablet bewaart geen onbevestigde uitslag.','OFFLINE_TABLE');
      if(!this.local.persistent)throw failure('Deze browser kan noodinvoer niet blijvend opslaan. Maak een back-up en noteer uitslagen op papier.','NO_DURABLE_STORAGE');
      const cache=this.cache.get(tid);if(!cache || !cache.server)throw failure('Toernooi is nog niet lokaal geladen.','OFFLINE_NO_CACHE');
      if(this.conflicts.get(tid))throw failure('Los eerst het conflict met lokale invoer op.','OFFLINE_CONFLICT');
      const queue=this.pending.get(tid)||[],base=queue.length?cache.local:cache.server;
      const next=Engine.dispatch(base,action,{role:'admin',uid:this.auth.currentUser && this.auth.currentUser.uid,now:now()});
      const entry={action,baseRevision:base.revision,at:now(),status:'pending'};queue.push(entry);this.pending.set(tid,queue);this.cache.set(tid,{server:cache.server,local:next,pending:queue});
      await this.saveCache(tid);this.notify(tid);this.status();return copy(next);
    }
    async dispatch(tid,input){
      const action=normalizedAction(input);await this.loadCache(tid);
      if(this.role==='viewer')throw failure('Kijken is alleen-lezen.','PERMISSION_DENIED');
      if((this.pending.get(tid)||[]).length || !this.networkOnline)return this.queueOffline(tid,action);
      try{const r=await this.rawCall('vcCommand',{tournamentId:tid,action});await this.receiveServer(tid,r.state,true);return r.state;}
      catch(e){if(isConnectionError(e))return this.queueOffline(tid,action);throw e;}
    }
    async getPending(tid){await this.loadCache(tid);return copy(this.pending.get(tid)||[]);}
    async reconcile(tid){
      if(this.role!=='admin')throw failure('Alleen beheer kan noodinvoer synchroniseren.','PERMISSION_DENIED');
      if(this.running.has(tid))return this.running.get(tid);
      const run=(async()=>{
        await this.loadCache(tid);let queue=this.pending.get(tid)||[];this.conflicts.delete(tid);
        while(queue.length){
          const entry=queue[0],matchAction=['MATCH_RESULT','MATCH_BANK','CLEAR_RESULT'].includes(entry.action.type);
          try{
            const r=await this.rawCall('vcCommand',{tournamentId:tid,action:entry.action,...(!matchAction?{expectedRevision:entry.baseRevision}:{})});
            queue=queue.slice(1);this.pending.set(tid,queue);const old=this.cache.get(tid);this.cache.set(tid,{server:r.state,local:queue.length?old.local:r.state,pending:queue});await this.saveCache(tid);
          }catch(e){entry.status='conflict';entry.error=e.message;this.conflicts.set(tid,{message:e.message,actionId:entry.action.id});await this.saveCache(tid);this.notify(tid);this.status();throw e;}
        }
        this.conflicts.delete(tid);this.notify(tid);this.status();return copy(this.cache.get(tid).server);
      })();this.running.set(tid,run);try{return await run;}finally{this.running.delete(tid);}
    }
    async discardPending(tid,actionId){
      if(this.role!=='admin')throw failure('Alleen beheer kan noodinvoer aanpassen.','PERMISSION_DENIED');
      await this.loadCache(tid);const queue=(this.pending.get(tid)||[]).filter(x=>actionId && x.action.id!==actionId);this.pending.set(tid,queue);this.conflicts.delete(tid);
      const cache=this.cache.get(tid);let local=copy(cache.server);
      for(const entry of queue)try{local=Engine.dispatch(local,entry.action,{role:'admin',uid:this.auth.currentUser.uid,now:entry.at});}catch(e){entry.status='conflict';entry.error=e.message;this.conflicts.set(tid,{message:e.message,actionId:entry.action.id});break;}
      this.cache.set(tid,{server:cache.server,local,pending:queue});await this.saveCache(tid);this.notify(tid);this.status();return local;
    }
    async publish(tid,published){if((await this.getPending(tid)).length)throw failure('Synchroniseer eerst lokale wijzigingen.');const s=await this.rawCall('vcPublish',{tournamentId:tid,published:!!published});await this.receiveServer(tid,s,true);return s;}
    async issuePairing(tournamentId,tableId){return this.rawCall('vcIssuePairing',{tournamentId,tableId:String(tableId)});}
    async claimPairing(token){
      if(this.auth.currentUser && !this.auth.currentUser.isAnonymous)await this.M.au.signOut(this.auth);
      if(!this.auth.currentUser)await this.M.au.signInAnonymously(this.auth);
      const result=await this.rawCall('vcClaimPairing',{token});await this.refreshIdentity();return result;
    }
    async ensureTableUser(){if(this.auth.currentUser&&!this.auth.currentUser.isAnonymous)await this.M.au.signOut(this.auth);if(!this.auth.currentUser)await this.M.au.signInAnonymously(this.auth);}
    async getTableOptions(tournamentId){await this.ensureTableUser();return this.rawCall('vcTableOptions',{tournamentId});}
    async claimTablePin(tournamentId,tableId,pin){await this.ensureTableUser();const b=await this.rawCall('vcClaimTablePin',{tournamentId,tableId,pin});await this.refreshIdentity();return b;}
    async setPairingPin(tournamentId,pin){return this.rawCall('vcSetPairingPin',{tournamentId,pin});}
    async heartbeat(){const r=await this.rawCall('vcHeartbeat',{});this.status();return r;}
    watchBinding(callback){const user=this.auth.currentUser;if(!user)return ()=>{};const stop=this.M.fs.onSnapshot(this.M.fs.doc(this.db,'vcBindings',user.uid),{includeMetadataChanges:true},snap=>{if(!snap.metadata.fromCache)callback(snap.exists()?snap.data():null);},e=>this.status(e.message));this.unsubs.add(stop);return ()=>{stop();this.unsubs.delete(stop);};}
    async getPairingStatus(tournamentId){return this.rawCall('vcPairingStatus',{tournamentId});}
    async revokeTable(tournamentId,tableId){return this.rawCall('vcRevokeTable',{tournamentId,tableId:String(tableId)});}
    close(){this.closed=true;for(const off of this.unsubs)off();this.unsubs.clear();if(root.removeEventListener){root.removeEventListener('online',this.onOnline);root.removeEventListener('offline',this.onOffline);}this.local.close();}
  }

  async function open(options) {
    options=options || {};if(!Engine)throw failure('De toernooimodule ontbreekt.');
    const persistence=await Persistence.open();
    if(options.mode!=='cloud')return new LocalStore(persistence,options);
    const cfg=options.config || {},firebase=cfg.firebase || cfg;
    if(!firebase.projectId || !firebase.apiKey || !firebase.appId || /VUL_|JOUW_|voorbeeld|example/i.test(firebase.projectId))throw failure('Vul eerst de configuratie van het aparte Vedettencup Firebase-project in.','CONFIG_MISSING');
    if(root.location && root.location.protocol==='file:')throw failure('Open de online versie via https of localhost. Een bestand op de telefoon kan geen gedeelde tabletomgeving zijn.','HOSTING_REQUIRED');
    const version=cfg.sdkVersion || '13.4.0';if(!/^\d+\.\d+\.\d+$/.test(version))throw failure('Ongeldige Firebase SDK-versie.');
    const base='https://www.gstatic.com/firebasejs/'+version+'/';
    const [ap,au,fs,fn]=await Promise.all(['app','auth','firestore','functions'].map(n=>import(base+'firebase-'+n+'.js')));
    const scope=options.role==='table'?'table':options.role==='viewer'?'viewer':'admin',appName='vedetten-'+firebase.projectId+'-'+scope;
    const app=ap.getApps().find(a=>a.name===appName) || ap.initializeApp(firebase,appName);
    // Table devices retain their anonymous pairing identity across a browser
    // restart. Admin authentication is isolated in a separate Firebase app.
    const auth=au.getAuth(app);await au.setPersistence(auth,scope==='table'?au.browserLocalPersistence:au.browserSessionPersistence);
    const db=fs.getFirestore(app),functions=fn.getFunctions(app,cfg.region || 'europe-west1');
    if(cfg.emulators && !app.__vcEmulatorConnected){const e=cfg.emulators,host=e.host||'127.0.0.1';au.connectAuthEmulator(auth,'http://'+host+':'+(e.authPort||9099),{disableWarnings:true});fs.connectFirestoreEmulator(db,host,e.firestorePort||8080);fn.connectFunctionsEmulator(functions,host,e.functionsPort||5001);app.__vcEmulatorConnected=true;}
    return new CloudStore(options,persistence,{ap,au,fs,fn},app,auth,db,functions).initialize();
  }
  return {open,validateState,VERSION:'2026.12.13-vedetten.2'};
});
