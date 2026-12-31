import {handlePush} from './push.ts';
import {today,tripItems,type Data,type Identity,type Vehicle,type Reading,type Plan,type Service,type Checklist,type CheckItem} from '../src/model.ts';
export interface Statement {bind(...args:unknown[]):Statement;first<T=Record<string,unknown>>():Promise<T|null>;all<T=Record<string,unknown>>():Promise<{results:T[]}>;run():Promise<{meta:{changes?:number}}>}
export interface Database {prepare(sql:string):Statement;batch(statements:Statement[]):Promise<unknown[]>}
export type Env={DB:Database;ACCESS_TEAM_DOMAIN?:string;ACCESS_AUD?:string;PROFILE_NAMES?:string;ASSETS?:{fetch(req:Request):Promise<Response>}};
class HttpError extends Error {status:number;constructor(status:number,message:string){super(message);this.status=status}}
const fail=(status:number,message:string):never=>{throw new HttpError(status,message)};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
export const reject=(status:number,error:string)=>json({error},status);
const str=(v:unknown,label:string,max=120)=>typeof v==='string'&&v.trim()&&v.trim().length<=max?v.trim():fail(400,'Informe '+label+'.');
const opt=(v:unknown,max=120)=>v===null||v===undefined||v===''?null:str(v,'um texto válido',max);
const num=(v:unknown,label:string,min=0,max=99999999)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max?v:fail(400,'Informe '+label+' válido.');
const optionalNum=(v:unknown,label:string,min=0,max=99999999)=>v===null||v===undefined||v===''?null:num(v,label,min,max);
function date(v:unknown,future=false){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v||(!future&&v>today()))return fail(400,'Informe uma data válida.');return v}
const optionalDate=(v:unknown)=>v===null||v===undefined||v===''?null:date(v);
async function body(req:Request):Promise<Record<string,unknown>>{
 if(!req.headers.get('content-type')?.includes('application/json'))return fail(415,'Formato inválido.');
 const reader=req.body?.getReader();if(!reader)return fail(400,'Dados ausentes.');const decoder=new TextDecoder();let text='',size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536){await reader.cancel();return fail(413,'Dados muito grandes.')}text+=decoder.decode(value,{stream:true})}
 try{const v=JSON.parse(text+decoder.decode());if(!v||typeof v!=='object'||Array.isArray(v))throw Error();return v}catch{return fail(400,'Dados inválidos.')}
}
export async function handleApi(req:Request,env:Env,user:Identity):Promise<Response>{
 const who=user.email,db=env.DB,url=new URL(req.url),method=req.method;
 const q=(sql:string,...args:unknown[])=>db.prepare(sql).bind(...args);
 const scope='vehicle_id IN (SELECT id FROM vehicles WHERE owner=?)';
 const vehicle=async(id:string)=>await q('SELECT id FROM vehicles WHERE id=? AND owner=?',id,who).first()??fail(404,'Veículo não encontrado.');
 const changed=async(stmt:Statement)=>{if(!(await stmt.run()).meta.changes)fail(404,'Registro não encontrado.');return json({ok:true})};
 try{
  if(!['GET','POST','PATCH','DELETE'].includes(method))return reject(405,'Método não permitido.');
  if(method!=='GET'&&req.headers.get('origin')&&req.headers.get('origin')!==url.origin)return reject(403,'Origem não permitida.');
  if(url.pathname.startsWith('/api/push/'))return await handlePush(req,db,who,{title:'Garage',origin:'https://garage.marcelobiondo.com.br'},body);
  if(url.pathname==='/api/bootstrap'&&method==='GET'){
   const [vehicles,readings,plans,services,checklists]=await Promise.all([
    q('SELECT id,name,make,model,year,plate,created_at FROM vehicles WHERE owner=? ORDER BY created_at',who).all<Vehicle>(),
    q('SELECT * FROM readings WHERE '+scope+' ORDER BY date DESC,km DESC',who).all<Reading>(),
    q('SELECT * FROM plans WHERE '+scope+' ORDER BY name',who).all<Plan>(),
    q('SELECT * FROM services WHERE '+scope+' ORDER BY date DESC,id DESC',who).all<Service>(),
    q('SELECT * FROM checklists WHERE '+scope+' ORDER BY date DESC,id DESC',who).all<Omit<Checklist,'items'>&{items:string}>()
   ]);
   return json({user,vehicles:vehicles.results,readings:readings.results,plans:plans.results,services:services.results,checklists:checklists.results.map(c=>({...c,items:JSON.parse(c.items)}))} satisfies Data);
  }
  const [,kind,id]=url.pathname.split('/').filter(Boolean);
  if(!['vehicles','readings','plans','services','checklists'].includes(kind))return reject(404,'Não encontrado.');
  // Table name comes exclusively from the fixed allow-list above.
  if(method==='DELETE'&&id&&['plans','services','checklists'].includes(kind))return await changed(q('DELETE FROM '+kind+' WHERE id=? AND '+scope,id,who));
  if(method!=='POST'&&method!=='PATCH')return reject(404,'Não encontrado.');
  if((method==='POST'&&id)||(method==='PATCH'&&!id))return reject(404,'Não encontrado.');
  const v=await body(req),key=id||crypto.randomUUID(),now=new Date().toISOString();
  if(kind==='vehicles'){
   const name=str(v.name,'o nome'),make=str(v.make,'a marca'),model=str(v.model,'o modelo'),year=optionalNum(v.year,'ano',1900,2100),plate=opt(v.plate,15);
   if(method==='PATCH')return await changed(q('UPDATE vehicles SET name=?,make=?,model=?,year=?,plate=? WHERE id=? AND owner=?',name,make,model,year,plate,id,who));
   const km=num(v.km,'quilometragem',0,9999999);
   await db.batch([q('INSERT INTO vehicles VALUES(?,?,?,?,?,?,?,?)',key,who,name,make,model,year,plate,now),q('INSERT INTO readings VALUES(?,?,?,?,?)',crypto.randomUUID(),key,today(),km,now)]);
   return json({id:key},201);
  }
  const vehicleId=str(v.vehicle_id,'o veículo');await vehicle(vehicleId);
  if(kind==='readings'&&method==='POST'){
   const day=date(v.date),km=num(v.km,'quilometragem',0,9999999);
   const conflict=await q('SELECT id FROM readings WHERE vehicle_id=? AND ((date<=? AND km>?) OR (date>? AND km<?))',vehicleId,day,km,day,km).first();
   if(conflict)return fail(400,'A quilometragem não pode diminuir em relação a outra leitura.');
   await q('INSERT INTO readings VALUES(?,?,?,?,?)',key,vehicleId,day,km,now).run();return json({id:key},201);
  }
  if(kind==='plans'){
   const name=str(v.name,'o serviço'),days=optionalNum(v.days,'intervalo em dias',1,36500),km=optionalNum(v.km,'intervalo em km',1,9999999),lastDate=optionalDate(v.last_date),lastKm=optionalNum(v.last_km,'quilometragem',0,9999999);
   if(days===null&&km===null)return fail(400,'Defina um intervalo por tempo ou quilometragem.');
   if(method==='PATCH')return await changed(q('UPDATE plans SET name=?,days=?,km=?,last_date=?,last_km=? WHERE id=? AND vehicle_id=? AND '+scope,name,days,km,lastDate,lastKm,id,vehicleId,who));
   await q('INSERT INTO plans VALUES(?,?,?,?,?,?,?)',key,vehicleId,name,days,km,lastDate,lastKm).run();return json({id:key},201);
  }
  if(kind==='services'){
   const name=str(v.name,'o serviço'),day=date(v.date),km=optionalNum(v.km,'quilometragem',0,9999999),cost=optionalNum(v.cost_cents,'valor',0,999999999),workshop=opt(v.workshop),notes=opt(v.notes,2000),plan=opt(v.plan_id);
   if(plan&&!await q('SELECT id FROM plans WHERE id=? AND vehicle_id=?',plan,vehicleId).first())return fail(400,'Plano inválido.');
   if(method==='PATCH')return await changed(q('UPDATE services SET plan_id=?,name=?,date=?,km=?,cost_cents=?,workshop=?,notes=? WHERE id=? AND vehicle_id=? AND '+scope,plan,name,day,km,cost,workshop,notes,id,vehicleId,who));
   await q('INSERT INTO services VALUES(?,?,?,?,?,?,?,?,?)',key,vehicleId,plan,name,day,km,cost,workshop,notes).run();return json({id:key},201);
  }
  if(kind==='checklists'){
   const name=str(v.name,'o checklist'),day=date(v.date,true);
   let items:CheckItem[];
   if(method==='POST')items=tripItems.map(name=>({id:crypto.randomUUID(),name,checked:false}));
   else{if(!Array.isArray(v.items)||v.items.length>100)return fail(400,'Itens inválidos.');items=v.items.map(i=>({id:str(i.id,'o item'),name:str(i.name,'o item'),checked:i.checked===true}));if(new Set(items.map(i=>i.id)).size!==items.length)return fail(400,'Itens duplicados.')}
   const finished=method==='PATCH'&&v.finished===true;
   if(finished&&(!items.length||items.some(i=>!i.checked)))return fail(400,'Confira todos os itens antes de concluir.');
   if(method==='PATCH')return await changed(q('UPDATE checklists SET name=?,date=?,items=?,finished_at=? WHERE id=? AND vehicle_id=? AND '+scope,name,day,JSON.stringify(items),finished?now:null,id,vehicleId,who));
   await q('INSERT INTO checklists VALUES(?,?,?,?,?,NULL)',key,vehicleId,name,day,JSON.stringify(items)).run();return json({id:key},201);
  }
  return reject(404,'Não encontrado.');
 }catch(e){if(e instanceof HttpError)return reject(e.status,e.message);console.error('Garage request failed',e instanceof Error?e.name:'Unknown');return reject(500,'Não foi possível concluir. Tente novamente.')}
}
