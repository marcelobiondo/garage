import {due,currentReading,type Plan,type Reading,type Service,today} from '../src/model.ts';
import type {Database} from './api.ts';
import {deliverPush,vapidKeys,type Subscription} from './push.ts';
export async function reminders(db:Database,now=new Date()){
 const plans=(await db.prepare('SELECT p.*,v.owner,v.name vehicle_name FROM plans p JOIN vehicles v ON v.id=p.vehicle_id').all<Plan&{owner:string;vehicle_name:string}>()).results;
 const subscribers=(await db.prepare('SELECT endpoint,owner,p256dh,auth FROM push_subscriptions').all<Subscription>()).results;
 if(!subscribers.length)return;
 const readings=(await db.prepare('SELECT * FROM readings').all<Reading>()).results,records=(await db.prepare('SELECT * FROM services').all<Service>()).results;
 const keys=await vapidKeys(db),options={title:'Garage',origin:'https://garage.marcelobiondo.com.br'};
 for(const p of plans){
  const result=due(p,records,currentReading(readings.filter(r=>r.vehicle_id===p.vehicle_id)),today(now));
  if(result.status!=='soon'&&result.status!=='due')continue;
  const cycle=p.id+':'+result.cycle+':'+result.status;
  for(const sub of subscribers.filter(s=>s.owner===p.owner)){
   const insert=await db.prepare('INSERT OR IGNORE INTO push_deliveries(endpoint,cycle,sent_at) VALUES(?,?,?)').bind(sub.endpoint,cycle,now.toISOString()).run();
   if(!insert.meta.changes)continue;
   let delivered=false;
   try{const status=await deliverPush(db,sub,keys,{title:'Garage · '+p.vehicle_name,body:p.name+(result.status==='due'?' chegou ao prazo.':' está chegando ao prazo.'),tag:'maintenance-'+p.id,url:'/?vehicle='+p.vehicle_id},options);delivered=(status>=200&&status<300)||status===404||status===410}catch{}
   if(!delivered)await db.prepare('DELETE FROM push_deliveries WHERE endpoint=? AND cycle=?').bind(sub.endpoint,cycle).run();
  }
 }
}
