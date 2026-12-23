/** Run against npm run build's exact bytes. Disposable browser profile, no account, downloads or off-origin requests. */
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile,lstat,realpath} from "node:fs/promises";
import {resolve,dirname,extname,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {chromium,webkit} from "playwright-core";
const root=await realpath(resolve(dirname(fileURLToPath(import.meta.url)),"../dist"));
const server=createServer(async(req,res)=>{try{
 const u=new URL(req.url,"http://127.0.0.1"),p=await realpath(resolve(root,"."+decodeURIComponent(u.pathname==="/"?"/index.html":u.pathname)));
 if(!p.startsWith(root+sep)||!(await lstat(p)).isFile()||req.method!=="GET")throw Error();
 const mime={".html":"text/html",".css":"text/css",".js":"text/javascript",".svg":"image/svg+xml"}[extname(p)]??"application/octet-stream";
 res.writeHead(200,{"Content-Type":mime,"Cache-Control":"no-store","Content-Security-Policy":"default-src 'self'; connect-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});res.end(await readFile(p));
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const origin="http://127.0.0.1:"+server.address().port,engine=process.env.WORKBENCH_BROWSER??"chromium";
assert.ok(["chromium","webkit"].includes(engine),"Choose chromium or webkit.");
const browser=await (engine==="webkit"?webkit:chromium).launch({headless:true,...(engine==="chromium"?{chromiumSandbox:true,args:["--disable-background-networking","--disable-component-update","--no-first-run"]}:{}),...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
const failures=[],network=[],rows=[];
try{
 const context=await browser.newContext({viewport:{width:1250,height:850},serviceWorkers:"block"}),page=await context.newPage();page.on("pageerror",e=>failures.push(e.message));
 await context.route("**/*",route=>{if(new URL(route.request().url()).origin!==origin){network.push("off-origin-request");return route.abort()}return route.continue()});
 await page.goto(origin,{waitUntil:"networkidle"});await page.getByText("Orderflow Workbench",{exact:true}).waitFor();
 const nav=page.getByRole("navigation",{name:"Analytical views"}),names=await nav.getByRole("button").allTextContents();
 assert.deepEqual(names,["Candles","Market breadth","Gamma profile","Option chain","Strikes","Surface","Strategy","Trade tape","Tail risk","Ending prices","Risk distance","Studies & drawings","Liquidation heatmap","Path fan","On-chain context"]);
 for(const name of names){
  await nav.getByRole("button",{name,exact:true}).click();const v=page.locator("[data-view]",{has:page.locator("*")});
  await page.waitForFunction(()=>document.querySelector("[data-view]")?.children.length>0);
  assert.equal(await v.getAttribute("data-view"),name);
  await page.waitForTimeout(140);
  const witness=await v.evaluate(el=>({text:(el.innerText||"").trim().length,svgs:el.querySelectorAll("svg").length,tables:el.querySelectorAll("table,[role=table]").length,canvas:[...el.querySelectorAll("canvas")].map(c=>{const ctx=c.getContext("2d");if(!ctx||!c.width||!c.height)return 0;const tmp=document.createElement("canvas");tmp.width=64;tmp.height=44;const d=tmp.getContext("2d");d.drawImage(c,0,0,64,44);const b=d.getImageData(0,0,64,44).data;let set=new Set();for(let i=0;i<b.length;i+=4)if(b[i+3])set.add((b[i]<<16)+(b[i+1]<<8)+b[i+2]);return set.size;})}));
  if(["Candles","Surface","Liquidation heatmap","Path fan","Studies & drawings"].includes(name))assert.ok(witness.canvas.some(n=>n>8),name+": no plotted pixels");
  else assert.ok(witness.text>35||witness.svgs>0,name+": empty component");
  if(name==="Surface"){await page.getByRole("button",{name:"Show 2D map"}).click();await page.getByRole("button",{name:"Show 3D surface"}).waitFor();}
  rows.push({view:name,...witness});
 }
 for(const variant of ["partial","empty"]){await page.getByLabel("Fixture",{exact:true}).selectOption(variant);for(const n of ["Market breadth","Option chain","Surface","Tail risk","Ending prices","Risk distance","Liquidation heatmap","Path fan","On-chain context"]){await nav.getByRole("button",{name:n,exact:true}).click();await page.getByRole("heading",{name:n,exact:true}).waitFor();await page.waitForTimeout(45);assert.ok((await page.locator("[data-view]").locator(":scope > *").count())>0);}}
 await page.setViewportSize({width:390,height:844});await nav.getByRole("button",{name:"Candles",exact:true}).click();await page.getByLabel("Fixture",{exact:true}).selectOption("complete");await page.locator("[data-view] canvas").first().waitFor();
 assert.deepEqual(failures,[]);assert.deepEqual(network,[]);console.log(JSON.stringify({engine,verifiedViews:rows,partialAndEmptyChecks:18,mobileWidth:390,offOriginRequests:0,uncaughtPageErrors:0}));
}finally{await browser.close();await new Promise(r=>server.close(r));}
