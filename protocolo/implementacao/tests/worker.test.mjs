import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

function fakeDB() {
 const submissions = [], updates = [];
 let nextId = 1, updateId = 1;
 const stamp = () => new Date().toISOString().slice(0,19).replace('T',' ');
 function prepare(sql) {
  let args = [];
  return {
   bind(...values) { args = values; return this; },
   async first() {
    if (sql.includes('FROM submissions WHERE protocol=?')) {
      return submissions.find(x => x.protocol === args[0]) || null;
    }
    if (sql.includes('FROM submissions WHERE form_id=?')) {
      return submissions.find(x => x.form_id === args[0]) || null;
    }
    throw new Error('Consulta first não simulada: ' + sql);
   },
   async all() {
    if (sql.startsWith('SELECT name FROM sqlite_master')) {
      return { results:[{name:'submissions'},{name:'updates'}] };
    }
    if (sql.startsWith('SELECT status, public_note')) {
      return { results: updates.filter(x => x.submission_id === args[0])
        .map(x => ({ status: x.status, note: x.public_note, next_step: x.next_step, date: x.created_at })) };
    }
    if (sql.startsWith('SELECT protocol,title,category,status')) {
      return { results: submissions.slice().reverse().slice(args[1], args[1]+args[0])
        .map(x=>({protocol:x.protocol,title:x.title,category:x.category,status:x.status,created_at:x.created_at,updated_at:x.updated_at})) };
    }
    throw new Error('Consulta all não simulada: ' + sql);
   },
   async run() {
    if (sql.startsWith('INSERT INTO submissions')) {
      const anon = sql.includes('VALUES (?,?,?,NULL,');
      const x = {
       id: nextId++, form_id:args[0], protocol:args[1],
       access_hash:args[2], email:anon?null:args[3],
       title:args[anon?3:4], details:args[anon?4:5], category:args[anon?5:6],
       status:'Recebida',next_step:'A equipe fará a triagem inicial.',
       created_at:stamp(),updated_at:stamp()
      };
      submissions.push(x);
      return {meta:{changes:1}};
    }
    if (sql.startsWith('INSERT INTO updates') && sql.includes('SELECT id')) {
      const x = submissions.find(x => x.protocol === args[0]);
      assert.ok(x);
      updates.push({id:updateId++,submission_id:x.id,status:'Recebida',
        public_note:sql.includes('anônima')?'Sua sugestão anônima foi registrada e aguarda triagem.':'Sua sugestão foi registrada e aguarda triagem.',
        next_step:'A equipe fará a triagem inicial.',created_at:stamp(),notified_at:stamp()});
      return {meta:{changes:1}};
    }
    if (sql.startsWith('UPDATE submissions SET status=')) {
      const x=submissions.find(x=>x.id===args[2]);assert.ok(x);
      x.status=args[0];x.next_step=args[1];x.updated_at=stamp();
      return {meta:{changes:1}};
    }
    if (sql.startsWith('INSERT INTO updates') && sql.includes('VALUES (?,?,?,?,datetime')) {
      updates.push({id:updateId++,submission_id:args[0],status:args[1],
        public_note:args[2],next_step:args[3],created_at:stamp(),notified_at:null});
      return {meta:{changes:1}};
    }
    if (sql.startsWith('DELETE FROM updates')) {
      for(let i=updates.length-1;i>=0;i--) if(updates[i].submission_id===args[0])updates.splice(i,1);
      return {meta:{changes:1}};
    }
    if (sql.startsWith('DELETE FROM submissions')) {
      for(let i=submissions.length-1;i>=0;i--)if(submissions[i].id===args[0])submissions.splice(i,1);
      return {meta:{changes:1}};
    }
    if (sql.startsWith('UPDATE submissions SET access_hash=')) {
      const x=submissions.find(x=>x.id===args[1]);assert.ok(x);x.access_hash=args[0];
      return {meta:{changes:1}};
    }
    throw new Error('Execução run não simulada: '+sql);
   }
  };
 }
 return {
  prepare,
  async batch(commands) {const results=[];for(const c of commands) results.push(await c.run());return results;},
  state: {submissions,updates}
 };
}
function env() {
 return {
  DB:fakeDB(), SITE_ORIGIN:'https://jassinks.github.io',
  ADMIN_TOKEN:'A'.repeat(48), INGEST_TOKEN:'I'.repeat(48), ACCESS_PEPPER:'P'.repeat(48),
  TURNSTILE_SECRET:'T'.repeat(48), INTAKE_ENABLED:'false', PRIVACY_READY:'false',
  PUBLIC_LIMITER: {async limit() { return { success:true }; }}
 };
}
async function call(environment, path, payload={}, auth='') {
 const headers = {
  Origin: 'https://jassinks.github.io',
  'Content-Type':'application/json',
  'CF-Connecting-IP':'198.51.100.25'
 };
 if(auth)headers.Authorization='Bearer '+auth;
 const request=new Request('https://fake.workers.dev'+path,{
  method:'POST',headers,body:JSON.stringify(payload)
 });
 const res=await worker.fetch(request,environment);
 return {status:res.status,body:await res.json(), headers:res.headers};
}
test('health identifica servidor pronto e mantém recebimento desligado',async()=>{
 const e=env();
 const req=new Request('https://fake.workers.dev/api/health',{method:'GET',headers:{Origin:e.SITE_ORIGIN}});
 const res=await worker.fetch(req,e);
 assert.equal(res.status,200);
 const info=await res.json();
 assert.equal(info.ready,true);
 assert.equal(info.accepting_submissions,false);
 const blocked=await call(e,'/api/public/create',{title:'Um assunto válido',details:'Uma descrição detalhada e suficiente.',category:'Educação',turnstile_token:'demo'});
 assert.equal(blocked.status,503);
});
test('fluxo completo: cadastro, chave, consulta, gestão, atualização e exclusão',async()=>{
 const e=env();
 e.INTAKE_ENABLED='true';
 e.PRIVACY_READY='true';
 const realFetch=globalThis.fetch;
 globalThis.fetch=async url=>{
  assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify');
  return new Response(JSON.stringify({success:true,hostname:'jassinks.github.io',action:'anon_sugestao'}),{status:200,headers:{'Content-Type':'application/json'}});
 };
 try{
  const created=await call(e,'/api/public/create',{title:'Acesso à biblioteca',details:'Proposta de ampliar o acesso comunitário às bibliotecas.',category:'Educação',turnstile_token:'turnstile-ok',privacy_ack:true});
  assert.equal(created.status,201);
  assert.match(created.body.protocol,/^JA-\d{4}-/);
  assert.ok(created.body.access_key.length>=40);
  const bad=await call(e,'/api/consultar',{protocol:created.body.protocol,access_key:'invalida'});
  assert.equal(bad.status,401);
  const valid=await call(e,'/api/consultar',{protocol:created.body.protocol,access_key:created.body.access_key});
  assert.equal(valid.status,200);
  assert.equal(valid.body.status,'Recebida');
  assert.equal(valid.body.events.length,1);
  const unauthorized=await call(e,'/api/admin/listar',{});
  assert.equal(unauthorized.status,401);
  const list=await call(e,'/api/admin/listar',{offset:0},e.ADMIN_TOKEN);
  assert.equal(list.status,200);
  assert.equal(list.body.items.length,1);
  const read=await call(e,'/api/admin/ler',{protocol:created.body.protocol},e.ADMIN_TOKEN);
  assert.equal(read.status,200);
  assert.equal(read.body.details,'Proposta de ampliar o acesso comunitário às bibliotecas.');
  const updated=await call(e,'/api/admin/atualizar',{protocol:created.body.protocol,status:'Em análise',public_note:'A proposta está em análise.',next_step:'Preparar uma devolutiva.'},e.ADMIN_TOKEN);
  assert.equal(updated.status,200);
  const again=await call(e,'/api/consultar',{protocol:created.body.protocol,access_key:created.body.access_key});
  assert.equal(again.body.status,'Em análise');
  assert.equal(again.body.events.length,2);
  const row=e.DB.state.submissions[0];
  const lookup={protocol:created.body.protocol,access_key:created.body.access_key};
  const stamp=(daysAgo)=>new Date(Date.now()-daysAgo*86_400_000).toISOString().slice(0,19).replace('T',' ');
  row.created_at=stamp(400);
  assert.equal((await call(e,'/api/consultar',lookup)).status,410);
  const closed=await call(e,'/api/admin/atualizar',{
    protocol:row.protocol,status:'Concluída',public_note:'Devolutiva publicada.',next_step:'Encerrada.'
  },e.ADMIN_TOKEN);
  assert.equal(closed.status,200);
  const reopenedWindow=await call(e,'/api/consultar',lookup);
  assert.equal(reopenedWindow.status,200);
  assert.ok(Date.parse(reopenedWindow.body.expires_at)>Date.now()+179*86_400_000);
  e.DB.state.updates.at(-1).created_at=stamp(181);
  assert.equal((await call(e,'/api/consultar',lookup)).status,410);
  const deleted=await call(e,'/api/admin/excluir',{protocol:created.body.protocol,confirm:'EXCLUIR'},e.ADMIN_TOKEN);
  assert.equal(deleted.status,200);
  const missing=await call(e,'/api/consultar',{protocol:created.body.protocol,access_key:created.body.access_key});
  assert.equal(missing.status,401);
 } finally{globalThis.fetch=realFetch;}
});

