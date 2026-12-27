// Run against local Vite with playwright-core. No real registration or network calls.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({channel:"chrome",headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const errors = [];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("dialog",d=>d.accept());
    page.setDefaultTimeout(6000);
    const a = {id:"a",name:"Test",workspace:"Workspace"};
    const b = {id:"b",name:"Other",workspace:"Workspace"};
    const entries = [];
    let isAdmin = true;
    await page.route("**/api/**",route=>{
      const request = route.request();
      const path = new URL(request.url()).pathname.slice(4);
      let json = [];
      if(path==="/auth/me") json={id:"u",is_platform_admin:isAdmin,display_name:"Tester",workspaces:[{id:"w",name:"Workspace",applications:[a,b]}]};
      if(path.endsWith("/workspace")) json={application:a,tenant_id:"w",flows:[],actions:[],connections:[]};
      if(path==="/platform/action-registry") {
        if(request.method()==="GET") json={applications:[a,b],enabled:true,encryption_ready:true,entries};
        else {
          const {token,application_id,key,url,...spec} = request.postDataJSON();
          assert.equal(token,"fake-only");
          assert.equal(application_id,"a");
          assert.deepEqual(spec.outputs,{available:"boolean"});
          assert.deepEqual(spec.inputs,["city"]);
          entries.push({id:"one",application_id,action_key:key,spec:{...spec,ref:url},enabled:true});
          json={id:"one"};
        }
      }
      if(path.endsWith("/one/test")) {
        assert.deepEqual(request.postDataJSON(),{city:"Chennai"});
        json={verified:["available"]};
      }
      if(path.endsWith("/one/token")) assert.equal(request.postDataJSON().token,"replacement");
      if(path.endsWith("/one/availability")) entries[0].enabled=request.postDataJSON().enabled;
      return route.fulfill({json});
    });
    const click=name=>page.getByRole("button",{name,exact:true}).click();
    const fill=(name,value)=>page.locator('input[name="'+name+'"]').fill(value);
    await page.goto("http://localhost:5173/actions");
    await page.locator("nav a[href='/platform/action-registry']").click();
    await click("Register API");
    await fill("name","Check coverage");
    await fill("key","check_coverage");
    await fill("url","https://example.org/coverage");
    await fill("token","fake-only");
    await fill("inputs","city");
    await fill("outputs","available:boolean");
    await click("Register action");
    await click("Test lookup");
    await fill("city","Chennai");
    await click("Run lookup");
    await page.getByText(/Lookup passed/).waitFor();
    await click("Replace token");
    await fill("token","replacement");
    await click("Save token");
    await page.getByText(/Bearer token replaced/).waitFor();
    await click("Disable");
    await click("Enable");
    await page.locator("main select").selectOption("b");
    await page.getByText(/No APIs registered/).waitFor();
    await page.setViewportSize({width:390,height:820});
    await click("Register API");
    await page.locator("form select").selectOption("POST");
    await page.getByRole("checkbox").waitFor();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    isAdmin=false;
    await page.goto("http://localhost:5173/actions");
    await page.getByRole("heading",{name:"Business Actions"}).waitFor();
    assert.equal(await page.locator("a[href='/platform/action-registry']").count(),0);
    assert.deepEqual(errors,[]);
    console.log("Action Registry navigation, form, testing, token rotation, availability and role visibility passed");
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
