export type Vehicle={id:string;name:string;make:string;model:string;year:number|null;plate:string|null;created_at:string;photo_revision:string|null};
export type Reading={id:string;vehicle_id:string;date:string;km:number;created_at:string};
export type Plan={id:string;vehicle_id:string;name:string;days:number|null;km:number|null;last_date:string|null;last_km:number|null};
export type Service={id:string;vehicle_id:string;plan_id:string|null;name:string;date:string;km:number|null;cost_cents:number|null;workshop:string|null;notes:string|null};
export type CheckItem={id:string;name:string;checked:boolean};
export type Checklist={id:string;vehicle_id:string;name:string;date:string;items:CheckItem[];finished_at:string|null};
export type Identity={email:string;displayName:string};
export type Data={user:Identity;vehicles:Vehicle[];readings:Reading[];plans:Plan[];services:Service[];checklists:Checklist[]};
export const today=(d=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
const epoch=(d:string)=>Date.parse(d+'T00:00:00Z');
export const delta=(a:string,b:string)=>Math.round((epoch(a)-epoch(b))/86400000);
export const addDays=(d:string,n:number)=>new Date(epoch(d)+n*86400000).toISOString().slice(0,10);
export const formatDate=(d:string)=>d.split('-').reverse().join('/');
export const fmtKm=(n:number)=>n.toLocaleString('pt-BR')+' km';
export const money=(n:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n/100);
export const currentReading=(readings:Reading[])=>[...readings].sort((a,b)=>b.date.localeCompare(a.date)||b.km-a.km||b.created_at.localeCompare(a.created_at))[0];
export function estimate(readings:Reading[],date=today()){
 const last=currentReading(readings);if(!last)return null;
 const previous=[...readings].filter(r=>delta(last.date,r.date)>=7&&r.km<last.km).sort((a,b)=>a.date.localeCompare(b.date))[0];
 if(!previous)return null;
 const perDay=(last.km-previous.km)/delta(last.date,previous.date);
 return {perDay,km:Math.round(last.km+Math.max(0,delta(date,last.date))*perDay)};
}
export function due(plan:Plan,records:Service[],reading?:Reading, date=today()){
 const latest=records.filter(r=>r.plan_id===plan.id).sort((a,b)=>b.date.localeCompare(a.date)||(b.km??0)-(a.km??0))[0];
 const useRecord=!!latest&&(!plan.last_date||latest.date>=plan.last_date);
 const lastDate=useRecord?latest.date:plan.last_date,lastKm=useRecord?latest.km:plan.last_km;
 const nextDate=plan.days&&lastDate?addDays(lastDate,plan.days):null;
 const nextKm=plan.km!==null&&lastKm!==null?lastKm+plan.km:null;
 const daysLeft=nextDate?delta(nextDate,date):null,kmLeft=nextKm!==null&&reading?nextKm-reading.km:null;
 const status:'due'|'soon'|'unknown'|'ok'=(daysLeft!==null&&daysLeft<=0)||(kmLeft!==null&&kmLeft<=0)?'due':(daysLeft!==null&&daysLeft<=7)||(kmLeft!==null&&kmLeft<=500)?'soon':daysLeft===null&&kmLeft===null?'unknown':'ok';
 return {nextDate,nextKm,daysLeft,kmLeft,status,cycle:(lastDate??'-')+':'+(lastKm??'-')+':'+(plan.days??'-')+':'+(plan.km??'-')};
}
export const tripItems=['Nível do óleo do motor','Fluido de arrefecimento','Pressão e estado dos pneus','Estepe ou kit de reparo','Luzes e sinalização','Palhetas e água do limpador','Documentação do veículo','Combustível ou carga','Itens obrigatórios'];
export const suggestions=['Troca de óleo e filtro','Conferir nível do óleo','Filtro de ar','Filtro de cabine','Fluido de freio','Pneus e calibragem','Revisão preventiva','Correia dentada','Bateria'];

