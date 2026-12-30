import {createHmac,randomUUID} from 'node:crypto';
import {clubPath,normalize} from './club.mjs';
import {journalPath} from './journal.mjs';
import {storage} from './memory.mjs';
import {recoveryHistory,recoveryEntry} from './coach-insights.mjs';
const DAY=86400000,TTL=90;
const today=now=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const codeFor=(token,id)=>createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16);
export class CommunityError extends Error{constructor(message,status=400){super(message);this.status=status}}
export function weekStart(now){const d=new Date(today(now)+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10)}
export function achievementStats(sessions,hyrox,now){
 const week=weekStart(now),date=today(now),inWeek=x=>x.date>=week&&x.date<=date;
 const strength=new Set(sessions.filter(inWeek).map(x=>x.date)).size,hy=new Set(hyrox.filter(x=>inWeek(x)&&['custom','plan','wod'].includes(x.benchmark)).map(x=>x.date)).size;
 return {week,strength,hyrox:hy};
}
const aliasFor=(token,code)=>'Атлет '+createHmac('sha256',token).update('rank-label/v1:'+code).digest('hex').slice(0,6).toUpperCase();
function board(token,r,field,week){
 return Object.entries(r.members).filter(([,m])=>!m.manual&&m.rankOptIn===true&&m.rankSnapshot?.week===week).map(([code,m])=>({alias:aliasFor(token,code),score:Math.min(3,m.rankSnapshot[field]||0)})).sort((a,b)=>b.score-a.score||a.alias.localeCompare(b.alias));
}
async function state(token,id,db,now){
 const [row,journal]=await Promise.all([db.read(clubPath(token)),db.read(journalPath(token,id))]);const r=normalize(row?.profile,now),m=r.members[codeFor(token,id)];
 if(!m||m.manual||m.id!==id)throw new CommunityError('Сначала подключи клуб.',403);
 const stats=achievementStats(journal?.profile?.sessions||[],m.hyrox||[],now);return {row,r,m,stats};
}
function view(token,r,m,stats,code,now){return {stats,recovery:recoveryHistory(m,now).slice(-7),recoveryOptIn:m.coachRecoveryOptIn===true,aiOptIn:m.coachAIOptIn===true,alias:aliasFor(token,code),rankOptIn:m.rankOptIn===true,coachOptIn:m.coachProgressOptIn===true,strengthOptIn:m.coachStrengthOptIn===true,coachJournalOptIn:typeof m.coachJournalGrant==='string',hyroxOptIn:m.coachHyroxOptIn===true,bodyOptIn:m.coachBodyOptIn===true,progressPhotoOptIn:m.coachProgressPhotoOptIn===true,photoOptIn:m.coachPhotoOptIn===true,coachSnapshot:m.coachProgressSnapshot||null,rankSnapshot:m.rankSnapshot||null,strengthBoard:board(token,r,'strength',stats.week),hyroxBoard:board(token,r,'hyrox',stats.week)}}
export async function communityAction(token,id,action,body,{db=storage,now=Date.now()}={}){
 const {row,r,m,stats}=await state(token,id,db,now);
 if(action!=='community_dashboard'){
  if(body.confirm!==true)throw new CommunityError('Подтверди действие.');
  if(action==='community_rank'){if(typeof body.enabled!=='boolean')throw new CommunityError('Выбери действие.');m.rankOptIn=body.enabled;if(!body.enabled)delete m.rankSnapshot}
  else if(action==='community_coach'){if(typeof body.enabled!=='boolean')throw new CommunityError('Выбери действие.');m.coachProgressOptIn=body.enabled;if(!body.enabled)delete m.coachProgressSnapshot}
  else if(action==='community_coach_photo'){if(typeof body.enabled!=='boolean')throw new CommunityError('Выбери действие.');m.coachPhotoOptIn=body.enabled}
  else if(action==='community_coach_journal'){if(typeof body.enabled!=='boolean')throw new CommunityError('Выбери действие.');if(body.enabled){if(!m.coachJournalGrant)m.coachJournalGrant=randomUUID()}else delete m.coachJournalGrant}
  else if(action==='community_coach_strength'){if(typeof body.enabled!=='boolean')throw new CommunityError('Выбери действие.');m.coachStrengthOptIn=body.enabled}
  else if(['community_coach_hyrox','community_coach_body','community_coach_progress_photo'].includes(action)){if(typeof body.enabled!=='boolean')throw new CommunityError('Выбери действие.');m[{community_coach_hyrox:'coachHyroxOptIn',community_coach_body:'coachBodyOptIn',community_coach_progress_photo:'coachProgressPhotoOptIn'}[action]]=body.enabled}
  else if(action==='community_coach_recovery'||action==='community_coach_ai'){
   if(typeof body.enabled!=='boolean')throw new CommunityError('Выбери действие.');
   m[action==='community_coach_recovery'?'coachRecoveryOptIn':'coachAIOptIn']=body.enabled;
  }else if(action==='community_recovery_save'){
   const entry=recoveryEntry(body,now);if(!entry)throw new CommunityError('Выбери сон, энергию и самочувствие.');
   const prior=Array.isArray(m.recovery)?m.recovery:[];
   m.recovery=prior.filter(x=>x?.date!==entry.date).concat(entry).slice(-30);
  }else if(action==='community_recovery_clear'){m.recovery=[]}
  else if(action!=='community_publish')throw new CommunityError('Неизвестное действие.');
  if(['community_rank','community_coach','community_coach_strength','community_publish'].includes(action)){
   if(m.rankOptIn)m.rankSnapshot={...stats,at:now};
   if(m.coachProgressOptIn)m.coachProgressSnapshot={...stats,at:now};
  }
  m.until=now+TTL*DAY;r.updated=now;await db.write(clubPath(token),r,row?.etag,TTL);
 }
 return {community:view(token,r,m,stats,codeFor(token,id),now),message:action==='community_dashboard'?'':'Настройки сохранены.'};
}
