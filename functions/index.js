'use strict';

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { randomBytes, createHash, scryptSync, timingSafeEqual } = require('node:crypto');
const Engine = require('./engine.cjs');
const V = require('./validation.cjs');

initializeApp();
const db = getFirestore();
const REGION = process.env.VEDETTEN_REGION || 'europe-west1';
const options = { region:REGION, memory:'256MiB', timeoutSeconds:30, maxInstances:10, cors:true };
const uid = req => { if (!req.auth) throw new HttpsError('unauthenticated','Meld je eerst aan.'); return req.auth.uid; };
const refT = id => db.collection('vcTournaments').doc(V.identifier(id,'Toernooi-ID'));
const refS = (id, table) => db.collection('vcTableSessions').doc(V.identifier(id) + '_' + V.identifier(String(table)));
const hash = token => createHash('sha256').update(token).digest('hex');
const now = () => new Date().toISOString();
function wrap(fn) { return onCall(options, async req => { try { return await fn(req); } catch (e) {
  if (e instanceof HttpsError) throw e;
  const detail = { code:e.code || 'FAILED', details:e.details || null };
  throw new HttpsError(e.code && /INVALID/.test(e.code) ? 'invalid-argument' : 'failed-precondition', e.message || 'Opdracht kon niet worden verwerkt.', detail);
} }); }
async function admin(user, tx) {
  const ref = db.collection('admins').doc(user), snap = tx ? await tx.get(ref) : await ref.get();
  return snap.exists && snap.get('enabled') === true;
}
async function needAdmin(req) { const user = uid(req); if (!await admin(user)) throw new HttpsError('permission-denied','Alleen wedstrijdleiding kan dit doen.'); return user; }
async function actorInTransaction(tx, req, state) {
  const user = uid(req);
  if (await admin(user,tx)) return {role:'admin',uid:user,now:now()};
  const binding = await tx.get(db.collection('vcBindings').doc(user));
  if (!binding.exists || binding.get('revoked') || binding.get('tournamentId') !== state.id) throw new HttpsError('permission-denied','Deze tablet is niet gekoppeld aan dit toernooi.');
  const b = binding.data(), session = await tx.get(refS(state.id,b.tableId));
  if (!session.exists || session.get('uid') !== user || session.get('epoch') !== b.epoch || session.get('revoked')) throw new HttpsError('permission-denied','Deze tafel is overgenomen. Koppel dit apparaat opnieuw via beheer.');
  const table = state.tables.find(t => String(t.id) === String(b.tableId));
  if (!table || table.mode !== 'tablet' || table.released || !table.enabled) throw new HttpsError('permission-denied','Deze tafel wordt centraal bijgehouden of is vrijgegeven.');
  return {role:'table',tableId:String(b.tableId),uid:user,now:now()};
}

exports.vcWhoAmI = wrap(async req => {
  const user = uid(req);
  if (await admin(user)) return {role:'admin',uid:user};
  const binding = await db.collection('vcBindings').doc(user).get();
  if (!binding.exists || binding.get('revoked')) return {role:'viewer',uid:user};
  const b = binding.data(), s = await refS(b.tournamentId,b.tableId).get();
  if (!s.exists || s.get('uid') !== user || s.get('epoch') !== b.epoch || s.get('revoked')) return {role:'viewer',uid:user,revoked:true};
  return {role:'table',uid:user,tableId:b.tableId,tournamentId:b.tournamentId,epoch:b.epoch};
});

exports.vcCreate = wrap(async req => {
  const user = await needAdmin(req), incoming = V.validateState(req.data.state);
  const validity = Engine.validateState(incoming);
  if (!validity.ok) throw new HttpsError('invalid-argument',validity.errors.join(' '));
  incoming.published = false;
  const doc = refT(incoming.id);
  await db.runTransaction(async tx => {
    if (!await admin(user,tx)) throw new HttpsError('permission-denied','Beheerrechten zijn ingetrokken.');
    if ((await tx.get(doc)).exists) throw new HttpsError('already-exists','Dit toernooi bestaat al. Importeer als een nieuwe kopie.');
    tx.create(doc,V.clampState(incoming));
  });
  return incoming;
});