test('limpeza do D1 respeita prazo de resolução e preserva registros com e-mail',async()=>{
 const {DatabaseSync}=await import('node:sqlite');
 const {readFileSync}=await import('node:fs');
 const db=new DatabaseSync(':memory:');
 try{
  db.exec(readFileSync(new URL('../migrations/0001_init.sql',import.meta.url),'utf8'));
  const now=Date.parse('2026-11-27T12:00:00Z');
  const ago=days=>new Date(now-days*86_400_000).toISOString().slice(0,19).replace('T',' ');
  const insert=db.prepare('INSERT INTO submissions (form_id,protocol,access_hash,email,title,created_at) VALUES (?,?,?,?,?,?)');
  const update=db.prepare('INSERT INTO updates (submission_id,status,public_note,created_at) VALUES (?,?,?,?)');
  function seed(protocol,age,events,email=null) {
   const {lastInsertRowid}=insert.run(protocol,protocol,'hash',email,'Fictício',ago(age));
   for(const [status,days] of events) update.run(lastInsertRowid,status,'Teste',ago(days));
  }
  seed('aberta-vencida',366,[['Recebida',366]]);
  seed('aberta-ativa',364,[['Recebida',364]]);
  seed('resolvida-ativa',402,[['Recebida',402],['Concluída',150]]);
  seed('resolvida-vencida',420,[['Recebida',420],['Concluída',181],['Concluída',10]]);
  seed('reaberta-vencida',420,[['Recebida',420],['Concluída',181],['Em análise',10]]);
  seed('com-email',500,[['Recebida',500]],'teste@example.invalid');
  const env={DB:{prepare(sql){return {bind(...parameters){return {run(){return {meta:db.prepare(sql).run(...parameters)};}};}};}}};
  await worker.scheduled({scheduledTime:now},env);
  assert.deepEqual(db.prepare('SELECT protocol FROM submissions ORDER BY protocol').all().map(row=>row.protocol),
   ['aberta-ativa','com-email','resolvida-ativa']);
  assert.equal(db.prepare('SELECT count(*) AS count FROM updates').get().count,4);
 }finally{db.close();}
});
