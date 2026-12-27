// Local fixture only. Intercept every API call and simulate a return from Meta.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.setDefaultTimeout(6500);
    const application={id:"a",name:"Test"};
    const base="http://localhost:5173";
    let connected=false;
    let attempts=0;
    await page.route("**/api/**",route=>{
      const path=new URL(route.request().url()).pathname.slice(4);
      let json=[];
      if(path==="/auth/me")json={id:"u",display_name:"Tester",is_platform_admin:true,workspaces:[{id:"w",name:"Test",applications:[application]}]};
      if(path==="/platform/channels")json={defaults:{"instagram.meta":true},overrides:[],tenants:[]};
      if(path==="/platform/instagram-meta")json={configured:true,missing:[],redirect:"https://test.example/oauth/instagram/callback",webhook:"https://test.example/webhooks/instagram"};
      if(path.endsWith("/channel-access"))json={"instagram.meta":true};
      if(path.endsWith("/workspace"))json={application,tenant_id:"w",flows:[],actions:[],connections:connected?
        [{id:"c",channel:"instagram",provider:"meta",status:"WORKING",connected:true,steps:["message","choices"]}]:[]};
      if(path==="/apps/a/instagram-meta")json={configured:true,status:connected?"WORKING":"DISCONNECTED",id:"c",account:"123",username:"testbiz"};
      if(path.endsWith("/accounts"))json=[{id:"123",username:"testbiz"}];
      if(path.endsWith("/connect")){
        attempts++;
        const body=route.request().postDataJSON();
        if(body.ticket==="expired")return route.fulfill({status:409,json:{detail:"Login expired. Start again."}});
        assert.deepEqual(body,{account:"123",ticket:"temporary"});connected=true;json={id:"c"};
      }
      if(path.endsWith("/inbox"))json={items:[],more:false};
      return route.fulfill({json});
    });
    await page.goto(base+"/platform/channels");
    await page.getByText("Instagram · Meta Unified Login").waitFor();
    await page.goto(base+"/channels#instagram-meta=expired");
    await page.getByRole("button",{name:"Finish connecting @testbiz"}).click();
    await page.getByText("Login expired. Start again.").waitFor();
    await page.getByRole("button",{name:"Reconnect with Meta"}).waitFor();
    await page.goto(base+"/platform/channels");
    await page.goto(base+"/channels#instagram-meta=temporary");
    await page.getByText("Confirm account",{exact:true}).waitFor();
    assert.equal(attempts,1);
    assert.equal(await page.getByRole("button",{name:"Reconnect with Meta"}).count(),0);
    await page.getByRole("button",{name:"Finish connecting @testbiz"}).click();
    await page.getByText("Connected",{exact:true}).waitFor();
    assert.equal(attempts,2);
    assert.equal(await page.getByRole("button",{name:/connect with meta/i}).count(),0);
    await page.getByText("Manage connection",{exact:true}).click();
    await page.getByRole("button",{name:"Renew Meta access"}).waitFor();
    await page.getByRole("button",{name:"Disconnect",exact:true}).waitFor();
    await page.getByText("Official Instagram inbox").click();
    await page.waitForURL("**/channels/c/inbox");
    await page.getByRole("heading",{name:"Instagram (official) inbox"}).waitFor();
    await page.goto(base+"/automations");
    assert.match(await page.locator('select[name="connection"]').innerText(),/META/i);
    assert.deepEqual(errors,[]);
    console.log("Official setup, account selection, inbox and builder channel passed.");
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
