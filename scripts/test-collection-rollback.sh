#!/usr/bin/env bash
# Exercise old -> new -> old -> new against disposable local R2, never a live bucket.
set -euo pipefail
unset WEBDAV_USER WEBDAV_PASS DAVFLARE_TARGET
PORT="${PORT:-8956}"
source "$(dirname "$0")/test-runtime.sh"
unset SITES_HOST
stable="${1:-939985a}"
current="$appdir"
mkdir "$testdir/stable"
git archive "$stable" worker functions extension shared src/app/stringsDictionary.ts wrangler.toml | tar -xf - -C "$testdir/stable"
mkdir "$testdir/stable/build"
echo 'Stable assets' > "$testdir/stable/build/index.html"
stop_app() {
  kill "$app_pid"
  wait "$app_pid" || true
  app_pid=""
}
step() {
  node --input-type=module - "$1" "$testdir/check.json" <<'JS'
import assert from "node:assert/strict";
import fs from "node:fs";
const [phase, state] = process.argv.slice(2);
const {BASE,WEBDAV_USER,WEBDAV_PASS} = process.env;
assert.equal(new URL(BASE).hostname,"127.0.0.1");
const auth = {Authorization:"Basic "+btoa(WEBDAV_USER+":"+WEBDAV_PASS),"X-Davflare-UI":"1"};
const file="/webdav/guide.txt", key="guide.txt", secret="rollback-fixture-"+WEBDAV_PASS.slice(0,6);
const read=path=>fetch(BASE+path,{headers:auth});
if(phase==="seed"){
  assert.equal((await fetch(BASE+file,{method:"PUT",headers:auth,body:secret})).status,201);
}else if(phase==="revoke"){
  const id=crypto.randomUUID();
  const write=async(route,method,body,doc)=>{
    const r=await fetch(BASE+route,{method,headers:{...auth,"Content-Type":"application/json",...(doc?{"If-Match":doc.etag}:{})},body:JSON.stringify({id,mutationId:crypto.randomUUID(),...body})});
    assert.equal(r.status,200);
    return r.json();
  };
  const doc=await write("/api/collections","POST",{title:"Trip",add:[{kind:"file",key}]});
  const data={mode:"snapshot",title:"Selected",selection:[doc.items[0].id]};
  const shares="/api/collection-shares";
  const {review}=await write(shares,"POST",{...data,action:"preview"},doc);
  const pub=await write(shares,"POST",{...data,review,action:"publish"},doc);
  const path="/showcase/"+id+"/"+pub.publication.token;
  const raw=path+"/"+doc.items[0].id;
  assert.equal(await (await fetch(BASE+raw)).text(),secret);
  await write(shares,"DELETE",{},pub);
  fs.writeFileSync(state,JSON.stringify({id,path,raw}),{mode:0o600});
}
assert.equal(await (await read(file)).text(),secret);
if(phase!=="seed"){
  const {id,path,raw}=JSON.parse(fs.readFileSync(state));
  for(const route of [path,raw]){
    const r=await fetch(BASE+route);
    if(phase!=="stable")assert.equal(r.status,404);
    const output=await r.text();
    assert(!output.includes(secret)&&!output.includes("Selected"));
  }
  if(phase!=="stable"){
    const doc=await (await read("/api/collections?id="+id)).json();
    assert.equal(doc.publication,undefined);
    assert.equal(doc.items[0].key,key);
  }
}
console.log("PASS",phase,"original preserved",phase==="seed"?"":"and no revoked content");
JS
}
appdir="$testdir/stable"
start_app
step seed
stop_app
appdir="$current"
start_app
step revoke
stop_app
# Use an offline post-revocation backup. Never restore older publication records.
cp -R "$testdir/state" "$testdir/backup"
appdir="$testdir/stable"
start_app
step stable
stop_app
mv "$testdir/state" "$testdir/after-rollback"
cp -R "$testdir/backup" "$testdir/state"
appdir="$current"
start_app
step restored