exports.vcCommand = wrap(async req => {
  const action = V.validateAction(req.data.action), doc = refT(req.data.tournamentId);
  const receipt = doc.collection('receipts').doc(action.id);
  return db.runTransaction(async tx => {
    const snapshot = await tx.get(doc);
    if (!snapshot.exists) throw new HttpsError('not-found','Toernooi niet gevonden.');
    const state = snapshot.data(), actor = await actorInTransaction(tx,req,state);
    const previous = await tx.get(receipt);
    if (previous.exists) return {state,duplicate:true};
    if (req.data.expectedRevision !== undefined && req.data.expectedRevision !== state.revision) throw new HttpsError('aborted','Het online toernooi is intussen gewijzigd. Beoordeel deze noodinvoer opnieuw.',{code:'REVISION_CONFLICT',expected:req.data.expectedRevision,actual:state.revision});
    // Apply this command to the freshest committed state, never to a client snapshot.
    const next = V.clampState(Engine.dispatch(state,action,actor));
    tx.set(doc,next);
    tx.create(receipt,{at:now(),type:action.type,actor:actor.role,tableId:actor.tableId || null,revision:next.revision});
    return {state:next,duplicate:false};
  });
});

exports.vcPublish = wrap(async req => {
  const user = await needAdmin(req), doc = refT(req.data.tournamentId), published = req.data.published === true;
  return db.runTransaction(async tx => {
    if (!await admin(user,tx)) throw new HttpsError('permission-denied','Beheerrechten zijn ingetrokken.');
    const snapshot = await tx.get(doc);
    if (!snapshot.exists) throw new HttpsError('not-found','Toernooi niet gevonden.');
    const s = snapshot.data();
    const next = V.clampState({...s,published,revision:s.revision+1,updatedAt:now(),log:[...(s.log || []),{at:now(),type:'PUBLISH',published,actor:'admin'}]});
    tx.set(doc,next); return next;
  });
});

exports.vcIssuePairing = wrap(async req => {
  const user = await needAdmin(req), tournamentId = V.identifier(req.data.tournamentId), tableId = V.identifier(String(req.data.tableId));
  const token = randomBytes(32).toString('base64url'), tokenHash = hash(token), expiresAt = Date.now()+15*60*1000;
  await db.runTransaction(async tx => {
    if (!await admin(user,tx)) throw new HttpsError('permission-denied','Beheerrechten zijn ingetrokken.');
    const t = await tx.get(refT(tournamentId)), s = await tx.get(refS(tournamentId,tableId));
    if (!t.exists || !t.get('tables').some(x => String(x.id) === tableId && x.enabled && !x.released)) throw new HttpsError('failed-precondition','Tafel is niet beschikbaar.');
    const generation = (s.exists ? s.get('pairingGeneration') || 0 : 0)+1;
    tx.set(refS(tournamentId,tableId),{tournamentId,tableId,pairingGeneration:generation},{merge:true});
    tx.create(db.collection('vcPairings').doc(tokenHash),{tournamentId,tableId,generation,expiresAt,used:false,issuedBy:user});
  });
  return {token,expiresAt};
});

