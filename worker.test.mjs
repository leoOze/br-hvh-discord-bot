const testConfig={HISTORY_CHANNELS:JSON.stringify({"1": "100000000000000018", "2": "100000000000000019", "3": "100000000000000020", "5": "100000000000000003"}),HOST_CHANNELS:JSON.stringify(["100000000000000002","100000000000000006","100000000000000009","100000000000000015"]),VOICE_ROOMS:JSON.stringify({
  1: ["100000000000000012", "100000000000000010", "100000000000000011"],
  2: ["100000000000000013", "100000000000000007", "100000000000000008"],
  3: ["100000000000000021", "100000000000000016", "100000000000000017"],
  5: ["100000000000000014", "100000000000000004", "100000000000000005"],
})};
import assert from "node:assert/strict";
import fs from "node:fs";
const code=fs.readFileSync("worker.js","utf8").replace('import { DurableObject } from "cloudflare:workers";','class DurableObject { constructor(ctx,env){Object.assign(this,{ctx,env:{...'+JSON.stringify(testConfig)+',...env}});} }');
const {Bot,default:worker}=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));

{
 const players = Array.from({length:15}, (_, index) => String(index + 1));
 const steam = Object.fromEntries(players.map((user, index) => [user, String(76561200000000001n + BigInt(index))]));
 let current = {counter:1, steam, games:{first:{id:"first",number:1,channel:"game",
   size:5,stage:"live",players:players.slice(0,10),
   teams:[players.slice(0,5),players.slice(5,10)],names:Object.fromEntries(players.map(id=>[id,id])),maps:["de_mirage"]}}};
 const ctx = {
   storage:{get:async()=>structuredClone(current),put:async(_,value)=>{current=structuredClone(value)},setAlarm:async()=>{}},
   blockConcurrencyWhile: callback=>callback(), waitUntil:()=>{},
 };
 const bot = new Bot(ctx,{});
 const permissionWrites = [];
 bot.discordRequest = async (path, method, payload) => {
   if (method === "GET") return Response.json({guild_id:"guild",type:0,permission_overwrites:[]});
   if (method === "POST") {
     assert.match(payload.embeds[0].title,/Votar no capitão/);
     assert.equal(payload.enforce_nonce,true);
     return Response.json({id:"match-card"});
   }
   permissionWrites.push({path, payload});
   return new Response(null,{status:204});
 };
 const send = async (data,user,type=3,permissions="0") => (await bot.fetch(new Request("https://local",{
   method:"POST",body:JSON.stringify({type,id:"setup",guild_id:"guild",channel_id:"game",
     member:{permissions,user:{id:user,username:user}},message:{id:"panel"},data}),
 }))).json();
 const setup = {name:"painel-fila",options:[{name:"modo",value:5}]};
 assert.match((await send(setup,"1",2)).data.content,/administradores/);
 const panel = await send(setup,"1",2,"8");
 assert.equal(panel.type,4);
 assert.equal(BigInt(permissionWrites[0].payload.allow) & 1024n, 1024n);
 assert.equal(BigInt(permissionWrites[0].payload.deny) & 2048n, 2048n);
 const enter = user => send({custom_id:"fila:5:entrar:setup"},user);
 assert.match((await enter("999")).data.content,/SteamID64/);
 current.steam["16"]="76561200000009999";
 assert.match((await enter("16")).data.content,/Buscando há/);
 await bot.alarm();
 const firstQueueUpdate=permissionWrites.find(write=>write.path.includes("messages/panel"));
 const firstDescription = firstQueueUpdate.payload.embeds[0].description;
 assert.match(firstDescription, /`1 buscando` · \*\*9 vagas livres\*\*/);
 assert.match(firstDescription, /01\.  16\n02\.  ────────[\s\S]*10\.  ────────/);
 await send({custom_id:"fila:5:sair:setup"},"16");
 const nextPlayers = players.slice(10).concat(players.slice(0,5));
 for (const user of nextPlayers.slice(0,-1)) {
   const joined = await enter(user);
   assert.equal(joined.data.flags,64);
   assert.match(joined.data.content,/Buscando há/);
 }
 assert.match((await send({custom_id:"fila:5:status:setup"},"11")).data.content,/9 buscando/);
 assert.match((await enter(nextPlayers.at(-1))).data.content,/Partida encontrada/);
 assert.equal(current.permanentQueues[5].entries.length,0);
 assert.equal(current.games["queue-2"].queuePosition,2);
 assert.deepEqual(current.games["queue-2"].players,nextPlayers);
 await bot.alarm();
 const queueUpdate=permissionWrites.filter(write=>write.path.includes("messages/panel")).at(-1);
 assert.match(queueUpdate.payload.embeds[0].description,/`0 buscando` · \*\*10 vagas livres\*\*/);
 assert.doesNotMatch(queueUpdate.payload.embeds[0].description,/@everyone/);
 assert.equal(current.games["queue-2"].message,"match-card");
 const before=await bot.fetch(new Request("https://local/bridge",{method:"POST",body:"{}"}));
 assert.equal((await before.json()).matchid,1);
 const result = await bot.fetch(new Request("https://local/bridge",{method:"POST",
   body:JSON.stringify({result:{matchid:1,map:"de_mirage",blue:13,red:7}})}));
 assert.equal(result.status,204);
 const next = current.games["queue-2"];
 assert.deepEqual(next.players,players.slice(10).concat(players.slice(0,5)));
 assert.equal(next.stage,"vote");
 assert.equal(current.permanentQueues[5].entries.length,0);
 await bot.alarm();
 assert.equal(current.games["queue-2"].message,"match-card");
 assert.equal(current.games["queue-2"].publishAt,undefined);
 console.log("Fila permanente fecha com dez, inclusive jogadores da rodada anterior, e mantém o servidor na partida atual OK");
}

{
 let current={counter:0,games:{},steam:{
   "201":"76561200000000201","202":"76561200000000202",
 },permanentQueues:{1:{channel:"game",panel:"setup",message:null,entries:[],waitSamples:[]}}};
 const ctx={storage:{get:async()=>structuredClone(current),put:async(_,value)=>{current=structuredClone(value)},setAlarm:async()=>{}},
   blockConcurrencyWhile:callback=>callback(),waitUntil:()=>{}};
 const bot=new Bot(ctx,{});
 bot.discordRequest=async(path,method,payload)=>{
   if(method==="POST"&&path==="channels/game/messages")return Response.json({id:"formed-card"});
   return new Response(null,{status:204});
 };
 const enter=async user=>(await bot.fetch(new Request("https://local",{method:"POST",body:JSON.stringify({
   type:3,id:"click-"+user,guild_id:"guild",channel_id:"game",message:{id:"panel"},
   member:{permissions:"0",user:{id:user,username:"Player "+user}},
   data:{custom_id:"fila:1:entrar:setup"},
 })}))).json();
 assert.match((await enter("201")).data.content,/Buscando há/);
 assert.match((await enter("202")).data.content,/Partida encontrada/);
 assert.equal(Object.values(current.games).length,1);
 assert.deepEqual(current.games["queue-1"].players,["201","202"]);
 assert.equal(current.permanentQueues[1].entries.length,0);
 console.log("Puxar forma automaticamente a partida quando o último jogador entra e o servidor está livre OK");
}

