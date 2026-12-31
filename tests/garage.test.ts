import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {adapter} from './sqlite-adapter.ts';
import {handleApi} from '../worker/api.ts';
import {due,estimate,today,type Plan,type Data,type Reading} from '../src/model.ts';
const day=today();
const p:Plan={id:'p',vehicle_id:'v',name:'Óleo',days:30,km:1000,last_date:'2026-11-01',last_km:1000};
const r:Reading={id:'r',vehicle_id:'v',date:'2026-11-10',km:1950,created_at:'2026-11-10'};
test('prazo por tempo ou km, o primeiro prevalece',()=>{
 assert.equal(due(p,[],r,'2026-11-10').status,'soon');
 assert.equal(due(p,[],{...r,km:2000},'2026-11-10').status,'due');
 assert.equal(due(p,[],{...r,km:1100},'2026-12-01').status,'due');
 assert.equal(due({...p,last_date:null,last_km:null},[],r,'2026-12-01').status,'unknown');
});
test('novo serviço vinculado reinicia a recorrência',()=>{
 const result=due(p,[{id:'s',vehicle_id:'v',plan_id:'p',name:'Óleo',date:'2026-12-01',km:2000,cost_cents:43000,workshop:null,notes:null}],{...r,km:2050},'2026-12-02');
 assert.equal(result.nextDate,'2026-12-31');assert.equal(result.nextKm,3000);assert.equal(result.status,'ok');
});
test('estimativa exige leituras reais espaçadas',()=>{
 assert.equal(estimate([r],'2026-11-20'),null);
 assert.equal(estimate([{...r,id:'a',date:'2026-11-01',km:1050},r],'2026-11-20')?.km,2950);
});
test('API: cadastro, isolamento, validação, plano, histórico e checklist',async()=>{
 const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of ['0001_initial.sql','0002_web_push.sql','0003_vehicle_photos.sql'])sql.exec(readFileSync('migrations/'+f,'utf8'));
 const env={DB:adapter(sql)};
 const request=(path:string,method='GET',data?:unknown,email='a@example.test')=>handleApi(new Request('https://garage.example/api/'+path,{method,headers:{'content-type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)}),env,{email,displayName:'Teste'});
 const created=await request('vehicles','POST',{name:'Carro',make:'Marca',model:'Modelo',km:10000});assert.equal(created.status,201);const {id}=await created.json() as {id:string};
 const other=await request('bootstrap','GET',undefined,'b@example.test');assert.equal((await other.json() as Data).vehicles.length,0);
 assert.equal((await request('vehicles/'+id,'PATCH',{name:'Outro',make:'Marca',model:'Modelo'},'b@example.test')).status,404);
 assert.equal((await request('readings','POST',{vehicle_id:id,date:day,km:9999})).status,400);
 assert.equal((await request('plans','POST',{vehicle_id:id,name:'Óleo'})).status,400);
 const plan=await request('plans','POST',{vehicle_id:id,name:'Óleo',days:30,last_date:day});assert.equal(plan.status,201);const planId=(await plan.json() as {id:string}).id;
 assert.equal((await request('services','POST',{vehicle_id:id,name:'Óleo',plan_id:planId,date:day,km:10000,cost_cents:25900})).status,201);
 const c=await request('checklists','POST',{vehicle_id:id,name:'Viagem',date:day});assert.equal(c.status,201);const cid=(await c.json() as {id:string}).id;
 let data=await (await request('bootstrap')).json() as Data;assert.equal(data.services[0].cost_cents,25900);assert.equal(data.plans.length,1);assert.ok(data.checklists[0].items.length>0);
 assert.equal((await request('checklists/'+cid,'PATCH',{vehicle_id:id,name:'Viagem',date:day,items:data.checklists[0].items,finished:true})).status,400);
 assert.equal((await request('checklists/'+cid,'PATCH',{vehicle_id:id,name:'Viagem',date:day,items:data.checklists[0].items.map(i=>({...i,checked:true})),finished:true})).status,200);
 data=await (await request('bootstrap')).json() as Data;assert.ok(data.checklists[0].finished_at);
 assert.equal((await request('plans/'+planId,'DELETE',undefined,'b@example.test')).status,404);
 assert.equal((await request('plans/'+planId,'DELETE')).status,200);data=await (await request('bootstrap')).json() as Data;assert.equal(data.services[0].plan_id,null);
 sql.close();
});


test('fotos: cadastro, alteração, remoção, imagem privada e limite de tamanho',async()=>{
 const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');
 for(const f of ['0001_initial.sql','0002_web_push.sql','0003_vehicle_photos.sql'])sql.exec(readFileSync('migrations/'+f,'utf8'));
 const db=adapter(sql);
 const request=(path:string,method='GET',data?:unknown,email='a@example.test')=>handleApi(new Request('https://garage.example/api/'+path,{method,headers:{'content-type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)}),{DB:db},{email,displayName:'Teste'});
 // Small JPEG signature fixture for the bounded storage/transport contract.
 const bytes=Uint8Array.from([255,216,255,224,0,2,255,217]);const original='data:image/jpeg;base64,'+Buffer.from(bytes).toString('base64');
 const details={name:'Carro',make:'Marca',model:'Modelo'};
 const created=await request('vehicles','POST',{...details,km:10000,photo:original});assert.equal(created.status,201);
 const {id}=await created.json() as {id:string};
 let data=await (await request('bootstrap')).json() as Data;
 const rev=data.vehicles[0].photo_revision;assert.ok(rev);assert.equal('jpeg_base64' in data.vehicles[0],false);
 const img=await request('vehicles/'+id+'/photo');assert.equal(img.status,200);assert.equal(img.headers.get('content-type'),'image/jpeg');assert.equal(img.headers.get('cache-control'),'private, no-store');assert.deepEqual(new Uint8Array(await img.arrayBuffer()),bytes);
 assert.equal((await request('vehicles/'+id+'/photo','GET',undefined,'b@example.test')).status,404);
 assert.equal((await request('vehicles/'+id,'PATCH',{...details,photo:null},'b@example.test')).status,404);
 assert.equal((await request('vehicles/'+id,'PATCH',{...details,photo:'data:image/svg+xml;base64,PHN2Zz4='})).status,400);
 assert.equal((await request('vehicles/'+id,'PATCH',{...details,photo:'data:image/jpeg;base64,AAAA'})).status,400);
 assert.equal((await request('vehicles/'+id,'PATCH',{...details,photo:'data:image/jpeg;base64,'+'A'.repeat(500000)})).status,413);
 assert.equal((await request('vehicles/'+id,'PATCH',{...details})).status,200);
 data=await (await request('bootstrap')).json() as Data;assert.equal(data.vehicles[0].photo_revision,rev);
 assert.equal((await request('vehicles/'+id,'PATCH',{...details,photo:original})).status,200);
 data=await (await request('bootstrap')).json() as Data;assert.notEqual(data.vehicles[0].photo_revision,rev);
 assert.equal((await request('vehicles/'+id,'PATCH',{...details,photo:null})).status,200);
 assert.equal((await request('vehicles/'+id+'/photo')).status,404);
 data=await (await request('bootstrap')).json() as Data;assert.equal(data.vehicles[0].photo_revision,null);assert.equal(data.readings[0].km,10000);
 sql.close();
});
