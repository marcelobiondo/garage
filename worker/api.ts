import {MAX_PHOTO_BYTES,MAX_PHOTO_REQUEST,photoPrefix} from '../src/vehicle-photo.ts';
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
async function body(req:Request,maxBytes=65536):Promise<Record<string,unknown>>{
 if(!req.headers.get('content-type')?.includes('application/json'))return fail(415,'Formato inválido.');
 const reader=req.body?.getReader();if(!reader)return fail(400,'Dados ausentes.');const decoder=new TextDecoder();let text='',size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();return fail(413,'Dados muito grandes.')}text+=decoder.decode(value,{stream:true})}
 try{const v=JSON.parse(text+decoder.decode());if(!v||typeof v!=='object'||Array.isArray(v))throw Error();return v}catch{return fail(400,'Dados inválidos.')}
}
// Only accept bounded JPEG data, never arbitrary URLs, SVG, or HTML.
function photoData(value:unknown):string|null{
 if(value===null)return null;
 if(typeof value!=='string'||!value.startsWith(photoPrefix))return fail(400,'Formato de foto inválido.');
 const base64=value.slice(photoPrefix.length);
 if(base64.length>Math.ceil(MAX_PHOTO_BYTES/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(base64))return fail(400,'Foto inválida ou muito grande.');
 try{
  const bytes=atob(base64);
  if(bytes.length<4||bytes.length>MAX_PHOTO_BYTES||bytes.charCodeAt(0)!==255||bytes.charCodeAt(1)!==216||bytes.charCodeAt(bytes.length-2)!==255||bytes.charCodeAt(bytes.length-1)!==217)throw Error();
  return base64;
 }catch{return fail(400,'Foto inválida ou muito grande.')}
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
    q('SELECT v.id,v.name,v.make,v.model,v.year,v.plate,v.created_at,p.revision AS photo_revision FROM vehicles v LEFT JOIN vehicle_photos p ON p.vehicle_id=v.id WHERE v.owner=? ORDER BY v.created_at',who).all<Vehicle>(),
    q('SELECT * FROM readings WHERE '+scope+' ORDER BY date DESC,km DESC',who).all<Reading>(),
    q('SELECT * FROM plans WHERE '+scope+' ORDER BY name',who).all<Plan>(),
    q('SELECT * FROM services WHERE '+scope+' ORDER BY date DESC,id DESC',who).all<Service>(),
    q('SELECT * FROM checklists WHERE '+scope+' ORDER BY date DESC,id DESC',who).all<Omit<Checklist,'items'>&{items:string}>()
   ]);
   return json({user,vehicles:vehicles.results,readings:readings.results,plans:plans.results,services:services.results,checklists:checklists.results.map(c=>({...c,items:JSON.parse(c.items)}))} satisfies Data);
  }
  const [,kind,id,resource,...extra]=url.pathname.split('/').filter(Boolean);
  if(kind==='vehicles'&&id&&resource==='photo'&&!extra.length&&method==='GET'){
   const photo=await q('SELECT p.jpeg_base64 FROM vehicle_photos p JOIN vehicles v ON v.id=p.vehicle_id WHERE v.id=? AND v.owner=?',id,who).first<{jpeg_base64:string}>();
   if(!photo)return reject(404,'Foto não encontrada.');
   return new Response(Uint8Array.from(atob(photo.jpeg_base64),c=>c.charCodeAt(0)),{headers:{'content-type':'image/jpeg','cache-control':'private, no-store','x-content-type-options':'nosniff','cross-origin-resource-policy':'same-origin'}});
  }
  if(resource||extra.length)return reject(404,'Não encontrado.');
  if(!['vehicles','readings','plans','services','checklists'].includes(kind))return reject(404,'Não encontrado.');
  // Table name comes exclusively from the fixed allow-list above.
  if(method==='DELETE'&&id&&['plans','services','checklists'].includes(kind))return await changed(q('DELETE FROM '+kind+' WHERE id=? AND '+scope,id,who));
  if(method!=='POST'&&method!=='PATCH')return reject(404,'Não encontrado.');
  if((method==='POST'&&id)||(method==='PATCH'&&!id))return reject(404,'Não encontrado.');
  const v=await body(req,kind==='vehicles'?MAX_PHOTO_REQUEST:65536),key=id||crypto.randomUUID(),now=new Date().toISOString();
  if(kind==='vehicles'){
   const name=str(v.name,'o nome'),make=str(v.make,'a marca'),model=str(v.model,'o modelo'),year=optionalNum(v.year,'ano',1900,2100),plate=opt(v.plate,15);
   const photo=v.photo===undefined?undefined:photoData(v.photo);
   const imageStatements=photo===undefined?[]:photo===null?[q('DELETE FROM vehicle_photos WHERE vehicle_id=? AND vehicle_id IN (SELECT id FROM vehicles WHERE owner=?)',key,who)]:[q('INSERT INTO vehicle_photos(vehicle_id,jpeg_base64,revision) SELECT id,?,? FROM vehicles WHERE id=? AND owner=? ON CONFLICT(vehicle_id) DO UPDATE SET jpeg_base64=excluded.jpeg_base64,revision=excluded.revision',photo,crypto.randomUUID(),key,who)];
   if(method==='PATCH'){
    await vehicle(id);
    await db.batch([q('UPDATE vehicles SET name=?,make=?,model=?,year=?,plate=? WHERE id=? AND owner=?',name,make,model,year,plate,id,who),...imageStatements]);
    return json({ok:true});
   }
   const km=num(v.km,'quilometragem',0,9999999);
   await db.batch([q('INSERT INTO vehicles VALUES(?,?,?,?,?,?,?,?)',key,who,name,make,model,year,plate,now),q('INSERT INTO readings VALUES(?,?,?,?,?)',crypto.randomUUID(),key,today(),km,now),...imageStatements]);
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