{
 let current={counter:0,games:{},steam:{
   "123456789012345301":"76561200000000301","123456789012345302":"76561200000000302",
   "123456789012345303":"76561200000000303","123456789012345304":"76561200000000304",
 },ratings:{2:{old:{elo:2500,wins:30,losses:0}}},permanentQueues:{2:{channel:"game",panel:"setup",message:"panel",entries:[],waitSamples:[]}}};
 const ctx={storage:{get:async()=>structuredClone(current),put:async(_,value)=>{current=structuredClone(value)},setAlarm:async()=>{}},
   blockConcurrencyWhile:callback=>callback(),waitUntil:()=>{}};
 const overrideMaps=["de_dust2","de_poseidon","de_eldorado"];
 const bot=new Bot(ctx,{DISCORD_GUILD_ID:"guild",DISCORD_TOKEN:"test",MAP_POOL:JSON.stringify(overrideMaps)});
 bot.discordRequest=async path => {
   if(path.endsWith("999")) throw Object.assign(new Error("Unknown Member"),{status:404});
   return Response.json({pending:path.endsWith("998")});
 };
 const site=async data=>(await bot.fetch(new Request("https://local/site-api",{method:"POST",body:JSON.stringify(data)}))).json();
 assert.deepEqual(await site({action:"membership",user:"123456789012345301"}), {member:true});
 for (const user of ["123456789012345999","123456789012345998"]) {
   assert.equal((await site({action:"queue-change",change:"pull",mode:2,user,name:"Blocked"})).code,"guild_required");
 }
 assert.equal(current.permanentQueues[2].entries.length,0);
 assert.deepEqual((await site({action:"leaderboard",mode:2,user:"123456789012345301"})).players,[]);
 const first=await site({action:"queue-change",change:"pull",mode:2,user:"123456789012345301",name:"Jogador A"});
 assert.equal(first.searching,true);
 const searching=await site({action:"queue-status",mode:2,user:"123456789012345302"});
 assert.equal(searching.count,1);
 assert.equal(searching.players[0].name,"Jogador A");
 await site({action:"queue-change",change:"pull",mode:2,user:"123456789012345302",name:"Jogador B"});
 await site({action:"queue-change",change:"pull",mode:2,user:"123456789012345303",name:"Jogador C"});
 const second=await site({action:"queue-change",change:"pull",mode:2,user:"123456789012345304",name:"Jogador D"});
 assert.equal(second.searching,false);
 assert.equal(second.match,1);
 const members=Object.keys(current.steam);
 const readSite=()=>site({action:"site-state",mode:2,user:members[0]});
 const matchRequest=body=>bot.fetch(new Request("https://local/bridge",{method:"POST",body:JSON.stringify(body)}));
 const click=async(user,action,step=current.games["queue-1"].step)=>
   (await bot.fetch(new Request("https://local/",{method:"POST",body:JSON.stringify({
     type:3,id:"interaction",guild_id:"guild",channel_id:"game",message:{id:"match-card"},
     member:{user:{id:user,username:user},permissions:"0"},data:{custom_id:`queue-1:${step}:${action}`}
   })}))).json();
 current.games["queue-1"].message="match-card";
 delete current.games["queue-1"].publishAt;
 assert.deepEqual((await readSite()).mapPool,overrideMaps);
 assert.equal((await readSite()).match.stage,"vote");
 for (const user of members) await click(user,`vote:${user===members[0]?members[1]:members[0]}`);
 let game=current.games["queue-1"];
 await click(game.teams[game.order[0]][0],`draft:${game.left[0]}`);
 game=current.games["queue-1"];
 assert.equal(game.stage,"veto");
 assert.deepEqual((await readSite()).match.remainingMaps,overrideMaps);
 assert.equal(await (await matchRequest({})).json(),null);
 const staleStep=game.step;
 assert.match((await click(game.teams[1-game.turn][0],"veto:de_dust2")).data.content,/disponível/);
 await click(game.teams[game.turn][0],"veto:de_dust2");
 game=current.games["queue-1"];
 await click(game.teams[game.turn][0],"veto:de_poseidon",staleStep);
 assert.deepEqual((await readSite()).match.remainingMaps,["de_poseidon","de_eldorado"]);
 await click(game.teams[game.turn][0],"veto:de_poseidon");
 assert.equal((await readSite()).match.map,"de_eldorado");
 const finalMatch=await (await matchRequest({})).json();
 assert.deepEqual(finalMatch.maplist,["de_eldorado"]);
 assert.equal(finalMatch.skip_veto,true);
 assert.equal(finalMatch.wingman,true);
 assert.equal((await matchRequest({ready:1,map:"de_poseidon"})).status,409);
 assert.equal((await matchRequest({ready:1,map:"de_eldorado"})).status,204);
 assert.equal((await readSite()).match.stage,"live");
 assert.equal(current.ratings[2].old.elo,2500);
 assert.deepEqual(current.leagueRatings?.[2] ?? {}, {});
 console.log("Fila do site, voto, draft, veto alternado e mapa confirmado pela ponte OK");
}

globalThis.fetch=async url=>Response.json(url.endsWith("/roles")
 ? [{id:"10",name:"Host",position:5},{id:"11",name:"Superior",position:6},{id:"12",name:"Inferior",position:4}]
 : {owner_id:"99"});