exports.vcClaimPairing = wrap(async req => {
  const user = uid(req), token = req.data.token;
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new HttpsError('invalid-argument','Koppelcode is ongeldig.');
  return db.runTransaction(async tx => {
    const pairRef = db.collection('vcPairings').doc(hash(token)), pair = await tx.get(pairRef);
    if (!pair.exists || pair.get('used') || pair.get('expiresAt') < Date.now()) throw new HttpsError('failed-precondition','Koppelcode is verlopen of al gebruikt. Vraag beheer om een nieuwe QR-code.');
    const p = pair.data(), t = await tx.get(refT(p.tournamentId)), sessionRef = refS(p.tournamentId,p.tableId), old = await tx.get(sessionRef);
    if (!old.exists || old.get('pairingGeneration') !== p.generation) throw new HttpsError('failed-precondition','Er is een nieuwere koppelcode aangemaakt.');
    const table = t.exists && t.get('tables').find(x => String(x.id) === p.tableId);
    if (!table || !table.enabled || table.released || table.mode !== 'tablet') throw new HttpsError('failed-precondition','Deze tafel is niet beschikbaar voor tabletinvoer.');
    const epoch = (old.get('epoch') || 0)+1, claimedAt = now();
    // Read before all writes: safe with Firestore retry semantics.
    const previousUid = old.get('uid'), oldBinding = previousUid && previousUid !== user ? await tx.get(db.collection('vcBindings').doc(previousUid)) : null;
    const ownBinding = await tx.get(db.collection('vcBindings').doc(user));
    const moved = ownBinding.exists && !ownBinding.get('revoked') && (ownBinding.get('tournamentId') !== p.tournamentId || ownBinding.get('tableId') !== p.tableId);
    if (moved) throw new HttpsError('failed-precondition','Dit apparaat is vergrendeld. Laat de wedstrijdleiding eerst de oude tafel ontgrendelen.');
    tx.set(sessionRef,{tournamentId:p.tournamentId,tableId:p.tableId,uid:user,epoch,claimedAt,lastSeenAt:claimedAt,revoked:false},{merge:true});
    tx.set(db.collection('vcBindings').doc(user),{tournamentId:p.tournamentId,tableId:p.tableId,epoch,claimedAt,revoked:false});
    if (oldBinding && oldBinding.exists && oldBinding.get('tournamentId') === p.tournamentId && oldBinding.get('tableId') === p.tableId) tx.update(oldBinding.ref,{revoked:true});
    tx.update(pairRef,{used:true,claimedAt,claimedBy:user});
    return {tournamentId:p.tournamentId,tableId:p.tableId,epoch};
  });
});

exports.vcRevokeTable = wrap(async req => {
  const user = await needAdmin(req), tournamentId = V.identifier(req.data.tournamentId), tableId = V.identifier(String(req.data.tableId));
  return db.runTransaction(async tx => {
    if (!await admin(user,tx)) throw new HttpsError('permission-denied','Beheerrechten zijn ingetrokken.');
    const ref = refS(tournamentId,tableId), s = await tx.get(ref);
    const previous = s.exists && s.get('uid') ? await tx.get(db.collection('vcBindings').doc(s.get('uid'))) : null;
    tx.set(ref,{tournamentId,tableId,revoked:true,epoch:(s.exists ? s.get('epoch') || 0 : 0)+1,pairingGeneration:(s.exists ? s.get('pairingGeneration') || 0 : 0)+1},{merge:true});
    if (previous && previous.exists && previous.get('tournamentId') === tournamentId && previous.get('tableId') === tableId) tx.update(previous.ref,{revoked:true});
    return {ok:true};
  });
});

exports.vcPairingStatus = wrap(async req => {
  await needAdmin(req);
  const tournamentId = V.identifier(req.data.tournamentId), [s,t] = await Promise.all([db.collection('vcTableSessions').where('tournamentId','==',tournamentId).get(),refT(tournamentId).get()]);
  return s.docs.map(d => { const x=d.data(); const table=t.exists && t.get('tables').find(t=>String(t.id)===x.tableId); return {tableId:x.tableId,active:!!x.uid && !x.revoked,epoch:x.epoch || 0,claimedAt:x.claimedAt || null,mode:table ? table.mode : null,lastSeenAt:x.lastSeenAt || null,online:!!x.uid && !x.revoked && !!x.lastSeenAt && Date.now()-Date.parse(x.lastSeenAt)<150000}; });
});

