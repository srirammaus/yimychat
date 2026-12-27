const {chromium}=require("playwright-core");
(async()=>{
 const b=await chromium.launch({channel:"chrome",headless:true});
 try{for(const channel of ["whatsapp","instagram"]){
 const p=await b.newPage({viewport:{width:1500,height:920}});p.setDefaultTimeout(3500);
 p.on("pageerror",e=>console.log(e.message));
 const application={id:"a",name:"ABC"};
 const flow={id:"test",name:"Test",connection_id:"c",draft_revision:1,draft_graph:{nodes:[{id:"t",type:"trigger",title:"A customer sends a message",config:{enabled:true,priority:1,connectionId:"c",match:"contains",keywords:["hi"]},branches:[{key:"match",label:"Keyword matched",to:"m"}]},{id:"m",type:"message",title:"New message",config:{blocks:[{id:"b",kind:"text",text:""}]},branches:[{key:"next",label:"Then",to:null}]}]}};
 await p.route("**/api/**",r=>{
 let url=r.request().url(),json=[];
 if(url.endsWith("/auth/me"))json={id:"u",display_name:"Tester",workspaces:[{id:"w",name:"ABC",applications:[application]}]};
 if(url.endsWith("/workspace"))json={application,tenant_id:"w",flows:[flow],actions:["coverage","slots"].map(key=>({key,name:key,readOnly:true,status:"configured",fixture:true,inputs:["city"],outputs:{available:"boolean"}})),connections:[{id:"c",channel,provider:channel==="instagram"?"instagrapi":"waha",steps:["message","end","action","fork","join","background"],connected:true,content:{text:"native"}}]};
 if(url.endsWith("/draft")){flow.draft_graph.nodes=r.request().postDataJSON().nodes;flow.draft_revision++;json=flow;}
 return r.fulfill({json})});
 await p.goto("http://localhost:5173/automations/test");
 const menu=p.locator("summary").filter({hasText:"Add step"});
 await menu.click();await p.getByPlaceholder("Find a step").click();
 if(await p.locator("details[open]").count())throw Error("outside failed");
 await menu.click();await p.keyboard.press("Escape");
 if(await p.locator("details[open]").count())throw Error("escape failed");
 await menu.click();await p.getByText("Parallel / Fork",{exact:true}).first().click();
 await p.getByLabel("Number of lanes").last().selectOption("3");
 await p.waitForTimeout(350);
 const nodes=flow.draft_graph.nodes;
 const join=nodes.find(n=>n.type==="join");
 if(nodes.length!==7||join.branches[0].to!=="m"||nodes.filter(n=>n.type==="action").length!==3)throw Error("wrong lane count");
 await p.keyboard.press("Control+z");await p.waitForTimeout(350);
 if(flow.draft_graph.nodes.length!==6)throw Error("undo");
 await p.getByRole("tab",{name:"Preview",exact:true}).click();
 await p.getByText("Preview only.",{exact:false}).waitFor();
 await p.getByRole("tab",{name:"Edit step"}).click();
 await p.locator("article").filter({hasText:"coverage"}).first().click();
 await p.getByLabel("Operation",{exact:true}).last().selectOption("slots");
 await p.setViewportSize({width:390,height:820});await p.getByRole("tab",{name:"Steps"}).click();
 await p.getByRole("tabpanel",{name:"Steps"}).getByText("Join / Merge",{exact:true}).first().waitFor();
 console.log(channel,"builder passed");await p.close();
 }}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
