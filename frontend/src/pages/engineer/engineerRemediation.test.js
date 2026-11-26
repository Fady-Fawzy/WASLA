// These regressions protect engineer operations, stock balances and historical reports.
import test from "node:test";
import assert from "node:assert/strict";
import { createEngineerDemo } from "./demoData.js";
import { engineerView, updateEngineerDemo } from "./engineerState.js";
import { auditDemoReferences, createDemoWorkspace } from "../../services/demoWorkspace.js";

const run = (s, actor, action, values = {}, id) => updateEngineerDemo(s, actor, {action, values, id});
function unchanged(s, fn) {
  const before = structuredClone(s);
  assert.throws(fn);
  assert.deepEqual(s, before);
}
for (const [projectId, actor] of [["PR-103","ENG-01"],["PR-104","ENG-02"],["PR-101","ENG-02"]]) {
  for (const action of ["submitInspectionReport","requestInspectionReschedule"]) {
    test(action + " rejects restricted inspection " + projectId, () => {
      const s = createEngineerDemo();
      s.inspections[0] = {...s.inspections[0], projectId, engineer: actor === "ENG-01" ? "Omar Sami" : "Lina Ali"};
      unchanged(s, () => run(s, actor, action, {result:"Suitable", summary:"Checked", requestedDate:"2026-12-10"}, "SI-014"));
      const v = engineerView(s, actor);
      assert.equal(v.assignedProjects.filter(p => p.status === "In progress").length,1);
    });
  }
}
test("assigned preliminary inspections work while broken project references fail", () => {
  const s=createEngineerDemo();
  s.inspections[0].projectId=null;
  assert.equal(run(s,"ENG-01","submitInspectionReport",{result:"Suitable",summary:"Checked"},"SI-014").inspections[0].status,"Completed");
  s.inspections[0].projectId="missing";
  unchanged(s,()=>run(s,"ENG-01","requestInspectionReschedule",{requestedDate:"2026-12-10"},"SI-014"));
});
test("pending declarations and confirmed surplus protect ordinary stock", () => {
  let s=createEngineerDemo();
  s=run(s,"ENG-01","declareSurplus",{project:"PR-101",code:"ST-016",qty:6});
  unchanged(s,()=>run(s,"ENG-01","declareSurplus",{project:"PR-101",code:"ST-016",qty:1}));
  unchanged(s,()=>run(s,"ENG-01","logConsumption",{project:"PR-101",code:"ST-016",qty:1}));
  s.surplusDeclarations[0].status="Cancelled";
  assert.doesNotThrow(()=>run(s,"ENG-01","logConsumption",{project:"PR-101",code:"ST-016",qty:6}));
  s=createEngineerDemo();
  unchanged(s,()=>run(s,"ENG-02","logConsumption",{project:"PR-102",code:"ST-016",qty:14}));
  assert.equal(run(s,"ENG-02","logConsumption",{project:"PR-102",code:"ST-016",qty:13}).stocks[0].consumed,25);
});
test("invalid inventory fails explicitly without mutation", () => {
  for(const changes of [{allocated:NaN},{reserved:-1},{consumed:40},{surplus:22},{allocated:Infinity}]) {
    const s=createEngineerDemo();Object.assign(s.stocks[0],changes);
    unchanged(s,()=>run(s,"ENG-02","logConsumption",{project:"PR-102",code:"ST-016",qty:1}));
    assert.throws(()=>engineerView(s,"ENG-02"),/stock|inventory/i);
  }
});
test("report snapshots persist and invalid numeric values reject", () => {
  const s=createEngineerDemo(), fields={projectId:"PR-101",date:"2026-12-10",summary:"Checked",proposedCompletion:72,crewCount:0};
  const next=run(s,"ENG-01","submitProgressReport",fields);
  const later={...next,projects:next.projects.map(p=>p.id==="PR-101"?{...p,officialCompletion:80}:p)};
  assert.equal(engineerView(later,"ENG-01").progressReports[0].officialCompletionAtSubmission,64);
  assert.equal(next.progressReports[0].officialCompletionAtSubmission,64);
  assert.equal(next.progressReports[0].status,"Pending review");
  assert.equal(s.projects[0].officialCompletion,64);
  for(const key of ["crewCount","proposedCompletion"]) for(const value of [""," ",null,undefined,NaN,Infinity,-1]) {
    unchanged(s,()=>run(s,"ENG-01","submitProgressReport",{...fields,[key]:value}));
  }
  for(const extra of [{crewCount:1.5},{proposedCompletion:101},{date:"2026-02-30"}]) unchanged(s,()=>run(s,"ENG-01","submitProgressReport",{...fields,...extra}));
  assert.equal(run(s,"ENG-01","submitProgressReport",{...fields,proposedCompletion:"0",crewCount:"0"}).progressReports[0].proposedCompletion,0);
});
test("view records and nested directory and conversation objects are isolated", () => {
  const s=createEngineerDemo(), before=structuredClone(s);
  const v=engineerView(s,"ENG-01");for (const mutate of [()=>v.engineer.name="Changed",()=>v.crew[0].name="Changed",()=>v.assignedProjects[0].name="Changed",()=>v.conversations[0].unreadBy["Omar Sami"]=true,()=>v.notifications[0].title="Changed"]) assert.throws(mutate, TypeError);
  assert.deepEqual(s,before);
  assert.equal(engineerView(createEngineerDemo(),"ENG-01").engineer.name,"Omar Sami");
});
test("reference audit rejects broken transfers requests and notification scopes", () => {
  const a=createDemoWorkspace("admin"), c=createDemoWorkspace("client");
  for(const edit of [s=>s.incomingTransfers[0].from="missing",s=>s.incomingTransfers[0].request="missing",s=>s.incomingTransfers[0].code="CM-042",s=>s.notifications[0].recordId="missing",s=>s.materialRequests[0].code="missing",s=>s.notifications[0].engineerId="ENG-02"]) {
    const s=createEngineerDemo();edit(s);assert.ok(auditDemoReferences(a,c,s).length>0);
  }
});
test("missing ids fail and consumption notifications resolve to scoped stock", () => {
  const s=createEngineerDemo();
  unchanged(s,()=>run(s,"ENG-01","readConversation",{},"missing"));
  const next=run(s,"ENG-01","logConsumption",{project:"PR-101",code:"ST-016",qty:1});
  const n=next.notifications[0];
  assert.ok(engineerView(next,"ENG-01").stocks.some(r=>n.kind==="materials" && n.recordId===r.site+":"+r.code));
});