for(const manual of [false,true]) for(const {size,force4v4} of [1,2,3,5].map(size=>({size})).concat({size:5,force4v4:true})){
 const playersPerTeam=force4v4?4:size;
 let state;
 const ctx={storage:{get:async()=>structuredClone(state),put:async(_,s)=>{state=structuredClone(s)},setAlarm:async()=>{}},blockConcurrencyWhile:f=>f(),waitUntil:()=>{}};
 const bot=new Bot(ctx,{CS2_ADDRESS:"example.test:27115",CS2_PASSWORD:"teste"});
 const send=async(data,user="1",type=2,message="m")=>(await bot.fetch(new Request("https://local",{method:"POST",body:JSON.stringify({type,id:"l",guild_id:"guild",channel_id:"c",member:{roles:[user==="1"?"10":user==="3"?"11":"12"],user:{id:user,username:user}},message:{id:message},data})}))).json();
 const button=(action,user,message)=>send({custom_id:"l:"+state.games.l.step+":"+action},user,3,message);
 for(let n=1;n<=size*2;n++) assert.match((await send({name:"steam",options:[{name:"steamid",value:String(76561200000000000n+BigInt(n))}]},String(n))).data.content,/cadastrado/);
 assert.match((await send({name:"unlink"},"999")).data.content,/não tem/);
 const create={name:"lobby",options:[{name:"modo",value:size}]};
 assert.match((await send(create,"2")).data.content,/Host/);
 assert.ok((await send(create)).data.embeds);
 if(force4v4){
  const hasStart=card=>card.data.components.flatMap(row=>row.components).some(b=>b.label==="Forçar início 4v4");
  for(let n=1;n<=8;n++){
   const joined=await button("join",String(n));
   assert.equal(joined.type,7);
   assert.equal(hasStart(joined),n===8);
  }
  const startCommand={name:"forcestart"};
  assert.match((await send(startCommand,"2")).data.content,/host ou a moderação/);
  assert.equal(state.games.l.stage,"open");
  assert.equal(hasStart(await button("join","9")),false);
  assert.match((await send(startCommand,"1")).data.content,/oito jogadores/);
  assert.equal(hasStart(await button("leave","9")),true);
  let started;
  if(manual){
   const oldCard={custom_id:"l:"+state.games.l.step+":join"};
   assert.match((await send(startCommand,"1")).data.content,/Lobby fechado em 4v4/);
   assert.ok(state.games.l.refreshAt<=Date.now());
   started=await send(oldCard,"1",3);
   assert.equal(state.games.l.refreshAt,undefined);
  } else started=await button("start4v4","1");
  assert.equal(started.type,7);
  assert.match(started.data.embeds[0].title,/Lobby 4v4/);
  assert.match(started.data.embeds[0].description,/8\/8 jogadores/);
  assert.equal(state.games.l.stage,"vote");
  assert.ok(state.games.l.maps.includes("de_overpass"));
  assert.match((await button("join","9")).data.content,/indisponível/);
 } else {
  for(let n=1;n<=size*2;n++)assert.equal((await button("join",String(n))).type,7);
 }
 assert.match((await send({name:"unlink"})).data.content,/Saia da fila/);
 assert.match((await button("ranking","1","wrong")).data.content,/desatualizado/);
 while(state.games.l.stage!=="assigned"){
  const game=state.games.l;
  if(manual){
   if(game.stage==="vote"){
    assert.match((await button("vote:1","999")).data.content,/disponível/);
    assert.match((await button("vote:1","1")).data.content,/outro jogador/);
    assert.equal(state.games.l.votes["1"], undefined);
    for(const [index,player] of game.players.entries()){
     const vote=await button(player==="1"?"vote:2":"vote:1",player);
     assert.equal(vote.type,7);
     if(index<game.players.length-1)assert.match(vote.data.embeds[0].description,new RegExp((index+1)+"/"+game.players.length+" votos"));
    }
    assert.equal(state.games.l.teams[0][0],"1");
   } else {
    const team=game.stage==="draft"?game.order[0]:game.turn;
    const choice=(game.stage==="draft"?game.left:game.maps)[0];
    const action=game.stage+":"+choice;
    assert.match((await button(action,game.teams[1-team][0])).data.content,/disponível/);
    const next=await button(action,game.teams[team][0]);
    assert.equal(next.type,7);
    if(game.stage==="draft"&&game.left.length===2){
     assert.equal(state.games.l.stage,"veto");
     assert.deepEqual(state.games.l.left,[]);
     assert.deepEqual(state.games.l.teams.map(t=>t.length),[playersPerTeam,playersPerTeam]);
     assert.ok(state.games.l.teams[game.order[1]].includes(game.left.find(id=>id!==choice)));
    }
    if(state.games.l.stage==="veto") assert.ok(!next.data.components.flatMap(row=>row.components).some(b=>["Meu rating","Ranking"].includes(b.label)));
    if(state.games.l.stage==="assigned"){
     assert.ok(next.data.embeds[0].description.includes(state.games.l.maps[0]));
     assert.ok(next.data.embeds[0].description.includes('password "teste"; connect example.test:27115'));
    }
   }
   continue;
  }
  state.games.l.deadline=Date.now()-1;
  if(game.stage==="vote"){
   const oldButton={custom_id:"l:"+game.step+":vote:1"};
   const expired=await send(oldButton,"1",3);
   assert.equal(expired.type,7);
   assert.match(expired.data.embeds[0].description,/Vez do capitão do Time A/);
   assert.deepEqual(state.games.l.votes,{});
   const step=state.games.l.step;
   assert.equal((await send(oldButton,"1",3)).type,7);
   assert.equal(state.games.l.step,step);
  } else {
   await bot.alarm();
   if(game.stage==="draft"&&game.left.length===2){
    assert.equal(state.games.l.stage,"veto");
    assert.deepEqual(state.games.l.teams.map(t=>t.length),[playersPerTeam,playersPerTeam]);
   }
  }
 }
 assert.deepEqual(state.games.l.teams.map(t=>t.length),[playersPerTeam,playersPerTeam]);
 assert.equal(new Set(state.games.l.teams.flat()).size,playersPerTeam*2);
 assert.equal(state.games.l.maps.length,1);
 const match=await (await bot.fetch(new Request("https://bot/bridge",{method:"POST",body:"{}"}))).json();
 assert.equal(match.players_per_team,playersPerTeam);
 assert.equal(match.min_players_to_ready,playersPerTeam);
 assert.equal(match.wingman,size===2);
 assert.deepEqual([match.team1,match.team2].map(team=>Object.keys(team.players).length),[playersPerTeam,playersPerTeam]);
 assert.deepEqual(match.maplist,state.games.l.maps);
 assert.match((await button("liberar","2")).data.content,/moderação/);
 await button("liberar","1");
 assert.equal((await button("score","1")).type,9);
 const result={name:"resultado",options:[{name:"blue",value:13},{name:"red",value:8}]};
 assert.match((await send(result,"2")).data.content,/moderação/);
 const submit=(blue,red)=>send({custom_id:"l:"+state.games.l.step+":submit",components:[{components:[{custom_id:"blue",value:blue}]},{components:[{custom_id:"red",value:red}]}]},"1",5);
 assert.match((await submit("201","8")).data.content,/inválido/);
 assert.match((await submit("13","13")).data.content,/inválida/);
 if(manual)assert.match((await submit("13","8")).data.content,/registrados/);
 else await send(result);
 assert.match((await submit("13","8")).data.content,/ativo/);
 for(const id of state.games.l.teams[0])assert.equal(state.leagueRatings[size][id].elo,1016);
 for(const id of state.games.l.teams[1])assert.equal(state.leagueRatings[size][id].elo,984);
 assert.match((await button("ranking","1")).data.content,/1016 Elo/);
 await button("cancelar","1");
 assert.equal(state.games.l.stage,"done");
 assert.match((await send({name:"unlink"})).data.content,/desvinculado/);
 assert.equal(state.steam["1"],undefined);
 assert.ok(state.steam["2"]);
 assert.equal(state.leagueRatings[size]["1"].wins+state.leagueRatings[size]["1"].losses,1);
 console.log(playersPerTeam+"v"+playersPerTeam+(manual?" manual":" por prazo")+" OK");
}
const keys=await crypto.subtle.generateKey("Ed25519",true,["sign","verify"]);
const publicKey=Buffer.from(await crypto.subtle.exportKey("raw",keys.publicKey)).toString("hex");
const timestamp=String(Math.floor(Date.now()/1000));
const body='{"type":1}';
const signature=Buffer.from(await crypto.subtle.sign("Ed25519",keys.privateKey,new TextEncoder().encode(timestamp+body))).toString("hex");
const ping=(payload)=>worker.fetch(new Request("https://local/interactions",{method:"POST",body:payload,headers:{"X-Signature-Ed25519":signature,"X-Signature-Timestamp":timestamp}}),{DISCORD_PUBLIC_KEY:publicKey});
assert.deepEqual(await (await ping(body)).json(),{type:1});
assert.equal((await ping(body+" ")).status,401);
console.log("Assinaturas OK");

const [lobbyVoice,teamA,teamB]=["100000000000000012","100000000000000010","100000000000000011"];
const voices={a:lobbyVoice,b:"other",c:lobbyVoice};
const moves=[];
globalThis.fetch=async (url,{method,body})=>{
 const user=url.split("/").at(-1);
 if(method==="GET")return Response.json({channel_id:voices[user]});
 assert.equal(method,"PATCH");
 voices[user]=JSON.parse(body).channel_id;
 moves.push([user,voices[user]]);
 return new Response(null,{status:204});
};
const voiceBot=new Bot({},{DISCORD_TOKEN:"test",DISCORD_GUILD_ID:"guild"});
const game={size:1,teams:[["a"],["b","c"]]};
await voiceBot.moveTeams(game);
assert.deepEqual(moves,[["a",teamA],["c",teamB]]);
await voiceBot.moveTeams(game,true);
assert.deepEqual(moves.slice(2),[["a",lobbyVoice],["c",lobbyVoice]]);
assert.equal(voices.b,"other");
voices.a=teamA;voices.d=lobbyVoice;
await voiceBot.moveSubstitution(game,"a","d",0);
assert.deepEqual(moves.slice(-2),[["a",lobbyVoice],["d",teamA]]);
console.log("Movimentacao de voz OK");

