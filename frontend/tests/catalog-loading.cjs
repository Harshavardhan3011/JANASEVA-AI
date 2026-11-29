const {test}=require('node:test');
const assert=require('node:assert/strict');
// Reuse the repository's existing Playwright installation and browser settings.
const {chromium}=require('../../backend/node_modules/playwright');
const {browserOptions}=require('../../backend/dist/config/browser');
const id='00000000-0000-4000-8000-000000000123';
const scheme={id,scheme_name:'Catalog recovery fixture',description:'A specific verified test summary.',
 official_url:'https://scholarships.gov.in/',scheme_status:'unknown',coverage_state:null,
 benefits_summary:'Verified benefit',department:'Test department',detail:null,application_url:null};

test('catalog first-load recovery in the built frontend', {timeout:120000},async t=>{
 const {preview}=await import('vite');
 const server=await preview({preview:{host:'127.0.0.1',port:0}});
 const url='http://127.0.0.1:'+server.httpServer.address().port;
 const browser=await chromium.launch(browserOptions());
 async function scenario(run){const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));try{await run(page);assert.deepEqual(errors,[]);}finally{await page.close();}}
 const json=(route,data,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(data)});
 async function routes(page,handler){await page.route('**/api/v1/**',async route=>{const path=new URL(route.request().url()).pathname;if(path.endsWith('/schemes/locations'))return json(route,{success:true,data:['Telangana']});if(path.endsWith('/schemes')||path.endsWith('/schemes/'+id))return handler(route);return json(route,{success:true,data:[]});});}
 try{
  await t.test('a first 503 recovers automatically with a visible retry message',()=>scenario(async page=>{let calls=0;await routes(page,route=>++calls===1?json(route,{error:{message:'Starting'}},503):json(route,{success:true,data:[scheme]}));await page.goto(url+'/schemes');await page.getByRole('status').filter({hasText:'Retrying catalog automatically'}).waitFor();assert.equal(await page.getByRole('alert').count(),0);await page.getByRole('heading',{name:scheme.scheme_name,exact:true}).waitFor();assert.equal(calls,2);}));
  await t.test('network failures recover without clicking Retry catalog',()=>scenario(async page=>{let calls=0;await routes(page,route=>++calls===1?route.abort('failed'):json(route,{success:true,data:[scheme]}));await page.goto(url+'/schemes');await page.getByRole('heading',{name:scheme.scheme_name,exact:true}).waitFor();assert.equal(calls,2);}));
  await t.test('an HTML host-startup page is retried instead of rendered as catalog data',()=>scenario(async page=>{let calls=0;await routes(page,route=>++calls===1?route.fulfill({contentType:'text/html',body:'<!doctype html><html>Starting</html>'}):json(route,{success:true,data:[scheme]}));await page.goto(url+'/schemes');await page.getByRole('heading',{name:scheme.scheme_name,exact:true}).waitFor();assert.equal(calls,2);}));
  await t.test('a persistent outage stops after three attempts and manual retry still works',()=>scenario(async page=>{let calls=0;await routes(page,route=>++calls<=3?json(route,{error:{message:'Temporarily unavailable'}},503):json(route,{success:true,data:[scheme]}));await page.goto(url+'/schemes');await page.getByRole('alert').waitFor();assert.equal(calls,3);await page.getByRole('button',{name:'Retry catalog',exact:true}).click();await page.getByRole('heading',{name:scheme.scheme_name,exact:true}).waitFor();assert.equal(calls,4);}));
  await t.test('validation failures are not retried',()=>scenario(async page=>{let calls=0;await routes(page,route=>{calls++;return json(route,{error:{message:'Invalid search'}},400);});await page.goto(url+'/schemes');await page.getByRole('alert').waitFor();await page.waitForTimeout(1200);assert.equal(calls,1);}));
  await t.test('changing the search cancels the old retry',()=>scenario(async page=>{let old=0,next=0;await routes(page,route=>{if(new URL(route.request().url()).searchParams.get('q')==='new'){next++;return json(route,{success:true,data:[scheme]});}old++;return json(route,{error:{message:'Starting'}},503);});await page.goto(url+'/schemes');await page.getByRole('status').filter({hasText:'Retrying catalog automatically'}).waitFor();await page.getByRole('searchbox').fill('new');await page.getByRole('button',{name:'Search',exact:true}).click();await page.getByRole('heading',{name:scheme.scheme_name,exact:true}).waitFor();await page.waitForTimeout(1300);assert.equal(old,1);assert.equal(next,1);}));
  await t.test('direct detail links recover from a first 503',()=>scenario(async page=>{let calls=0;await routes(page,route=>++calls===1?json(route,{error:{message:'Starting'}},503):json(route,{success:true,data:scheme}));await page.goto(url+'/schemes/'+id);await page.getByRole('heading',{name:scheme.scheme_name,exact:true}).waitFor();assert.equal(calls,2);}));
  await t.test('certificate catalog uses the same automatic recovery',()=>scenario(async page=>{let calls=0;await routes(page,route=>++calls===1?json(route,{error:{message:'Starting'}},503):json(route,{success:true,data:[]}));await page.goto(url+'/certificates');await page.getByRole('status').filter({hasText:'No verified certificates match'}).waitFor();assert.equal(calls,2);}));
  await t.test('a slow first response can finish beyond the old 30-second limit',()=>scenario(async page=>{let calls=0;await routes(page,async route=>{calls++;await new Promise(r=>setTimeout(r,31000));return json(route,{success:true,data:[scheme]});});await page.goto(url+'/schemes');await page.getByRole('status').filter({hasText:'taking longer'}).waitFor({timeout:12000});assert.equal(await page.getByRole('alert').count(),0);await page.getByRole('heading',{name:scheme.scheme_name,exact:true}).waitFor({timeout:40000});assert.equal(calls,1);}));
 }finally{await browser.close();await new Promise(resolve=>server.httpServer.close(resolve));}
});