test("valid active inspection can reschedule then complete without mutating input", () => {
  const s=createEngineerDemo(), before=structuredClone(s);
  const rescheduled=run(s,"ENG-01","requestInspectionReschedule",{requestedDate:"2026-12-10"},"SI-014");
  assert.deepEqual(s,before);
  const next=run(rescheduled,"ENG-01","submitInspectionReport",{result:"Suitable",summary:"Checked"},"SI-014");
  assert.equal(next.inspections[0].status,"Completed");
  assert.equal(rescheduled.inspections[0].status,"Scheduled");
});
test("invalid pending surplus and negative protected balances reject at the state boundary", () => {
  for(const qty of [NaN,Infinity,-1,22]){
    const s=createEngineerDemo();
    s.surplusDeclarations.push({id:"BAD",project:"PR-102",code:"ST-016",qty,status:"Pending review"});
    unchanged(s,()=>run(s,"ENG-02","logConsumption",{project:"PR-102",code:"ST-016",qty:1}));
  }
});
test("missing and unauthorized record ids reject without state changes", () => {
  const s=createEngineerDemo();
  for(const [action,id] of [["updateTask","missing"],["submitInspectionReport","SI-017"],["requestInspectionReschedule","missing"],["message","MSG-016"],["notification","EN-104"]]){
    unchanged(s,()=>run(s,"ENG-01",action,{status:"Completed",result:"Suitable",summary:"Checked",requestedDate:"2026-12-10",text:"Checked"},id));
  }
});
