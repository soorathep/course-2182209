/** Route behavior with controlled identity/storage seams. Live D1 and hosted dispatch need integration checks. */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
import assert from "node:assert/strict";
const root = path.resolve(process.argv[2] || ".");
const existing = path.resolve(process.argv[3] || root);
const lessons = JSON.parse(fs.readFileSync(path.join(existing, "content/course-data.json"), "utf8"));
const policy = await import(pathToFileURL(path.join(root, "lib/exit-ticket-policy.mjs")));
const { privateHeaders, authorizeInstructor } = await import(pathToFileURL(path.join(existing, "lib/instructor-policy.mjs")));
let identity = null, session = null, calls = [], failStorage = false, conflict = false, oversizedExport = false;
const teacher = "instructor@example.test";
const submitted = { id: "record-1", studentName: "Test Student", studentId: "1234567890", answer: "Two electrons", uncertainty: "None", submittedAt: "2026-10-25T00:00:00.000Z", updatedAt: "2026-10-25T00:00:00.000Z", revision: 1 };
const store = {
  async getOwnSubmission(...args) { calls.push(["read", ...args]); if (failStorage) throw Error("sensitive SQL error"); return submitted; },
  async saveOwnSubmission(...args) { calls.push(["save", ...args]); if (failStorage) throw Error("sensitive SQL error"); return conflict ? null : submitted; },
  async listSubmissions(...args) { calls.push(["list", ...args]); if (failStorage) throw Error("sensitive SQL error"); return { counts: [], total: 1, page: 1, pageSize: 25, totalPages: 1, submissions: [{ ...submitted, lessonNumber: 1, question: "Why?" }] }; },
  async exportSubmissions(...args) { calls.push(["export", ...args]); if (failStorage) throw Error("sensitive SQL error"); return oversizedExport ? null : [{ ...submitted, lessonNumber: 1, question: "Why?" }]; },
};
const context = vm.createContext({ Response, Request, Headers, URL, console });
async function synthetic(exports) {
  const result = new vm.SyntheticModule(Object.keys(exports), function() { for (const [key,value] of Object.entries(exports)) this.setExport(key,value); }, { context });
  await result.link(() => {}); await result.evaluate(); return result;
}
const edition = await import(pathToFileURL(path.join(root, "lib/exit-ticket-edition.ts")));
const imports = new Map([
  ["@/lib/exit-ticket-edition", await synthetic(edition)],
  ["@/lib/exit-ticket-session", await synthetic({ getExitTicketSession: async () => session, ensureExitTicketSession: async () => { calls.push(["session"]); return {session:{id:"browser-a"},cookie:"sce_exit_ticket_local=test; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000"}; } })],
  ["@/content/course-data.json", await synthetic({ default: lessons })],
  ["@/lib/instructor-access", await synthetic({ privateJson: (value,status=200) => Response.json(value,{status,headers:privateHeaders}), privateHeaders, instructorAccess: async () => ({ user: identity, ...authorizeInstructor(identity,teacher) }) })],
  ["@/lib/exit-ticket-store", await synthetic(store)],
  ["@/lib/exit-ticket-policy.mjs", await synthetic(policy)],
]);
async function route(file) {
  const result = new vm.SourceTextModule(stripTypeScriptTypes(fs.readFileSync(path.join(root,file),"utf8")), { context, identifier:file });
  await result.link(name => { assert(imports.has(name),name); return imports.get(name); }); await result.evaluate(); return result.namespace;
}
const student = await route("app/api/exit-tickets/[number]/route.ts");
const sessionRoute = await route("app/api/exit-tickets/session/route.ts");
const instructor = await route("app/api/instructor/exit-tickets/route.ts");
const exportRoute = await route("app/api/instructor/exit-tickets/export/route.ts");
const params = number => ({ params:Promise.resolve({number:String(number)}) });
const req = (body = { studentName:"Test Student",studentId:"1234567890",answer:"Two electrons",uncertainty:"None",revision:0 }, headers={}) => new Request("https://course.test/api/exit-tickets/1",{ method:"POST", headers:{ origin:"https://course.test","content-type":"application/json",...headers },body:typeof body==="string"?body:JSON.stringify(body) });
const checks=[];
async function check(name,run){calls=[];await run();checks.push(name);}
for(const method of ["GET","POST"]) await check(`Missing browser session ${method} denied before reading response storage`,async()=>{
  identity=null;session=null;const response=await student[method](req(),params(1));assert.equal(response.status,401);assert.equal(calls.length,0);assert.match(response.headers.get("cache-control"),/no-store/);const body=await response.json();assert.equal(body.error,"session_required");assert.equal("signInUrl" in body,false);
});
for(const method of ["GET","POST"]) for(const number of [0,15,"01"]) await check(`${method} invalid class ${number} denied before storage`,async()=>{
  identity=null;session={id:"browser-a"};const response=await student[method](req(),params(number));assert.equal(response.status,404);assert.equal(calls.length,0);
});
await check("Browser session reads only its owned response",async()=>{
 identity=null;session={id:"browser-a"};const response=await student.GET(new Request("https://course.test/api/exit-tickets/1?userId=student-b"),params(1));assert.equal(response.status,200);assert.deepEqual(calls,[["read","browser-a",1,"classic"]]);assert.equal("user" in (await response.json()),false);
});
await check("Browser session writes owned response and server question",async()=>{
 const response=await student.POST(req(),params(1));assert.equal(response.status,200);assert.equal(calls[0][0],"save");assert.equal(calls[0][1],"browser-a");assert.equal(calls[0][2],1);assert.equal(calls[0][3],lessons[0].exit_question);assert.equal(calls[0][4].revision,0);assert.equal((await response.json()).saved,true);
});
await check("Cross-origin request rejected before write",async()=>{const response=await student.POST(req(undefined,{origin:"https://evil.test"}),params(1));assert.equal(response.status,403);assert.equal(calls.length,0);});
await check("Malformed JSON rejected before write",async()=>{const response=await student.POST(req("{bad"),params(1));assert.equal(response.status,400);assert.equal(calls.length,0);});
await check("Body owner injection rejected before write",async()=>{const response=await student.POST(req({studentName:"A",studentId:"1",answer:"A",uncertainty:"None",revision:0,userId:"student-b"}),params(1));assert.equal(response.status,400);assert.equal(calls.length,0);});
await check("Concurrent update produces conflict rather than success",async()=>{conflict=true;const response=await student.POST(req(),params(1));assert.equal(response.status,409);assert.equal((await response.json()).error,"revision_conflict");conflict=false;});
for(const method of ["GET","POST"]) await check(`Storage failure in student ${method} has no database details`,async()=>{failStorage=true;const response=await student[method](req(),params(1));assert.equal(response.status,503);assert(! (await response.text()).includes("SQL"));failStorage=false;});
for(const [name,handler] of [["list",instructor],["export",exportRoute]]) {
 for(const [who,user,status] of [["anonymous",null,401],["student",{userId:"student-a",email:"a@example.test"},403]]) await check(`Instructor ${name}: ${who} denied before storage`,async()=>{identity=user;const response=await handler.GET(new Request("https://course.test/api/instructor/exit-tickets"));assert.equal(response.status,status);assert.equal(calls.length,0);assert.match(response.headers.get("cache-control"),/no-store/);});
 await check(`Instructor ${name}: invalid filter rejected`,async()=>{identity={userId:"teacher",email:teacher};const response=await handler.GET(new Request("https://course.test/api/instructor/exit-tickets?lesson=15"));assert.equal(response.status,400);assert.equal(calls.length,0);});
 await check(`Instructor ${name}: authorized filter reaches storage`,async()=>{identity={userId:"teacher",email:teacher};const response=await handler.GET(new Request("https://course.test/api/instructor/exit-tickets?lesson=11&search=Student&page=2"));assert.equal(response.status,200);assert.equal(calls[0][1].lesson,11);assert.equal(calls[0][1].search,"Student");assert.match(response.headers.get("cache-control"),/no-store/);});
 await check(`Instructor ${name}: database outage returns safe message`,async()=>{failStorage=true;const response=await handler.GET(new Request("https://course.test/api/instructor/exit-tickets"));assert.equal(response.status,503);assert(!(await response.text()).includes("SQL"));failStorage=false;});
}
await check("Oversized export fails explicitly without truncated CSV",async()=>{oversizedExport=true;const response=await exportRoute.GET(new Request("https://course.test/api/instructor/exit-tickets/export"));assert.equal(response.status,413);assert.equal((await response.json()).error,"export_too_large");oversizedExport=false;});
await check("CSV has attachment MIME and no shared cache",async()=>{const response=await exportRoute.GET(new Request("https://course.test/api/instructor/exit-tickets/export?lesson=11"));assert.match(response.headers.get("content-type"),/^text\/csv/);assert.equal(response.headers.get("content-disposition"),'attachment; filename="exit-tickets-class-11.csv"');assert.equal(response.headers.get("cdn-cache-control"),"no-store");});
await check("Session creation returns only readiness and HttpOnly cookie",async()=>{const response=await sessionRoute.POST(req({}));assert.equal(response.status,200);assert.deepEqual(await response.json(),{ready:true});assert.match(response.headers.get("set-cookie"),/HttpOnly/);assert.deepEqual(calls,[["session"]]);});
await check("Session creation rejects unknown fields before storage",async()=>{const response=await sessionRoute.POST(req({studentId:"another-student"}));assert.equal(response.status,400);assert.equal(calls.length,0);});
await check("Session creation rejects cross-origin requests before storage",async()=>{const response=await sessionRoute.POST(req({}, {origin:"https://evil.test"}));assert.equal(response.status,403);assert.equal(calls.length,0);});

