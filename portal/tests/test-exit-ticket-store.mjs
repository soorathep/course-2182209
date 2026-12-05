/** Real Drizzle-generated SQL against SQLite; hosted D1 is also covered by the local HTTP test. Requires Node 24. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire, stripTypeScriptTypes } from "node:module";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { webcrypto } from "node:crypto";
const root=path.resolve(process.argv[2]||".");
const dependencies=path.resolve(process.argv[3]||root);
const require=createRequire(path.join(dependencies,"package.json"));
const orm=require("drizzle-orm"), sqlite=require("drizzle-orm/sqlite-core"), {drizzle}=require("drizzle-orm/d1");
const policy=await import(pathToFileURL(path.join(root,"lib/exit-ticket-policy.mjs")));
const database=new DatabaseSync(":memory:");
for(const file of fs.readdirSync(path.join(dependencies,"drizzle")).filter(file=>file.endsWith(".sql")).sort()) database.exec(fs.readFileSync(path.join(dependencies,"drizzle",file),"utf8").replaceAll("--> statement-breakpoint",""));
const adapter={prepare(query){const statement=database.prepare(query);let args=[];return{bind(...values){args=values;return this;},async raw(){statement.setReturnArrays(true);return statement.all(...args);},async all(){statement.setReturnArrays(false);return{results:statement.all(...args)};},async run(){const result=statement.run(...args);return{meta:{changes:Number(result.changes),last_row_id:Number(result.lastInsertRowid)},success:true};}};}};
const context=vm.createContext({crypto:webcrypto,Date,console});
async function synthetic(exports){const mod=new vm.SyntheticModule(Object.keys(exports),function(){for(const [key,value]of Object.entries(exports))this.setExport(key,value);},{context});await mod.link(()=>{});await mod.evaluate();return mod;}
async function module(file,imports){const mod=new vm.SourceTextModule(stripTypeScriptTypes(fs.readFileSync(path.join(root,file),"utf8")),{context});await mod.link(name=>{assert(imports[name],name);return imports[name];});await mod.evaluate();return mod;}
const schema=await module("db/schema.ts",{"drizzle-orm/sqlite-core":await synthetic(sqlite)});
const db=drizzle(adapter,{schema:schema.namespace});
const store=await module("lib/exit-ticket-store.ts",{"server-only":await synthetic({}),"drizzle-orm":await synthetic(orm),"@/db":await synthetic({getDb:()=>db}),"@/db/schema":schema,"./exit-ticket-policy.mjs":await synthetic(policy)});
const {saveOwnSubmission,getOwnSubmission,listSubmissions,exportSubmissions}=store.namespace;
const input={studentName:"SQLite check",studentId:"001",answer:"Evidence",uncertainty:"None",revision:0};
const checks=[];async function check(name,run){await run();checks.push(name);}
await check("Conditional create and revision update operate through real SQLite",async()=>{
  const first=await saveOwnSubmission("session-a",1,"Question?",input);assert.equal(first.revision,1);
  assert.equal(await saveOwnSubmission("session-a",1,"Question?",input),null);
  const second=await saveOwnSubmission("session-a",1,"Question?",{...input,revision:1,answer:"Edited"});assert.equal(second.revision,2);assert.equal(second.id,first.id);
  assert.equal(await saveOwnSubmission("session-a",1,"Question?",{...input,revision:1}),null);
  assert.equal((await getOwnSubmission("session-a",1)).answer,"Edited");assert.equal(await getOwnSubmission("session-b",1),null);
});
await check("The 2027 edition can hold a separate response from the same browser and class", async () => {
  const ticket = await saveOwnSubmission("session-a", 1, "Lab prompt", { ...input, answer: "2027 evidence" }, "2027");
  assert.equal(ticket.revision, 1);
  assert.equal((await getOwnSubmission("session-a", 1, "2027")).answer, "2027 evidence");
  assert.equal((await getOwnSubmission("session-a", 1)).answer, "Edited");
  assert.equal((await listSubmissions({ lesson: null, search: "", page: 1, edition: "2027" })).total, 1);
  assert.equal((await exportSubmissions({ lesson: 1, search: "", edition: "2027" }))[0].question, "Lab prompt");
});
await check("Normal export and filtered aggregate query return the expected row",async()=>{
  const rows=await exportSubmissions({lesson:1,search:"SQLite"});assert.equal(rows.length,1);assert.equal(rows[0].answer,"Edited");
  assert.equal((await exportSubmissions({lesson:2,search:"SQLite"})).length,0);
});
await check("Literal wildcard search is applied consistently in export and listing",async()=>{
  assert.equal((await exportSubmissions({lesson:null,search:"SQLite%"})).length,0);
  assert.equal((await listSubmissions({lesson:null,search:"SQLite%",page:1})).total,0);
});
await check("Byte preflight rejects large answer batches before loading rows",async()=>{
  const insert=database.prepare("INSERT INTO exit_tickets (id,user_id,student_name,student_id,lesson_number,question,answer,uncertainty,created_at,updated_at,revision) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
  for(let n=0;n<180;n++)insert.run(`large-${n}`,`large-session-${n}`,"Large export","large",2,"Question?","x".repeat(5000),"x".repeat(2000),"2026-10-25T00:00:00.000Z","2026-10-25T00:00:00.000Z",1);
  assert.equal(await exportSubmissions({lesson:2,search:"Large export"}),null);
  const small=await exportSubmissions({lesson:1,search:"SQLite"});assert.equal(small.length,1);
});
await check("Row cap rejects more than 2000 small responses",async()=>{
  const insert=database.prepare("INSERT INTO exit_tickets (id,user_id,student_name,student_id,lesson_number,question,answer,uncertainty,created_at,updated_at,revision) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
  for(let n=0;n<2001;n++)insert.run(`many-${n}`,`many-session-${n}`,"Many export","many",3,"Q","A","N","2026-10-25T00:00:00.000Z","2026-10-25T00:00:00.000Z",1);
  assert.equal(await exportSubmissions({lesson:3,search:"Many export"}),null);
});
database.close();
console.log(JSON.stringify({status:"passed",checkCount:checks.length,checks},null,2));