let automaticState={games:{a:{number:42,size:1,stage:"live",maps:["de_dust2"],teams:[["1"],["2"]]}},ratings:{}};
const automaticBot=new Bot({
  storage:{get:async()=>structuredClone(automaticState),put:async(_,state)=>{automaticState=structuredClone(state);}},
  blockConcurrencyWhile:fn=>fn(),
  waitUntil:()=>{},
},{});
const submitResult=(map,blue,red)=>automaticBot.fetch(new Request("https://bot/bridge",{
  method:"POST",body:JSON.stringify({result:{matchid:42,map,blue,red}}),
}));
assert.equal((await submitResult("de_mirage",13,8)).status,409);
assert.equal((await submitResult("de_dust2",13,13)).status,409);
assert.equal((await submitResult("de_dust2",8,13)).status,204);
assert.equal((await submitResult("de_dust2",8,13)).status,204);
assert.equal(automaticState.games.a.winner,1);
assert.equal(automaticState.leagueRatings[1]["1"].elo,984);
assert.equal(automaticState.leagueRatings[1]["2"].elo,1016);
console.log("Placar automatico validado");

let retryState={games:{l:{id:"l",step:1,channel:"c",message:"m",stage:"veto",size:1,
 players:["1","2"],host:"1",teams:[["1"],["2"]],names:{},turn:0,maps:["de_mirage","de_dust2"],deadline:Date.now()-1}}};
let retryAlarm;
const retryBot=new Bot({
 storage:{get:async()=>structuredClone(retryState),put:async(_,state)=>{retryState=structuredClone(state)},setAlarm:async at=>{retryAlarm=at}},
 blockConcurrencyWhile:fn=>fn(),
},{DISCORD_TOKEN:"test",CS2_PASSWORD:"teste",CS2_ADDRESS:"example.test:27115"});
const patches=[];
globalThis.fetch=async (url,{method,headers,body})=>{
 assert.match(url,/channels\/c\/messages\/m$/);
 assert.equal(method,"PATCH");
 assert.match(headers["User-Agent"],/^DiscordBot/);
 patches.push(JSON.parse(body));
 return new Response(null,{status:patches.length===1?503:204});
};
await retryBot.alarm();
assert.equal(retryState.games.l.stage,"assigned");
assert.equal(retryState.games.l.step,2);
assert.equal(retryAlarm,retryState.games.l.refreshAt);
retryState.games.l.refreshAt=Date.now()-1;
await retryBot.alarm();
assert.equal(retryState.games.l.refreshAt,undefined);
assert.equal(retryState.games.l.step,2);
assert.deepEqual(patches[0],patches[1]);
assert.match(patches[1].embeds[0].description,/password "teste"; connect /);
console.log("Card do veto recuperado após falha do Discord");

const wlSteam=String(76561200000000001n);
const otherSteam=String(76561200000000002n);
let accessState={games:{},steam:{linked:wlSteam,ordinary:otherSteam},counter:0};
let hasWl=true;
let failRoles=false;
let failMember=false;
let unlinkDuringLookup=false;
globalThis.fetch=async url=>{
 if(url.endsWith("/guilds/guild"))return Response.json({owner_id:"owner"});
 if(url.endsWith("/roles"))return failRoles?new Response(null,{status:503}):Response.json([{id:"wl",name:"wl",position:20},{id:"host",name:"Host",position:2}]);
 if(url.endsWith("/members/linked")){
  if(unlinkDuringLookup)delete accessState.steam.linked;
  return failMember?new Response(null,{status:503}):Response.json({roles:hasWl?["wl"]:[]});
 }
 if(url.endsWith("/members/ordinary"))return Response.json({roles:["host"]});
 throw new Error("Unexpected admin request "+url);
};
const accessBot=new Bot({
 storage:{get:async()=>structuredClone(accessState),put:async(_,s)=>{accessState=structuredClone(s)}},
 blockConcurrencyWhile:f=>f(),
},{DISCORD_TOKEN:"test",DISCORD_GUILD_ID:"guild"});
const access=async players=>(await accessBot.fetch(new Request("https://bot/bridge",{method:"POST",body:JSON.stringify({admin_access:true,players})}))).json();
let accessReply=await access([wlSteam,otherSteam]);
assert.equal(accessReply.match,null);
assert.deepEqual(accessReply.admin_steamids,[wlSteam]);
assert.ok(accessReply.admin_valid_until<=Date.now()+30000);
const bridgeStatus=await (await accessBot.fetch(new Request("https://bot/bridge",{method:"POST",body:'{"status":true}'}))).json();
assert.ok(bridgeStatus.bridge_seen_at>0);
assert.equal(bridgeStatus.connected_players,2);
assert.equal(bridgeStatus.wl_role,"wl");
const wlHostAttempt=await accessBot.fetch(new Request("https://bot/",{
 method:"POST",body:JSON.stringify({type:2,id:"wl-host",guild_id:"guild",channel_id:"c",
 member:{user:{id:"linked"},roles:["wl"],permissions:"0"},
 data:{name:"lobby",options:[{name:"modo",value:1}]}}),
}));
assert.match((await wlHostAttempt.json()).data.content,/Apenas o cargo Host/);
hasWl=false;accessBot.wlMembers.get("linked").expires=0;
assert.deepEqual((await access([wlSteam])).admin_steamids,[]);
hasWl=true;accessBot.wlMembers.get("linked").expires=0;
assert.deepEqual((await access([wlSteam])).admin_steamids,[wlSteam]);
failMember=true;accessBot.wlMembers.get("linked").expires=0;
assert.deepEqual((await access([wlSteam])).admin_steamids,[]);
failMember=false;failRoles=true;accessBot.wlRole.expires=0;
assert.deepEqual((await access([wlSteam])).admin_steamids,[]);
failRoles=false;unlinkDuringLookup=true;
assert.deepEqual((await access([wlSteam])).admin_steamids,[]);
assert.equal((await accessBot.fetch(new Request("https://bot/bridge",{method:"POST",body:'{"admin_access":true,"players":["invalid"]}'}))).status,400);
console.log("Cargo WL concedido, revogado e negado em falhas ou desvínculo OK");

