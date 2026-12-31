import {defineConfig} from 'vite';
import {resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,readFileSync} from 'node:fs';
import {adapter} from './tests/sqlite-adapter.ts';
import {handleApi} from './worker/api.ts';
export default defineConfig({resolve:{alias:{'~@ibm/plex':resolve('node_modules/@ibm/plex')}},plugins:[{name:'garage-local-api',configureServer(server){
 mkdirSync('.local',{recursive:true});const sqlite=new DatabaseSync('.local/garage.sqlite');
 sqlite.exec('PRAGMA foreign_keys=ON');for(const file of ['0001_initial.sql','0002_web_push.sql','0003_vehicle_photos.sql'])sqlite.exec(readFileSync('migrations/'+file,'utf8'));
 server.middlewares.use(async(req,res,next)=>{
  if(!req.url?.startsWith('/api/'))return next();
  const chunks:Buffer[]=[];for await(const chunk of req)chunks.push(Buffer.from(chunk));
  const headers=new Headers();for(const [key,value] of Object.entries(req.headers))if(value)headers.set(key,Array.isArray(value)?value.join(','):value);
  const r=await handleApi(new Request('http://'+req.headers.host+req.url,{method:req.method,headers,body:['GET','HEAD'].includes(req.method||'GET')?undefined:Buffer.concat(chunks)}),{DB:adapter(sqlite)},{email:'demo@example.test',displayName:'Demo'});
  res.statusCode=r.status;r.headers.forEach((v,k)=>res.setHeader(k,v));res.end(Buffer.from(await r.arrayBuffer()));
 });
}}]});

