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
    const demo = {key:"demo_crm",fixture:true,name:"Demo - Update sample CRM",readOnly:false};
    const live = {key:"lookup",fixture:false,name:"Lookup city",readOnly:true,inputs:["city"],outputs:{found:"boolean"}};
    let actions=[demo];
    await page.route("**/api/**",route=>{
      const path=new URL(route.request().url()).pathname.slice(4);
      let json=[];
      if(path==="/auth/me")json={id:"u",display_name:"Tester",workspaces:[{id:"w",name:"Test",applications:[application]}]};
      if(path.endsWith("/workspace"))json={application,tenant_id:"w",flows:[],actions,connections:[]};
      if(path.endsWith("/disable/fixtures"))json=actions=[];
      if(path.endsWith("/enable/fixtures"))json=actions=[demo];
      if(path.endsWith("/enable/registered"))json=actions=[demo,live];
      if(path.endsWith("/disable/registered"))json=actions=[demo];
      return route.fulfill({json});
    });
    const button=name=>page.getByRole("button",{name,exact:true});
    await page.goto("http://localhost:5173/automations");
    await page.getByRole("heading",{name:"Automations"}).waitFor();
    assert.equal(await page.locator("summary").filter({hasText:"Business actions"}).count(),0);
    await page.locator("nav a[href='/actions']").click();
    await page.waitForURL("**/actions");
    await button("Disable demo actions").click();
    await button("Enable demo actions").click();
    await button("Load registered actions").click();
    await button("Done").click();
    await button("Manage registered actions").click();
    await page.getByText("Inputs",{exact:false}).waitFor();
    await button("Disable Lookup city").click();
    await page.getByText("Registered actions (0)").waitFor();
    await page.setViewportSize({width:390,height:820});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    console.log("Business Actions navigation and controls passed");
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