const pages = await route("app/api/pages-exit-tickets/[number]/route.ts");
const pagesOrigin = "https://soorathep.github.io";
const pagesBody = {
  studentName: submitted.studentName, studentId: submitted.studentId, answer: submitted.answer,
  uncertainty: submitted.uncertainty, revision: 0, ticketKey: "1b4a3aba-e887-4141-a0c8-ea11c2fe6156",
};
const sendPage = (number, fields = {}, origin = pagesOrigin) => pages.POST(
  req({ ...pagesBody, question: edition.course2027ExitQuestion(number), ...fields }, { origin }), params(number)
);
await check("Pages allows only the course origin and a write-only ticket route", async () => {
  assert.equal(pages.GET, undefined);
  assert.equal(pages.OPTIONS(req({}, { origin: pagesOrigin })).status, 204);
  assert.equal(pages.OPTIONS(req()).status, 403);
  assert.equal((await sendPage(1, {}, "https://example.test")).status, 403);
  assert.equal((await sendPage(1, { question: "Altered" })).status, 409);
  assert.equal((await sendPage(1, { ticketKey: "12345" })).status, 400);
  assert.equal((await sendPage(1, { studentName: " " })).status, 400);
  assert.equal((await sendPage(1, { pace: "Too fast" })).status, 400);
  assert.equal((await sendPage(15)).status, 404);
  assert.equal(calls.length, 0);
});
for (let lesson = 1; lesson <= 14; lesson++) {
  await check("Pages saves the right class question and returns only a receipt for Class " + lesson, async () => {
    const response = await sendPage(lesson);
    assert.equal(response.headers.get("access-control-allow-origin"), pagesOrigin);
    assert.equal(response.headers.has("set-cookie"), false);
    assert.deepEqual(await response.json(), { saved: true, revision: 1 });
    assert.equal(calls[0][1], "pages:" + pagesBody.ticketKey);
    assert.equal(calls[0][2], lesson);
    assert.equal(calls[0][3], edition.course2027ExitQuestion(lesson));
    assert.equal(calls[0][5], "2027");
  });
}
await check("Identical Pages retry gets a receipt and conflicting edits are rejected", async () => {
  conflict = true;
  assert.equal((await sendPage(1)).status, 200);
  assert.equal((await sendPage(1, { answer: "Different" })).status, 409);
  conflict = false;
});
console.log(JSON.stringify({status:"passed",checkCount:checks.length,checks,limits:["Storage responses and authenticated identity are controlled seams, not actual D1 or hosted dispatch.","Run local D1 integration for unique records, revision conflicts, filtering, pagination, and persistence."]},null,2));
