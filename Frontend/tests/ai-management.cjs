// Run against local Vite with playwright-core. All API requests stay in this fixture.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({channel:"chrome",headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1500,height:920}});
    page.setDefaultTimeout(12000);
    page.on("pageerror",e=>console.error(e.message));
    page.on("dialog",d=>d.accept());
    const application = {id:"a",name:"Test"};
    const data = {versions:[],binding:{revision:0,version_id:null},approvals:[],channels:[],history:[],
      workspaces:[{id:"w",name:"Test",used:0,tokens:0}],worker:true,
      presets:{nvidia:{label:"NVIDIA",model:"nemotron",credential:"NVIDIA_API_KEY",url:"https://integrate.api.nvidia.com/v1"}}};
    let admin=true, passed=false;
    const node = {id:"t",type:"trigger",title:"A customer sends a message",config:{enabled:true,priority:1,
      connectionId:"c",match:"contains",keywords:["hi"]},branches:[{key:"match",label:"Keyword matched",to:null}]};
    const flow={id:"test",name:"Test",connection_id:"c",draft_revision:1,draft_graph:{nodes:[node]}};
    await page.route("**/api/**",route=>{
      const req=route.request(), path=new URL(req.url()).pathname.slice(4);
      let json=[];
      if(path==="/auth/me")json={id:"u",display_name:"Tester",is_platform_admin:admin,workspaces:[{id:"w",name:"Test",applications:[application]}]};
      if(path.endsWith("/workspace"))json={application,tenant_id:"w",ai_intent:data.approvals[0]?.enabled && !!data.binding.version_id,
        flows:[flow],actions:[],connections:[{id:"c",channel:"instagram",provider:"instagrapi",steps:["message","end"],connected:true,content:{text:"native"}}]};
      if(path.endsWith("/draft")){flow.draft_graph.nodes=req.postDataJSON().nodes;flow.draft_revision++;json=flow;}
      if(path==="/platform/ai")json=data;
      if(path==="/platform/ai/connections"){
        const {api_key,...config}=req.postDataJSON();
        assert.equal(api_key,"fake-test-key");
        json={...config,id:"v",revision:1,has_key:true,stored_key:true};data.versions.push(json);
      }
      if(path.endsWith("/v/test")){
        json={status:passed?"passed":"authentication_failed",elapsed_ms:2};
        Object.assign(data.versions[0],{ready:passed,test_status:json.status});
      }
      if(path.endsWith("/binding"))data.binding={...req.postDataJSON(),revision:data.binding.revision+1};
      if(path.endsWith("/workspaces/w"))data.approvals=[{workspace_id:"w",...req.postDataJSON(),revision:1}];
      return route.fulfill({json});
    });
    const origin="http://localhost:5173";
    const button=name=>page.getByRole("button",{name,exact:true});
    await page.goto(origin+"/");
    await page.getByText("AI Management",{exact:true}).click();
    await button("Add AI connection").click();
    const apiKey=page.locator('input[name="api_key"]');
    assert.equal(await apiKey.getAttribute("type"),"password");
    await apiKey.fill("fake-test-key");
    await button("Save connection").click();
    await button("Test connection").click();
    await page.getByText("authentication failed",{exact:true}).waitFor();
    assert(await button("Use for intent").isDisabled());
    passed=true;
    await button("Test connection").click();
    await button("Use for intent").click();
    await button("Allow access").click();
    await button("Revoke access").waitFor();
    await page.goto(origin+"/automations/test");
    const toggle=page.getByRole("switch",{name:"Recognise intent with AI"});
    await toggle.click();
    await page.getByLabel("Intent name",{exact:true}).fill("Pickup");
    await page.getByLabel("Intent description").fill("Request collection");
    await page.getByLabel("Intent examples").fill("Collect my laundry");
    await page.goto(origin+"/platform/ai");
    await button("Turn off").click();
    await button("Use for intent").waitFor();
    assert.equal(data.binding.version_id,null);
    admin=false;
    await page.goto(origin+"/automations/test");
    await toggle.waitFor({state:"attached"});
    assert.equal(await page.getByText("AI Management",{exact:true}).count(),0);
    console.log("AI Management and trigger controls passed");
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