let subState={counter:1,steam:{a:wlSteam,b:otherSteam,c:String(76561200000000003n)},games:{l:{id:"l",number:25,host:"a",size:1,channel:"c",message:"m",step:4,stage:"live",players:["a","b"],teams:[["a"],["b"]],names:{a:"A",b:"B"},maps:["de_inferno"]}}};
const subBot=new Bot({
 storage:{get:async()=>structuredClone(subState),put:async(_,s)=>{subState=structuredClone(s)},setAlarm:async()=>{}},
 blockConcurrencyWhile:f=>f(),waitUntil:()=>{},
},{});
const subRequest=(user="a")=>subBot.fetch(new Request("https://bot/",{
 method:"POST",
 body:JSON.stringify({
  type:2,channel_id:"c",member:{user:{id:user},permissions:"0"},
  data:{
   name:"sub",options:[{name:"sai",value:"b"},{name:"entra",value:"c"}],
   resolved:{members:{c:{nick:"Nick do Discord"}},users:{c:{id:"c",username:"conta"}}},
  },
 }),
}));
assert.match((await (await subRequest()).json()).data.content,/sincronização/);
subState.bridgeSeenAt=Date.now();
assert.match((await (await subRequest("b")).json()).data.content,/host ou a moderação/);
assert.match((await (await subRequest()).json()).data.content,/Substituição solicitada/);
assert.deepEqual(subState.games.l.teams,[["a"],["c"]]);
assert.deepEqual(subState.games.l.players,["a","c"]);
assert.equal(subState.games.l.rosterRevision,1);
assert.equal(subState.games.l.names.c,"Nick do Discord");
assert.match((await (await subRequest()).json()).data.content,/Escolha um jogador/);
const roster=await (await subBot.fetch(new Request("https://bot/bridge",{method:"POST",body:"{}"}))).json();
assert.equal(roster.roster_revision,1);
assert.deepEqual(Object.keys(roster.team2.players),[subState.steam.c]);
const ack=()=>subBot.fetch(new Request("https://bot/bridge",{method:"POST",body:JSON.stringify({matchid:25,roster_applied:1})}));
assert.equal((await ack()).status,204);
assert.equal((await ack()).status,204);
assert.equal(subState.games.l.appliedRevision,1);
console.log("Substituição altera escalação, nickname e confirma aplicação sem duplicar OK");

subBot.env.DISCORD_WL_ROLE_ID="wl";
subState.bridgePlayers=[wlSteam,otherSteam,subState.steam.c];
const push=(time="ct",roles=["wl"])=>subBot.fetch(new Request("https://bot/",{
 method:"POST",body:JSON.stringify({type:2,id:"push-"+time,channel_id:"c",
 member:{user:{id:"operator"},roles,permissions:"0"},
 data:{name:"empurrar",options:[{name:"jogador",value:"c"},{name:"time",value:time}],
 resolved:{members:{c:{nick:"Nick do Discord"}},users:{c:{id:"c",username:"conta"}}}},
 }),
}));
assert.match((await (await push("ct",[])).json()).data.content,/cargo wl/);
assert.equal(subState.teamMoves,undefined);
assert.match((await (await push()).json()).data.content,/Movimentação solicitada/);
assert.equal(subState.teamMoves[subState.steam.c].side,"ct");
assert.deepEqual(subState.games.l.teams,[["a"],["c"]]);
const appliedPush=(id,team)=>subBot.fetch(new Request("https://bot/bridge",{
 method:"POST",body:JSON.stringify({team_moves_applied:[{id,steamid:subState.steam.c,team}]}),
}));
assert.equal((await appliedPush("push-ct",0)).status,204);
assert.deepEqual(subState.games.l.teams,[["a","c"],[]]);
assert.equal(subState.games.l.rosterRevision,2);
assert.equal((await appliedPush("push-ct",0)).status,204);
assert.equal(subState.games.l.rosterRevision,2);
assert.match((await (await push("spec")).json()).data.content,/Movimentação solicitada/);
assert.equal((await appliedPush("push-spec",null)).status,204);
assert.deepEqual(subState.games.l.players,["a"]);
assert.equal(subState.games.l.rosterRevision,3);
console.log("Empurrar exige WL/admin, aguarda confirmação e sincroniza CT/T/spec sem duplicar OK");

const registeredMember="100000000000000000";
const secondMember="100000000000000001";
const newSteam=String(76561200000000004n);
let registrationState={counter:0,games:{},steam:{[secondMember]:otherSteam},ratings:{2:{[registeredMember]:{elo:1123,wins:4,losses:2}}}};
const registrationBot=new Bot({
 storage:{get:async()=>structuredClone(registrationState),put:async(_,s)=>{registrationState=structuredClone(s)},setAlarm:async()=>{}},
 blockConcurrencyWhile:f=>f(),waitUntil:()=>{},
},{});
const registerSteam=async({permissions="32",steamid=wlSteam,usuario=registeredMember,bot=false,member=true}={})=>
 (await (await registrationBot.fetch(new Request("https://bot/",{method:"POST",body:JSON.stringify({
  type:2,id:"registration",channel_id:"c",member:{user:{id:"operator"},permissions,roles:["host","wl"]},
  data:{name:"cadastrar",options:[{name:"usuario",value:usuario},{name:"steamid",value:steamid}],
   resolved:{users:{[usuario]:{id:usuario,username:"jogador",bot}},members:member?{[usuario]:{nick:"Nick"}}:{}}},
 })}))).json());
assert.match((await registerSteam({permissions:"0"})).data.content,/Apenas a administração/);
assert.equal(registrationState.steam[registeredMember],undefined);
for(const invalid of ["123","https://steamcommunity.com/profiles/"+wlSteam,"76561197960265728","76561202255233024","1".repeat(17)])
 assert.match((await registerSteam({steamid:invalid})).data.content,/SteamID inválido/);
assert.match((await registerSteam({bot:true})).data.content,/contas de bot/);
assert.match((await registerSteam({member:false})).data.content,/Selecione um membro/);
assert.match((await registerSteam({steamid:otherSteam})).data.content,/vinculado a outro/);
const registered=await registerSteam();
assert.match(registered.data.content,new RegExp("cadastrado para <@"+registeredMember+">"));
assert.equal(registered.data.flags,64);
assert.deepEqual(registered.data.allowed_mentions,{parse:[]});
assert.equal(registrationState.steam[registeredMember],wlSteam);
assert.equal(registrationState.steam[secondMember],otherSteam);
assert.equal(registrationState.steamRegistrations[0].by,"operator");
assert.equal(registrationState.steamRegistrations[0].previous,null);
assert.equal(registrationState.ratings[2][registeredMember].elo,1123);
assert.match((await registerSteam()).data.content,/já está cadastrado/);
assert.equal(registrationState.steamRegistrations.length,1);
for(const stage of ["open","vote","draft","veto","assigned","live"]){
 registrationState.games.l={id:"l",stage,channel:"c",players:[registeredMember]};
 const additionalSteam=String(76561200000000100n+BigInt(["open","vote","draft","veto","assigned","live"].indexOf(stage)));
 assert.match((await registerSteam({steamid:additionalSteam})).data.content,/cadastrado para/);
 assert.equal(registrationState.steam[registeredMember],wlSteam);
 assert.ok(registrationState.steamAccounts[registeredMember].includes(additionalSteam));
}
registrationState.steamAccounts[registeredMember]=[wlSteam];
registrationState.steamRegistrations=registrationState.steamRegistrations.slice(0,1);
registrationState.games.l.stage="done";
assert.match((await registerSteam({permissions:"8",steamid:newSteam})).data.content,/cadastrado para/);
assert.equal(registrationState.steam[registeredMember],wlSteam);
assert.deepEqual(registrationState.steamAccounts[registeredMember],[wlSteam,newSteam]);
assert.equal(registrationState.steamRegistrations[1].previous,wlSteam);
assert.equal(registrationState.ratings[2][registeredMember].elo,1123);
console.log("Cadastro delegado exige administração, valida SteamID e membro, evita duplicidade, protege partidas e preserva rating OK");

const accountCommand=async(name,options=[],actor=registeredMember,permissions="0")=>
 (await (await registrationBot.fetch(new Request("https://bot/",{method:"POST",body:JSON.stringify({
  type:2,id:"accounts",channel_id:"c",member:{user:{id:actor},permissions},data:{name,options},
 })}))).json());
