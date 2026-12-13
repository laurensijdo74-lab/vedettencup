> **Release 2026.12.13-vedetten.2:** zie `UPDATE_V2.md` in de hoofdmap voor actuele installatie, PIN, tabletvergrendeling, teststatus en wijzigingen. Onderstaande basisdocumentatie beschrijft ook de oorspronkelijke versie.

# Vedettencup implementation contract

Build: 2026.12.13-vedetten.1. Isolated functional build. Never point at the existing pooltoernooi production backend by default.

## Modules and ownership

- src/engine.js: engine agent. UMD: browser window.VCEngine, Node module.exports. No DOM, no I/O. Tests under tests/engine*.
- src/store.js and functions/*, firestore.rules, firebase.json, docs/ONLINE_SETUP.md: backend agent. Browser window.VCStore. Node callable backend imports a build-copied functions/engine.cjs.
- src/qrcode.js and tests/integration*, QA assets: verification agent. Do not edit engine or UI without coordinating.
- src/ui.js, src/style.css, src/template.html, build scripts and delivery: root.

## Engine public API (coordinate any change)

VCEngine.VERSION
VCEngine.defaultSettings() -> settings
VCEngine.createTournament(options) -> state. options: {id?,name?,isTest?,pairs?,persons?,settings?,tables?,now?}. No I/O. Default 8 tables. Do not invent real participants when pairs absent.
VCEngine.demoTournament() -> ready-to-start state with 32 fictional pairs, R1 proposal or active R1 (document which).
VCEngine.dispatch(state, action, actor) -> NEW state or throw Error with code + details. action:{id,type,payload}. actor:{role:'admin'|'table',tableId?,uid?,now?}. Enforce role/table/match-revision inside engine. Global revision increments on accepted action. Preserve action IDs for idempotent retry.
VCEngine.standings(state,stageId,poolId) -> rows [{pairId,played,won,lost,bank,points,rank,tied,unresolved?}]. Separate wins from points. Only completed regular pool matches affect regular standings; tiebreak matches point-free.
VCEngine.tableView(state,tableId) -> {stage,pool,active,queue,completed,standings,status}. Status waiting/playing/paused/finished/released. Never infer released from empty queue.
VCEngine.qualificationIssues(state,stageId?) -> [{code,message,poolId?,pairIds?}]. Boundary ties relevant only. No implicit alpha tie break for qualification.
VCEngine.validateProposal(state,proposal?) -> {ok,errors:[string]}.
VCEngine.nextStageId(state) -> 'R1'|'R2'|'QF'|'SF'|'F'|null.

## Canonical state

{schemaVersion:1,id,name,isTest,published:false,revision,createdAt,updatedAt,
 settings, persons:[], pairs:[{id,name,playerIds?:[],active:true,fixed?:false}],
 tables:[{id:'1',name:'Tafel 1',enabled:true,released:false,mode:'tablet'|'central'}],
 stages:[], activeStageId:null, proposal:null, planningIssues:[], log:[], appliedActionIds:[],
 presentation:{mode:'live'|'recap'|'awards',awardPlace:1}, paused:false}

Stage: {id:'R1'|'R2'|'QF'|'SF'|'F',name,status:'active'|'completed'|'draft',rules, pools:[],matches:[],resolutions:[],sourceFingerprint?,stale?}
Pool: {id,name,division:'all'|'upper'|'lower',pairIds:[id],tableId}
Match: {id,stageId,poolId:null|string,kind:'pool'|'ko'|'tiebreak',tableId,order,a:pairId,b:pairId,framesA:0,framesB:0,bankA:0,bankB:0,winner:null,status:'scheduled'|'completed'|'void',revision:0,completedAt:null}

Settings (engine may add explicit fields):
{secondRound:true,winPoints:2,bankPoints:1,bankMax:1,
 bankEnabled:{R1:true,R2:true,QF:false,SF:false,F:false},
 legs:{R1:1,R2:1},bestOf:{R1:1,R2:1,QF:1,SF:1,F:1},
 stageTables:{R1:['1'..'8'],R2:['1'..'8'],QF:['1'..'4'],SF:['1','2'],F:['1']},
 drawMethod:'random'|'ordered'|'manual',tableMethod:'ordered'|'random'|'manual',
 secondRoundMethod:'spread'|'random'|'manual',knockoutMethod:'random'|'seeded'|'manual',
 avoidRematches:true,extraPlaces:0,extraMethod:'points'|'random'|'manual',extraPairIds:[],
 tieBreakers:['playoff'],headToHead:'wins'|'points',withdrawal:'keep'|'void',
 autoPropose:true,arrivalTime:'12:00',startTime:'13:00',date:'2026-12-20'}

## Commands

- SET_SETTINGS {patch,scope:'future'|'current'}; current may recalc points only with downstream guards. Shape/frames changes must not invalidate existing played matches silently.
- SET_PARTICIPANTS {pairs,persons?}; allowed before play; validate pair IDs/names and membership, no hidden extra participants beyond configured active count.
- PROPOSE_STAGE {stageId?,seed?}; automatic next-stage proposal after sufficient results, still needs manager START_STAGE. Respect strong/other branches. Any unresolved relevant tie blocks final qualification.
- UPDATE_PROPOSAL {proposal}; validate exact participant set/divisions/table use. Draft edits persist; result corrections mark draft stale.
- START_STAGE {proposalId?,sourceFingerprint?}; validates, no unresolved relevant positions, explicit manager action.
- MATCH_BANK {matchId,side:'a'|'b',value:0|1,expectedMatchRevision}; own active table only for table actor.
- MATCH_RESULT {matchId,winner,framesA,framesB,bankA,bankB,expectedMatchRevision,reason?}; admin any match, table own current active match, validate bounds/bestOf, cannot change completed downstream silently.
- CLEAR_RESULT {matchId,expectedMatchRevision,reason}; table own or admin, downstream guard.
- PRIORITIZE_MATCH {matchId}; own table or admin; keep original order fields, play selected then return to skipped pending.
- SET_TABLE {tableId,patch:{name?,mode?,released?,enabled?,paused?}}; admin; cannot release if current/future scheduled dependency exists.
- PAUSE {paused,tableId?}; admin global or own table for table actor.
- RESOLVE_TIE {stageId,poolId,pairIds,orderedPairIds?,method:'draw'|'manual',reason?,seed?}; explicit management decision, persist fingerprint. Method must fit configured terminal method or explicit reason/override recorded.
- CREATE_TIEBREAK {stageId,poolId,pairIds}; point-free extra match/minipool, standings use results to resolve relevant tie; repeated cyclic tie remains visibly unresolved.
- WITHDRAW_PAIR {pairId,stageId,mode:'keep'|'void',reason}; admin; walkover for remaining matches; no fake bank awards. Guard downstream.
- RESET_FROM_STAGE {stageId,confirmation}; explicit admin destructive recovery preserving earlier stages and participants. Confirmation exact stageId. Enables corrections that otherwise affect started next stage.
- PRESENTATION {mode,awardPlace?}; admin; awards only completed final; don't manufacture unique third/fourth without third-place match.
- IMPORT_STATE {state}; handled and validated by store admin only, new ID when importing remote snapshot unless explicitly backup restore to same test ID.

## Store API

VCStore.open({mode:'local'|'cloud',config?,onStatus?}) -> Promise<store>
store.kind 'local'|'cloud'; store.role 'admin'|'table'|'viewer'; store.tableId|null
store.list() -> Promise<[{id,name,isTest,updatedAt,published}]>
store.create(state) -> Promise<state> (admin)
store.get(id) -> Promise<state>
store.subscribe(id,callback) -> unsubscribe function (may return Promise); callback(state)
store.dispatch(id,action) -> Promise<state>; actor enforced by store; cloud server applies command to latest state atomically with per-match revision.
store.login(email,password) / store.logout() / store.currentUser() optional local no-op; cloud admin requires admins/{uid} doc.
store.issuePairing(tournamentId,tableId) -> Promise<{token,expiresAt}>
store.claimPairing(token) -> Promise<{tournamentId,tableId}>; ONE active table uid/session; new claim revokes old. Signed/secret tokens never stored in public tournament data.
store.setRole({role,tableId?,tournamentId?}) local only (explicit local-test mode; no real security claimed). Public viewer build uses read-only role.
store.export(id) optional (get JSON sufficient)
store.import(state) -> Promise<state>; local admin only or cloud callable admin.
store.close()
Store status {online:boolean,pending:number,error?:string,label:string}. Distinguish local from cloud confirmation. Local IndexedDB transactions serialize action application; memory fallback explicitly labelled.

## Constraints

32 pairs, 8 pools/table in each pool phase. Top 2 each ->16 upper and16 other ->4 pools each ->8 winners ->4QF/2SF/1F. 48+48+7=103 regular matches for single leg. No table actor can START_STAGE or SET_SETTINGS or overwrite another table.
1 tablet per table with phone takeover; admin always can enter results. Central mode invalidates table writes server-side. No auto activation of next phase.
Snapshots of settings per stage, upcoming changes separated from recalculating current phase. Zeroing points between phases is inherent in stage standings.
Graphical theme last; dark readable existing Pooltoernooi style. No production config defaults. New code may use scoped reference snippets (round robin, UI patterns), document which functionality is carried/adapted.
