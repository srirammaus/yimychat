import assert from "node:assert/strict";
import { createRun, submitInput, simulateTimeout } from "../src/lib/yimy/engine.js";
import { withReplyBranches, replyIssue } from "../src/lib/yimy/replyHandling.js";
import { localChoice, recognitionIssue } from "../src/lib/yimy/choiceRecognition.js";

const options = [{id:"x",label:"Option A",aliases:["rates","the cost"]},{id:"y",label:"Booking"}];
const cfg = {options,aiIntent:true};
for (const word of ["1", "OptionA", "option a", "RATES", "TheCost"])
  assert.equal(localChoice(cfg,options,word).option.id,"x");
assert.equal(localChoice(cfg,options,"3").tryAI,undefined);
assert.equal(localChoice(cfg,options,"rate").tryAI,true);
assert.equal(localChoice({...cfg,matchAliases:false},options,"rates").option,undefined);
assert.equal(localChoice({...cfg,matchLabels:false},options,"Booking").option,undefined);
assert.match(recognitionIssue(cfg,false),/workspace AI/);
assert.equal(recognitionIssue(cfg,true),"");
options[1].aliases=["RATES"];
assert.match(recognitionIssue(cfg,true),/share/);
assert.equal(localChoice(cfg,options,"rates").tryAI,false);

for (const type of ["choices", "ask"]) {
  const node = withReplyBranches({
    id:"q", type, title:"Question",
    config:{question:"Choose", saveTo:"selection", answerType:"number", timeoutMinutes:4,
      options:[{id:"one",label:"First",to:"ok"}], invalidReplyMode:"message", retryMessage:"Try 1", maxInvalidReplies:2},
    branches:[{key:"valid",to:"ok"},{key:"timeout",to:"expired",label:"No reply in 30 min"}],
  });
  assert.equal(node.branches.find(b=>b.key==="timeout").label,"No reply in 4 min");
  assert.match(replyIssue(node),/Connect/);
  node.branches.find(b=>b.key==="retry_limit").to="help";
  assert.equal(replyIssue(node),"");
  const flow = {nodes:[
    {id:"start", type:"trigger", config:{keywords:["hi"]}, branches:[{key:"match",to:"q"}]},
    node,
    ...["ok","expired","help"].map(id=>({id,type:"end",title:id,config:{outcome:id}})),
  ]};
  const first = submitInput(createRun(flow,{},"hi"),flow,"bad");
  if (type === "choices") {
    node.config.options[0].aliases = ["one please"];
    for (const reply of ["first","OnePlease"]) {
      const result = submitInput(createRun(flow,{},"hi"),flow,reply);
      assert.equal(result.variables.selection,"one");
    }
  }
  assert.equal(first.messages.at(-1).text,"Try 1");
  assert.equal(first.variables.selection,undefined);
  assert.match(submitInput(first,flow,"bad").messages.at(-1).text,/help/);
  assert.match(submitInput(first,flow,"1").messages.at(-1).text,/ok/);
  assert.match(simulateTimeout(first,flow).messages.at(-1).text,/expired/);
  const immediate = withReplyBranches(node,{invalidReplyMode:"branch"});
  assert.equal(immediate.config.maxInvalidReplies,undefined);
  assert.equal(immediate.branches.some(b=>b.key==="retry_limit"),false);
  immediate.branches.find(b=>b.key==="invalid").to="help";
  flow.nodes[1]=immediate;
  assert.match(submitInput(createRun(flow,{},"hi"),flow,"bad").messages.at(-1).text,/help/);
}
console.log("Choice and question retry simulations passed.");