const accountsList=await accountCommand("contas");
assert.ok(accountsList.data.content.includes(wlSteam)&&accountsList.data.content.includes(newSteam));
assert.match((await accountCommand("contas",[{name:"usuario",value:registeredMember}],"outsider")).data.content,/Apenas a administração/);
assert.ok((await accountCommand("contas",[{name:"usuario",value:registeredMember}],"operator","32")).data.content.includes(newSteam));
assert.match((await registerSteam({usuario:secondMember,steamid:newSteam})).data.content,/vinculado a outro/);
assert.match((await registerSteam({usuario:secondMember,steamid:wlSteam})).data.content,/vinculado a outro/);
const ownAlt=String(76561200000000005n);
assert.match((await accountCommand("steam",[{name:"steamid",value:ownAlt}])).data.content,/SteamID cadastrado/);
assert.deepEqual(registrationState.steamAccounts[registeredMember],[wlSteam,newSteam,ownAlt]);
let memberHasWl=true;
let memberLookups=0;
globalThis.fetch=async url=>{
 if(url.endsWith("/roles"))return Response.json([{id:"wl",name:"wl",position:1}]);
 if(url.includes("/members/")){
  memberLookups++;
  return Response.json({roles:url.endsWith("/members/"+registeredMember)&&memberHasWl?["wl"]:[]});
 }
 throw new Error("Unexpected multi-account request "+url);
};
registrationBot.env.DISCORD_TOKEN="test";
registrationBot.env.DISCORD_GUILD_ID="guild";
registrationBot.env.DISCORD_WL_ROLE_ID="wl";
registrationState.games.l={id:"l",number:50,stage:"live",channel:"c",message:"m",size:1,
 players:[registeredMember,secondMember],teams:[[registeredMember],[secondMember]],
 names:{[registeredMember]:"Nick do Discord",[secondMember]:"Rival"},maps:["de_inferno"]};
const multiBridge=async players=>(await (await registrationBot.fetch(new Request("https://bot/bridge",{
 method:"POST",body:JSON.stringify({admin_access:true,players}),
}))).json());
const withAlternate=await multiBridge([newSteam,otherSteam]);
assert.deepEqual(Object.keys(withAlternate.match.team1.players),[newSteam]);
assert.equal(withAlternate.match.team1.players[newSteam],"Nick do Discord");
assert.equal(withAlternate.match.players_per_team,1);
assert.equal(withAlternate.match.min_players_to_ready,1);
assert.equal(withAlternate.match.roster_revision,1);
assert.equal(registrationState.games.l.stage,"live");
assert.deepEqual(registrationState.games.l.players,[registeredMember,secondMember]);
assert.deepEqual(withAlternate.admin_steamids,[newSteam]);
const lookupCount=memberLookups;
const withBoth=await multiBridge([wlSteam,newSteam,otherSteam]);
assert.equal(withBoth.match.roster_revision,1);
assert.deepEqual(Object.keys(withBoth.match.team1.players),[newSteam]);
assert.deepEqual(withBoth.admin_steamids.sort(),[wlSteam,newSteam].sort());
assert.equal(memberLookups,lookupCount);
const originalAgain=await multiBridge([wlSteam,otherSteam]);
assert.deepEqual(Object.keys(originalAgain.match.team1.players),[wlSteam]);
assert.equal(originalAgain.match.roster_revision,2);
assert.equal(registrationState.ratings[2][registeredMember].elo,1123);
memberHasWl=false;
registrationBot.wlMembers.get(registeredMember).expires=0;
assert.deepEqual((await multiBridge([wlSteam,newSteam])).admin_steamids,[]);
assert.match((await accountCommand("unlink",[{name:"steamid",value:wlSteam}])).data.content,/Saia da fila/);
registrationState.games.l.stage="done";
assert.match((await accountCommand("unlink",[{name:"steamid",value:otherSteam}])).data.content,/não está vinculado/);
assert.match((await accountCommand("unlink",[{name:"steamid",value:wlSteam}])).data.content,/Contas restantes: 2/);
assert.deepEqual(registrationState.steamAccounts[registeredMember],[newSteam,ownAlt]);
assert.equal(registrationState.steam[registeredMember],newSteam);
assert.match((await accountCommand("unlink")).data.content,/Todos os SteamIDs/);
assert.equal(registrationState.steam[registeredMember],undefined);
assert.equal(registrationState.steamAccounts[registeredMember],undefined);
assert.equal(registrationState.steam[secondMember],otherSteam);
assert.equal(registrationState.ratings[2][registeredMember].elo,1123);
console.log("Várias contas preservam cadastro antigo, selecionam conta conectada, mantêm uma vaga e rating, revogam WL e permitem desvínculo individual OK");

registrationState.steam[registeredMember]=wlSteam;
registrationState.steamAccounts[registeredMember]=[wlSteam];
registrationState.games.l.stage="live";
registrationState.games.l.rosterRevision=7;
registrationState.bridgePlayers=[newSteam];
const ratingBefore=structuredClone(registrationState.ratings);
const playersBefore=structuredClone(registrationState.games.l.players);
assert.match((await accountCommand("steam",[{name:"steamid",value:newSteam}])).data.content,/fila ou partida/);
assert.match((await registerSteam({steamid:newSteam})).data.content,/cadastrado para/);
assert.equal(registrationState.steam[registeredMember],newSteam);
assert.equal(registrationState.games.l.rosterRevision,8);
assert.equal(registrationState.games.l.stage,"live");
assert.deepEqual(registrationState.games.l.players,playersBefore);
assert.deepEqual(registrationState.ratings[2],ratingBefore[2]);
console.log("Admin cadastra em qualquer fase e sincroniza a conta conectada sem reiniciar a partida; autocadastro mantém proteção OK");

let dropState;
const dropBot=new Bot({
 storage:{get:async()=>structuredClone(dropState),put:async(_,s)=>{dropState=structuredClone(s)},setAlarm:async()=>{}},
 blockConcurrencyWhile:f=>f(),waitUntil:()=>{},
},{});
const dropCall=async(name="drop",options=[{name:"usuario",value:"b"}],actor="a",permissions="0",channel="c")=>
 (await (await dropBot.fetch(new Request("https://bot/",{method:"POST",body:JSON.stringify({
  type:2,id:"drop-test",channel_id:channel,member:{user:{id:actor},permissions},data:{name,options,
   resolved:{users:{new:{id:"new",username:"Substituto"}},members:{new:{nick:"Novo nick"}}}},
 })}))).json());
const freshDrop=stage=>({counter:1,steam:{a:wlSteam,b:otherSteam,new:newSteam},ratings:{2:{b:{elo:1100,wins:2,losses:1}}},
 bridgeSeenAt:Date.now(),teamMoves:{[otherSteam]:{id:"old",discord:"b",matchid:70}},
 games:{l:{id:"l",number:70,host:"a",channel:"c",message:"m",size:2,stage,step:5,
 players:["a","b","c","d"],names:{a:"A",b:"B",c:"C",d:"D"},teams:[["a","b"],["c","d"]],
 votes:{a:"b",b:"a"},maps:["de_inferno"],deadline:Date.now()+30000,order:[0,1],left:["b","d"],turn:0,rosterRevision:2}}});
