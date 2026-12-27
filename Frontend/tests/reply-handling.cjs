// Run with Vite on 5173. All API calls are intercepted and no messages are sent.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({channel:"chrome", headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1460,height:920}});
    page.setDefaultTimeout(5500);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const application = {id:"a",name:"ABC"};
    let aiApproved = true;
    const timeout = {key:"timeout",label:"No reply in 30 min",to:"fallback"};
    const flow = {id:"test",name:"Test replies",connection_id:"c",draft_revision:1,draft_graph:{nodes:[
      {id:"t",type:"trigger",title:"Start",config:{enabled:true,connectionId:"c",match:"contains",keywords:["hi"]},
        branches:[{key:"match",label:"Keyword matched",to:"menu"}]},
      {id:"menu",type:"choices",title:"Pick service",config:{saveTo:"selection",question:"Which service?",numberedFallback:true,
        options:[{id:"one",label:"Pricing",to:"ask"}]},branches:[timeout]},
      {id:"ask",type:"ask",title:"Order number",config:{saveTo:"order",question:"Order?",answerType:"number",
        retryMessage:"Use digits",timeoutMinutes:12},branches:[{key:"valid",label:"Reply received",to:"fallback"},timeout]},
      {id:"fallback",type:"end",title:"Common fallback",config:{},branches:[]}
    ]}};
    const saved = id => flow.draft_graph.nodes.find(n => n.id===id);
    await page.route("**/api/**", route => {
      const req = route.request(), url=req.url();
      let json = [];
      if(url.endsWith("/auth/me")) json={id:"u",display_name:"Tester",workspaces:[{id:"w",name:"ABC",applications:[application]}]};
      if(url.endsWith("/workspace")) json={application,tenant_id:"w",ai_intent:aiApproved,flows:[flow],actions:[],connections:[
        {id:"c",channel:"instagram",provider:"meta",steps:["choices","ask","message","end"],choices:"fallback",connected:true,content:{text:"native"}}]};
      if(url.endsWith("/draft")) {
        flow.draft_graph.nodes=req.postDataJSON().nodes;
        flow.draft_revision++;
        json=flow;
      }
      return route.fulfill({json});
    });
    const panel = page.getByRole("tabpanel",{name:"Edit step"});
    const advanced = panel.locator("details");
    const selectNode = name => page.locator("article").filter({hasText:name}).first().click();
    const toggle = () => advanced.locator("summary").click();
    const mode = panel.getByLabel("When a reply is invalid");
    const delay = panel.getByLabel("Wait for a reply in minutes");
    const savedLabel = () => page.getByText("Saved",{exact:true}).first().waitFor();
    async function chooseFallback() {
      await advanced.locator("button[role=combobox]").click();
      await page.getByRole("option",{name:/Common fallback/}).click();
      await savedLabel();
    }
    await page.goto("http://localhost:5173/automations/test");
    await selectNode("Pick service");
    const aliases = panel.getByLabel("Aliases for option 1");
    const sample = panel.getByLabel("Test a reply locally");
    const ai = panel.getByRole("switch",{name:"Recognise choices with AI"});
    assert.equal(await ai.isChecked(),false);
    await aliases.fill("cost, rates");
    await sample.fill("RATES");
    await panel.getByText("Matched by alias → Pricing").waitFor();
    await sample.fill("PRICING");
    await panel.getByText("Matched by label → Pricing").waitFor();
    await sample.fill("How much?");
    await panel.getByText(/No match. Invalid reply/).waitFor();
    await ai.click();
    await panel.getByText(/A live reply would try AI/).waitFor();
    await savedLabel();
    assert.equal(saved("menu").config.aiIntent,true);
    assert.equal(await advanced.getAttribute("open"),null);
    await toggle();
    assert.equal(await delay.inputValue(),"30");
    assert.equal(await mode.inputValue(),"repeat");
    await delay.fill("0");
    await panel.getByRole("alert").waitFor();
    await delay.fill("5");
    await panel.getByLabel("Retry message").fill("Reply with a number");
    await panel.getByRole("switch",{name:"Limit invalid replies"}).click();
    await panel.getByText("Connect the retry limit reached branch.").waitFor();
    await chooseFallback();
    assert.equal(saved("menu").config.maxInvalidReplies,3);
    assert.equal(saved("menu").branches.find(b=>b.key==="retry_limit").to,"fallback");
    assert.equal(saved("menu").branches.find(b=>b.key==="timeout").label,"No reply in 5 min");
    const menu = page.locator("summary").filter({hasText:"Add step"});
    await menu.click();
    assert.match(await page.locator("details[open] select").first().textContent(),/Retry limit reached/);
    await page.keyboard.press("Escape");
    await selectNode("Order number");
    await toggle();
    assert.equal(await delay.inputValue(),"12");
    assert.equal(await panel.getByLabel("Retry message").inputValue(),"Use digits");
    await mode.selectOption("branch");
    await chooseFallback();
    assert.equal(saved("ask").branches.find(b=>b.key==="invalid").to,"fallback");
    await page.reload();
    await selectNode("Pick service");
    assert.equal(await aliases.inputValue(),"cost, rates");
    assert.equal(await ai.isChecked(),true);
    await ai.click();
    await panel.getByRole("switch",{name:"Match option labels"}).click();
    await sample.fill("Pricing");
    await panel.getByText(/No match. Invalid reply/).waitFor();
    await sample.fill("1");
    await panel.getByText("Matched by number → Pricing").waitFor();
    await aliases.fill("2");
    await panel.getByRole("alert").filter({hasText:"Numbers are reserved"}).waitFor();
    await aliases.fill("cost, rates");
    await toggle();
    assert.equal(await delay.inputValue(),"5");
    await mode.selectOption("message");
    await panel.getByLabel("Retry message").fill("");
    await panel.getByRole("alert").waitFor();
    await panel.getByLabel("Retry message").fill("Try 1");
    await panel.getByRole("switch",{name:"Limit invalid replies"}).click();
    await savedLabel();
    assert.deepEqual(saved("menu").branches.map(b=>b.key),["timeout"]);
    assert.equal(saved("menu").config.maxInvalidReplies,undefined);
    aiApproved=false;
    await page.reload();
    await selectNode("Pick service");
    assert.equal(await ai.isDisabled(),true);
    assert.equal(await panel.getByRole("switch",{name:"Match option labels"}).isChecked(),false);
    await page.setViewportSize({width:390,height:844});
    const mobile = page.getByRole("tabpanel",{name:"Edit",exact:true});
    await page.getByRole("tab",{name:"Edit",exact:true}).click();
    await mobile.getByLabel("Test a reply locally").fill("rates");
    await mobile.getByText("Matched by alias → Pricing").waitFor();
    await page.getByRole("tab",{name:"Steps"}).click();
    await page.getByRole("tabpanel",{name:"Steps"}).getByText("Order number",{exact:true}).first().click();
    await mobile.locator("summary").click();
    assert.equal(await mobile.getByLabel("When a reply is invalid").inputValue(),"branch");
    assert(await mobile.locator("details").evaluate(el => el.scrollWidth <= el.clientWidth+1));
    assert.deepEqual(errors,[]);
    console.log("Both reply editors passed desktop, reload, shared destinations and mobile checks.");
  } finally { await browser.close(); }
})().catch(e=>{console.error(e); process.exitCode=1;});