// PIN is a pairing credential, not an admin password or an unlock credential.
// This private collection is denied by the existing catch-all Firestore rules.
const refPin = id => db.collection('vcPairingPins').doc(V.identifier(id));
const pinHash = (pin,salt) => scryptSync(pin,salt,32).toString('hex');
const pinValid = pin => typeof pin==='string' && /^\d{4}$/.test(pin);
const pinMatches = (pin,stored) => pinValid(pin) && timingSafeEqual(Buffer.from(pinHash(pin,stored.salt),'hex'),Buffer.from(stored.hash,'hex'));
exports.vcSetPairingPin = wrap(async req => {
  const user=await needAdmin(req), id=V.identifier(req.data.tournamentId), pin=req.data.pin;
  if (pin!==null && !pinValid(pin)) throw new HttpsError('invalid-argument','Kies exact vier cijfers.');
  const salt=randomBytes(16).toString('hex');
  const value=pin===null?{enabled:false}:{enabled:true,salt,hash:pinHash(pin,salt),failures:0,windowStart:0};
  return db.runTransaction(async tx=>{
    if(!await admin(user,tx))throw new HttpsError('permission-denied','Beheerrechten zijn ingetrokken.');
    const t=await tx.get(refT(id));if(!t.exists)throw new HttpsError('not-found','Toernooi niet gevonden.');
    tx.set(refPin(id),value);return {enabled:pin!==null};
  });
});
exports.vcTableOptions = wrap(async req=>{
  const user=uid(req),id=V.identifier(req.data.tournamentId);
  const [t,p,b,s]=await Promise.all([refT(id).get(),refPin(id).get(),db.collection('vcBindings').doc(user).get(),db.collection('vcTableSessions').where('tournamentId','==',id).get()]);
  if(!t.exists)throw new HttpsError('not-found','Toernooi niet gevonden.');
  const occupied=new Set(s.docs.filter(d=>d.get('uid')&&!d.get('revoked')).map(d=>d.get('tableId')));
  return {pinEnabled:p.exists&&p.get('enabled')===true,locked:b.exists&&!b.get('revoked'),tables:t.get('tables').filter(x=>x.enabled&&!x.released&&x.mode==='tablet').map(x=>({id:String(x.id),available:!occupied.has(String(x.id))}))};
});
exports.vcClaimTablePin = wrap(async req=>{
  const user=uid(req),id=V.identifier(req.data.tournamentId),tableId=V.identifier(String(req.data.tableId)),pin=req.data.pin;
  if(!pinValid(pin))throw new HttpsError('invalid-argument','Voer vier cijfers in.');
  const outcome=await db.runTransaction(async tx=>{
    const p=await tx.get(refPin(id)),t=await tx.get(refT(id)),bRef=db.collection('vcBindings').doc(user),b=await tx.get(bRef),sRef=refS(id,tableId),s=await tx.get(sRef);
    if(b.exists&&!b.get('revoked'))throw new HttpsError('failed-precondition','Dit apparaat is al vergrendeld. Alleen beheer kan ontgrendelen.');
    if(!p.exists||!p.get('enabled')||!t.exists)throw new HttpsError('failed-precondition','Vraag beheer om de koppel-PIN te activeren.');
    const n=Date.now(),stored=p.data(),windowStart=n-(stored.windowStart||0)<300000?stored.windowStart:n,failures=windowStart===stored.windowStart?(stored.failures||0):0;
    if(failures>=10)return {error:'Te veel onjuiste pogingen. Vraag beheer om de PIN opnieuw in te stellen of gebruik een QR-code.'};
    if(!pinMatches(pin,stored)){tx.update(p.ref,{failures:failures+1,windowStart});return {error:'Onjuiste pincode.'};}
    const table=t.get('tables').find(x=>String(x.id)===tableId);
    if(!table||!table.enabled||table.released||table.mode!=='tablet')throw new HttpsError('failed-precondition','Tafel niet beschikbaar.');
    if(s.exists&&s.get('uid')&&!s.get('revoked'))throw new HttpsError('failed-precondition','Tafel is al vergrendeld. Laat beheer eerst ontgrendelen.');
    const epoch=(s.exists?s.get('epoch')||0:0)+1,claimedAt=now(),pairingGeneration=(s.exists?s.get('pairingGeneration')||0:0)+1;
    tx.set(sRef,{tournamentId:id,tableId,uid:user,epoch,claimedAt,lastSeenAt:claimedAt,revoked:false,pairingGeneration},{merge:true});
    tx.set(bRef,{tournamentId:id,tableId,epoch,claimedAt,revoked:false});
    return {tournamentId:id,tableId,epoch};
  });
  if(outcome.error)throw new HttpsError('permission-denied',outcome.error);return outcome;
});
exports.vcHeartbeat = wrap(async req=>{
  const user=uid(req);
  return db.runTransaction(async tx=>{
    const b=await tx.get(db.collection('vcBindings').doc(user));
    if(!b.exists||b.get('revoked'))return {active:false};
    const s=await tx.get(refS(b.get('tournamentId'),b.get('tableId')));
    if(!s.exists||s.get('revoked')||s.get('uid')!==user||s.get('epoch')!==b.get('epoch'))return {active:false};
    if(!s.get('lastSeenAt')||Date.now()-Date.parse(s.get('lastSeenAt'))>=45000)tx.update(s.ref,{lastSeenAt:now()});
    return {active:true};
  });
});