for(const stage of ["open","vote","draft","veto"]){
 dropState=freshDrop(stage);
 assert.match((await dropCall("drop",undefined,"outsider")).data.content,/Apenas o host/);
 assert.equal(dropState.games.l.players.length,4);
 assert.match((await dropCall()).data.content,/removido da fila/);
 const g=dropState.games.l;
 assert.deepEqual(g.players,["a","c","d"]);
 assert.equal(g.stage,"open");assert.equal(g.step,6);
 assert.equal(g.teams,undefined);assert.equal(g.deadline,undefined);
 assert.deepEqual(g.votes,{});assert.equal(g.names.b,undefined);
 assert.ok(g.refreshAt<=Date.now());
 assert.equal(dropState.steam.b,otherSteam);assert.equal(dropState.ratings[2].b.elo,1100);
 assert.match((await dropCall()).data.content,/não está em nenhuma fila/);
}
for(const stage of ["assigned","live"]){
 dropState=freshDrop(stage);
 assert.match((await dropCall("drop",undefined,"moderator","8","another-channel")).data.content,/removido da escalação/);
 const g=dropState.games.l;
 assert.equal(g.stage,stage);assert.equal(g.number,70);
 assert.deepEqual(g.teams,[["a"],["c","d"]]);
 assert.equal(g.rosterRevision,3);assert.equal(g.dropped.b.team,0);
 assert.equal(dropState.teamMoves[otherSteam],undefined);
 assert.equal(dropState.ratings[2].b.elo,1100);
 const currentMatch=await (await dropBot.fetch(new Request("https://bot/bridge",{method:"POST",body:"{}"}))).json();
 assert.deepEqual(Object.keys(currentMatch.team1.players),[wlSteam]);
 assert.equal(currentMatch.players_per_team,2);
 assert.match((await dropCall("sub",[{name:"sai",value:"b"},{name:"entra",value:"new"}])).data.content,/Substituição solicitada/);
 assert.deepEqual(dropState.games.l.teams,[["a","new"],["c","d"]]);
 assert.equal(dropState.games.l.dropped.b,undefined);
 assert.equal(dropState.games.l.rosterRevision,4);
 assert.equal(dropState.games.l.names.new,"Novo nick");
}
dropState=freshDrop("done");
assert.match((await dropCall()).data.content,/não está em nenhuma fila/);
assert.equal(dropState.games.l.players.length,4);
console.log("Drop valida host/admin, reabre a fila nas fases de escolha, sincroniza escalação ativa e permite repor a vaga com /sub OK");

for(const adminBridge of [false,true]){
 let legacy={counter:1,steam:{},games:{l:{id:"l",host:"a",size:2,stage:"draft",step:9,channel:"c",message:"m",
  players:["a","b","c","d"],names:{a:"A",b:"B",c:"C",d:"D"},teams:[["a","b"],["c"]],
  left:["d"],order:[1],maps:["de_inferno","de_mirage"],deadline:Date.now()+60000}}};
 const pendingBot=new Bot({
  storage:{get:async()=>structuredClone(legacy),put:async(_,s)=>{legacy=structuredClone(s)},setAlarm:async()=>{}},
  blockConcurrencyWhile:f=>f(),waitUntil:()=>{},
 },{});
 const poll=()=>pendingBot.fetch(new Request("https://bot/bridge",{method:"POST",body:JSON.stringify(adminBridge?{admin_access:true,players:[]}:{})}));
 assert.equal((await poll()).status,200);
 assert.equal(legacy.games.l.stage,"veto");
 assert.deepEqual(legacy.games.l.teams,[["a","b"],["c","d"]]);
 assert.deepEqual(legacy.games.l.left,[]);assert.deepEqual(legacy.games.l.order,[]);
 assert.equal(legacy.games.l.step,10);
 await poll();assert.equal(legacy.games.l.step,10);
}
console.log("Último jogador entra automaticamente em todos os modos; filas antigas são corrigidas sem clique ou espera do prazo OK");

globalThis.fetch=async url=>Response.json(url.endsWith("/roles")?
 [{id:"host",name:"Host",position:2}]:{owner_id:"a"});
let queueState={counter:1,steam:{a:wlSteam,b:otherSteam,c:newSteam},games:{current:{
 id:"current",number:1,size:1,stage:"live",step:5,channel:"same",message:"current-message",host:"a",
 players:["a","b"],teams:[["a"],["b"]],names:{a:"A",b:"B"},maps:["de_dust2"],
}}};
const queueCtx={storage:{get:async()=>structuredClone(queueState),put:async(_,s)=>{queueState=structuredClone(s)},setAlarm:async()=>{}},
 blockConcurrencyWhile:f=>f(),waitUntil:()=>{}};
const queueBot=new Bot(queueCtx,{CS2_ADDRESS:"example.test:27115"});
const queuedSend=async(data,user="c",type=2,id="next",channel="same")=>
 (await (await queueBot.fetch(new Request("https://bot/",{method:"POST",body:JSON.stringify({
  type,id,guild_id:"guild",channel_id:channel,member:{user:{id:user,username:user},roles:["host"],permissions:"0"},
  message:{id:"next-message"},data,
 })}))).json());
const queuedButton=(action,user)=>queuedSend({custom_id:"next:"+queueState.games.next.step+":"+action},user,3);
const queuedBridge=body=>queueBot.fetch(new Request("https://bot/bridge",{method:"POST",body:JSON.stringify(body)}));
const createNext=await queuedSend({name:"lobby",options:[{name:"modo",value:1}]});
assert.match(createNext.data.embeds[0].description,/Próxima partida/);
assert.equal(queueState.games.next.queuePosition,2);
assert.equal(queueState.games.current.stage,"live");
assert.match((await queuedSend({name:"lobby",options:[{name:"modo",value:5}]},"c",2,"third","elsewhere")).data.content,/duas partidas/);
assert.equal(Object.keys(queueState.games).length,2);
assert.equal((await queuedButton("join","a")).type,7);
assert.equal((await queuedButton("leave","a")).type,7);
assert.deepEqual(queueState.games.current.players,["a","b"]);
assert.equal((await queuedButton("join","a")).type,7);
assert.equal((await queuedButton("join","b")).type,7);
assert.deepEqual(queueState.games.current.players,["a","b"]);
assert.deepEqual(queueState.games.next.players,["a","b"]);
while(queueState.games.next.stage==="veto"){
 const next=queueState.games.next;
 await queuedButton("veto:"+next.maps[0],next.teams[next.turn][0]);
}
assert.equal(queueState.games.next.stage,"assigned");
const cardWaiting=await queuedSend({custom_id:"next:-1:ranking"},"a",3);
assert.equal(cardWaiting.type,7);
assert.ok(!cardWaiting.data.embeds[0].description.includes("connect example.test"));
assert.ok(!cardWaiting.data.components.flatMap(row=>row.components).some(c=>["Liberar","Exportar","Conectar"].includes(c.label)));
assert.match((await queuedSend({name:"liberar"})).data.content,/servidor ocupado/);
assert.match((await queuedSend({name:"exportar"})).data.content,/próxima partida/);
assert.equal((await (await queuedBridge({})).json()).matchid,1);
assert.equal((await (await queuedBridge({admin_access:true,players:[]})).json()).match.matchid,1);
assert.equal((await queuedBridge({ready:2,map:queueState.games.next.maps[0]})).status,409);
const twoFull=structuredClone(queueState);
assert.match((await queuedSend({name:"drop",options:[{name:"usuario",value:"a"}]})).data.content,/removido da escalação/);
assert.deepEqual(queueState.games.current.players,["a","b"]);
assert.deepEqual(queueState.games.next.players,["b"]);
queueState=twoFull;
assert.match((await queuedSend({name:"resultado",options:[{name:"blue",value:13},{name:"red",value:8}]},"a")).data.content,/registrados/);
assert.equal(queueState.games.current.stage,"done");
assert.equal(queueState.games.next.stage,"assigned");
queueState=structuredClone(twoFull);
const firstResult={result:{matchid:1,map:"de_dust2",blue:13,red:8}};
assert.equal((await queuedBridge(firstResult)).status,204);
assert.equal(queueState.games.current.stage,"done");
assert.equal(queueState.games.next.queuePosition,1);
assert.equal(queueState.games.next.stage,"assigned");
assert.equal((await (await queuedBridge({})).json()).matchid,2);
assert.equal((await (await queuedBridge({admin_access:true,players:[]})).json()).match.matchid,2);
assert.equal((await queuedBridge(firstResult)).status,204);
assert.equal(queueState.leagueRatings[1].a.elo,1016);
assert.equal(queueState.leagueRatings[1].b.elo,984);
assert.equal((await queuedBridge({ready:2,map:queueState.games.next.maps[0]})).status,204);
assert.equal(queueState.games.next.stage,"live");
assert.equal((await queuedSend({name:"lobby",options:[{name:"modo",value:5}]},"c",2,"third")).type,4);
assert.equal(queueState.games.third.queuePosition,2);
assert.equal(Object.values(queueState.games).filter(g=>!["done","closed"].includes(g.stage)).length,2);
console.log("Dois hosts no mesmo canal: jogadores da partida entram na próxima, limite de dois e liberação sequencial automática OK");

let fifoState={games:{
 head:{id:"head",number:10,size:1,stage:"open",step:0,host:"owner",channel:"fifo",players:["a"],names:{a:"A"},votes:{}},
 tail:{id:"tail",number:11,size:1,stage:"assigned",step:3,host:"owner",channel:"fifo",players:["b","c"],teams:[["b"],["c"]],names:{b:"B",c:"C"},maps:["de_mirage"]},
},steam:{a:wlSteam,b:otherSteam,c:newSteam},counter:11};
const fifoBot=new Bot({storage:{get:async()=>structuredClone(fifoState),put:async(_,s)=>{fifoState=structuredClone(s)},setAlarm:async()=>{}},
 blockConcurrencyWhile:f=>f(),waitUntil:()=>{}},{});
const fifoPoll=()=>fifoBot.fetch(new Request("https://bot/bridge",{method:"POST",body:"{}"}));
assert.equal(await (await fifoPoll()).json(),null);
const closeHead=await fifoBot.fetch(new Request("https://bot/",{method:"POST",body:JSON.stringify({
 type:2,channel_id:"fifo",member:{user:{id:"owner"},permissions:"0"},data:{name:"cancelar"},
})}));
assert.match((await closeHead.json()).data.content,/encerrado/);
assert.equal((await (await fifoPoll()).json()).matchid,11);
console.log("A ordem de criação é respeitada mesmo quando o segundo lobby termina os vetos primeiro OK");

const cleanChannel="100000000000000002";
const snowflake=BigInt(Date.now()-1420070400000)<<22n;
const activeCard=(snowflake-100n).toString(),waitingCard=(snowflake-90n).toString();
const ordinary=(snowflake-80n).toString(),finishedCard=(snowflake-70n).toString();
const protectedState={games:{
 active:{id:"live-card",channel:cleanChannel,stage:"live",message:activeCard},
 waiting:{id:"waiting-card",channel:cleanChannel,stage:"open"},
 finished:{id:"finished-card",channel:cleanChannel,stage:"done",message:finishedCard},
}};
const deleted=[];let cleanPages=0;
globalThis.fetch=async(url,init)=>{
 if(init.method==="GET")return Response.json(cleanPages++?[]:[
  {id:activeCard},{id:waitingCard,components:[{components:[{custom_id:"waiting-card:0:join"}]}]},
  {id:ordinary},{id:finishedCard},
 ]);
 if(init.method==="POST"&&url.endsWith("/bulk-delete"))deleted.push(...JSON.parse(init.body).messages);
 else if(init.method==="DELETE")deleted.push(url.split("/").at(-1));
 else throw new Error("Unexpected queue cleanup request "+url);
 return new Response(null,{status:204});
};
await new Bot({storage:{get:async()=>protectedState}},{DISCORD_TOKEN:"test"}).cleanHost(cleanChannel,(snowflake+100n).toString());
assert.deepEqual(deleted.sort(),[ordinary,finishedCard].sort());
assert.ok(!deleted.includes(activeCard)&&!deleted.includes(waitingCard));
console.log("Limpeza do canal preserva cards ativos e em espera, inclusive antes do primeiro join OK");

{
 let stored={games:{s:{id:"s",number:80,size:1,stage:"live",maps:["de_mirage"],players:["a","b"],teams:[["a"],["b"]]}}};
 const bot=new Bot({storage:{get:async()=>structuredClone(stored),put:async(_,value)=>{stored=structuredClone(value)},setAlarm:async()=>{}},
   blockConcurrencyWhile:callback=>callback(),waitUntil:()=>{}},{});
 const submit=(forfeitTeam)=>bot.fetch(new Request("https://local/bridge",{method:"POST",
   body:JSON.stringify({result:{matchid:80,map:"de_mirage",blue:5,red:5,forfeitTeam}})}));
 assert.equal((await submit(3)).status,409);
 assert.equal((await submit(null)).status,409);
 assert.equal((await submit(1)).status,204);
 assert.equal((await submit(1)).status,204);
 assert.equal(stored.games.s.winner,1);
 assert.equal(stored.games.s.score,"5 × 5 · Desistência do Time A");
 assert.equal(stored.leagueRatings[1].a.losses,1);
 assert.equal(stored.leagueRatings[1].b.wins,1);
}

{
 const game={id:"queue-60",number:60,size:5,stage:"done",channel:"host",message:"missing",
   maps:["cs_office"],score:"5 × 13",winner:1,results:[
     [{id:"1",before:1000,after:984}],[{id:"2",before:1000,after:1016}],
   ],resultPublishAt:Date.now()-1};
 let stored={games:{[game.id]:game}};
 const bot=new Bot({storage:{get:async()=>structuredClone(stored),put:async(_,value)=>{stored=structuredClone(value)},setAlarm:async()=>{}},
   blockConcurrencyWhile:callback=>callback()},{DISCORD_TOKEN:"test",HISTORY_CHANNELS:'{"5":"history"}'});
 let historyAttempts=0;
 const published=[];
 bot.discordRequest=async(path,method,body)=>{
   if(method==="PATCH")throw Object.assign(new Error("Unknown Message"),{status:404});
   if(path==="channels/history/messages"&&++historyAttempts===1)throw Object.assign(new Error("Unavailable"),{status:503});
   published.push([path,body]);
   return Response.json({});
 };
 await bot.alarm();
 assert.equal(stored.games[game.id].resultHostSent,true);
 assert.equal(stored.games[game.id].resultHistorySent,undefined);
 stored.games[game.id].resultPublishAt=Date.now()-1;
 await bot.alarm();
 assert.deepEqual(published.map(([path])=>path),["channels/host/messages","channels/history/messages"]);
 assert.match(published[0][1].embeds[0].title,/#60 · cs_office · 5 × 13/);
 assert.equal(stored.games[game.id].resultPublishAt,undefined);
}
