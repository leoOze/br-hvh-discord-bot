import { DurableObject } from "cloudflare:workers";
const answer = (content, data = {}) => Response.json({type:4,data:{content,flags:64,...data}});
const pool = ["de_mirage","de_inferno","de_dust2","de_anubis","de_overpass","de_train","cs_office","cs_italy"];
const pool5v5 = ["de_dust2","de_inferno","de_vertigo","cs_office","de_mirage","cs_italy","de_overpass","de_train"];
const pool2v2 = ["de_overpass","de_poseidon","de_inferno","de_nuke","de_vertigo","de_eldorado"];
const pool3v3 = ["de_dust2","de_inferno","de_vertigo","cs_office","cs_italy","de_train"];
const choose = a => a[Math.floor(Math.random()*a.length)];
const hasTurn = g => ["vote","draft","veto"].includes(g.stage);
const finalDraftPick = g => g.stage==="draft"&&g.left?.length===1&&g.order?.length===1;
const ongoing = g => !["done","closed"].includes(g.stage);
function queueOrder(state){
  return Object.values(state.games).filter(ongoing).sort((a,b)=>
    Number(b.stage==="live")-Number(a.stage==="live")||(a.number??0)-(b.number??0));
}
function serverGame(state){
  const first=queueOrder(state)[0];
  return first&&["assigned","live"].includes(first.stage)?first:null;
}
function syncQueue(state){
  let changed=false;
  for(const [index,game] of queueOrder(state).entries()){
    if(game.queuePosition===index+1)continue;
    game.queuePosition=index+1;
    if(game.message)game.refreshAt=Date.now();
    changed=true;
  }
  for(const game of Object.values(state.games))if(!ongoing(game)){
    delete game.queuePosition;
    delete game.refreshAt;
  }
  return changed;
}
function occupiedElsewhere(state,game,user){
  const current=serverGame(state);
  return Object.values(state.games).some(other=>other.id!==game.id&&ongoing(other)&&other.players?.includes(user)&&
    other.id!==current?.id&&game.id!==current?.id);
}
const teamSize = g => g.teamSize??g.size;
const matchMode = g => `${teamSize(g)}v${teamSize(g)}`;
const canStart4v4 = g => g.stage==="open"&&g.size===5&&g.players.length===8;
function validSteamId(value) {
  return typeof value==="string" && /^\d{17}$/.test(value) &&
    BigInt(value)>76561197960265728n && BigInt(value)<=76561202255233023n;
}
function steamIds(state,user) {
  return [...new Set([...(state.steamAccounts?.[user]??[]),state.steam?.[user]].filter(validSteamId))];
}
const steamUsers = state => [...new Set([...Object.keys(state.steam??{}),...Object.keys(state.steamAccounts??{})])];
function selectSteamAccount(state,user,steam) {
  if(state.steam[user]===steam)return false;
  state.steam[user]=steam;
  let rosterChanged=false;
  for(const game of Object.values(state.games)){
    if(!["assigned","live"].includes(game.stage)||!game.players.includes(user))continue;
    game.rosterRevision=(game.rosterRevision??0)+1;
    game.refreshAt=Date.now();
    rosterChanged=true;
  }
  return rosterChanged;
}
function useConnectedAccounts(state,connected) {
  let rosterChanged=false;
  for(const user of steamUsers(state)){
    const accounts=steamIds(state,user);
    if(connected.has(state.steam[user]))continue;
    const steam=accounts.find(id=>connected.has(id));
    if(!steam||steam===state.steam[user])continue;
    rosterChanged=selectSteamAccount(state,user,steam)||rosterChanged;
  }
  return rosterChanged;
}
const tag = id => "<@"+id+">";
const connectCommand = env => env.CS2_ADDRESS
  ? (env.CS2_PASSWORD ? 'password "' + env.CS2_PASSWORD + '"; ' : "") + "connect " + env.CS2_ADDRESS
  : "O endereço do servidor ainda não foi configurado.";

function refreshConnectionCard(state, env) {
  const game = serverGame(state);
  if (!env.DISCORD_TOKEN || !game?.message || game.refreshAt || game.cardAddress === (env.CS2_ADDRESS ?? "")) return false;
  game.refreshAt = Date.now();
  return true;
}
function captainVotes(game) {
  return Object.entries(game.votes ?? {})
    .filter(([voter, candidate]) => voter !== candidate &&
      game.players.includes(voter) && game.players.includes(candidate))
    .map(([, candidate]) => candidate);
}

function advance(g, choice) {
  if(g.stage==="vote"){
    const votes=captainVotes(g);
    const candidates=g.players.map(id=>({id,n:votes.filter(v=>v===id).length,t:Math.random()}))
      .sort((a,b)=>b.n-a.n||a.t-b.t).map(x=>x.id);
    g.teams=[[candidates[0]],[candidates[1]]];
    g.left=candidates.slice(2);
    const draftOrder=[0,1,1,0];
    g.order=Array.from(g.left,(_,pick)=>draftOrder[pick%draftOrder.length]);
    g.stage="draft";
  } else if(g.stage==="draft"){
    const player=choice??choose(g.left);
    g.teams[g.order.shift()].push(player);
    g.left=g.left.filter(id=>id!==player);
    if(finalDraftPick(g))g.teams[g.order.shift()].push(g.left.shift());
    if(!g.left.length) veto(g);
  } else if(g.stage==="veto"){
    const map=choice??choose(g.maps);
    g.maps=g.maps.filter(m=>m!==map);
    g.turn=1-g.turn;
    if(g.maps.length===1) g.stage="assigned";
  }
  g.deadline=Date.now()+30000;
  g.step++;
}
function veto(g){
  g.stage="veto";
  g.turn=Math.random()<.5?0:1;
  g.deadline=Date.now()+30000;
}
function finishPendingDrafts(state){
  let changed=false;
  for(const game of Object.values(state.games)){
    if(!finalDraftPick(game))continue;
    advance(game);
    game.refreshAt=Date.now();
    changed=true;
  }
  return changed;
}
function configuredMapPool(size,env){
  let maps;
  try {
    maps=env.MAP_POOL?JSON.parse(env.MAP_POOL):[...(size===5?pool5v5:size===3?pool3v3:size===2?pool2v2:pool)];
  } catch { return null; }
  if(!Array.isArray(maps)||maps.length<2||maps.length>25||new Set(maps).size!==maps.length||maps.some(m=>typeof m!=="string"||!/^(de|cs)_[a-z0-9_]+$/.test(m)))return null;
  return maps;
}
function startLobby(g,env){
  const maps = configuredMapPool(g.size,env);
  if (!maps) return false;
  g.originalMapPool = maps;
  g.maps=maps;
  g.teamSize=g.players.length/2;
  if(g.teamSize===1){g.teams=g.players.map(p=>[p]);veto(g);}
  else {g.stage="vote";g.deadline=Date.now()+30000;}
  g.step++;
  return true;
}

const permanentModes = [1, 2, 5];

const queuePanelVersion = 2;

function queuePanel(size, queue) {
  const count = queue.entries.length;
  const capacity = size * 2;
  const vacancies = Math.max(0, capacity - count);
  const width = String(capacity).length;
  const names = queue.entries.map(entry => String(entry.name || entry.user)
    .replace(/@/g, "＠").replace(/[<>`]/g, "").replace(/\s+/g, " ").trim().slice(0, 80) || "Jogador");
  const lines = Array.from({ length: capacity }, (_, index) =>
    `${String(index + 1).padStart(width, "0")}.  ${names[index] ?? "────────"}`);
  if (count > capacity) {
    lines.push("", "Próximos na fila:");
    let listed = capacity;
    for (const name of names.slice(capacity)) {
      const line = `${listed + 1}.  ${name}`;
      if (lines.join("\n").length + line.length + 1 > 3400) break;
      lines.push(line);
      listed++;
    }
    if (listed < count) lines.push(`… e mais ${count - listed}`);
  }
  return {
    embeds: [{
      title: `Fila permanente · ${size}v${size}`,
      description: `\`${count} buscando\` · **${vacancies} ${vacancies === 1 ? "vaga livre" : "vagas livres"}** · ${capacity} por partida\nA seleção segue a ordem de chegada. Vincule seu SteamID64 com /steam.\n\n**Vagas da fila**\n\`\`\`\n${lines.join("\n")}\n\`\`\``,
      color: 0x29cf82,
    }],
    components: [{ type: 1, components: [
      { type: 2, style: 3, label: "Entrar na fila", custom_id: `fila:${size}:entrar:${queue.panel}` },
      { type: 2, style: 2, label: "Sair da fila", custom_id: `fila:${size}:sair:${queue.panel}` },
      { type: 2, style: 2, label: "Minha busca", custom_id: `fila:${size}:status:${queue.panel}` },
    ] }],
    allowed_mentions: { parse: [] },
  };
}

function queueSearchStatus(size, queue, user) {
  const entry = queue.entries.find(item => item.user === user);
  const summary = `${size}v${size} · ${queue.entries.length} buscando.`;
  if (!entry) return answer(`Você está fora desta fila. ${summary}`);
  const elapsed = Math.max(0, Math.floor((Date.now() - (entry.joinedAt ?? Date.now())) / 1000));
  const time = elapsed < 60 ? `${elapsed}s` : `${Math.floor(elapsed / 60)}min ${elapsed % 60}s`;
  const average = queue.waitSamples?.length
    ? ` Média recente: ${Math.round(queue.waitSamples.reduce((total, sample) => total + sample, 0) / queue.waitSamples.length)}s.`
    : "";
  return answer(`Buscando há ${time}. ${summary}${average}`);
}

function formQueuedMatch(state, env) {
  const games = queueOrder(state);
  // Reserve at most one lobby behind the match that currently owns the CS2 server.
  if (games.length && (games.length >= 2 || !serverGame(state))) return false;
  const candidates = permanentModes.flatMap(size => {
    const queue = state.permanentQueues?.[size];
    if (!queue) return [];
    const players = queue.entries.filter(entry => validSteamId(state.steam?.[entry.user])).slice(0, size * 2);
    return players.length === size * 2 ? [{ size, queue, players }] : [];
  });
  candidates.sort((a, b) => a.players.at(-1).sequence - b.players.at(-1).sequence);
  const next = candidates[0];
  if (!next) return false;
  const number = state.counter + 1;
  const game = {
    id: `queue-${number}`, number, host: null, channel: next.queue.channel,
    size: next.size, players: next.players.map(entry => entry.user),
    names: Object.fromEntries(next.players.map(entry => [entry.user, entry.name])),
    votes: {}, stage: "open", step: 0,
  };
  if (!startLobby(game, env)) return false;
  state.counter = number;
  game.publishAt = Date.now();
  state.games[game.id] = game;
  const selected = new Set(game.players);
  const finishedAt = Date.now();
  const waits = next.players.filter(entry => Number.isFinite(entry.joinedAt))
    .map(entry => Math.max(0, (finishedAt - entry.joinedAt) / 1000));
  next.queue.waitSamples = [...(next.queue.waitSamples ?? []), ...waits].slice(-40);
  next.queue.entries = next.queue.entries.filter(entry => !selected.has(entry.user));
  next.queue.refreshAt = Date.now();
  return true;
}
function card(g,env){
  const id=action=>g.id+":"+g.step+":"+action;
  const active=hasTurn(g);
  const team=g.stage==="draft"?g.order[0]:g.turn;
  const options=g.stage==="vote"?g.players:g.stage==="draft"?g.left:g.maps;
  const names={vote:"Votar no capitão",draft:"Escolher jogador",veto:"Banir mapa",assigned:"Mapa definido",live:"Partida liberada",closed:"Encerrado",done:"Resultado"};
  let description=g.players.length+"/"+(2*teamSize(g))+" jogadores · Host "+tag(g.host);
  if(g.queuePosition>1)description+="\n**Próxima partida · aguardando o servidor liberar.** Pode entrar na fila e preparar os times e vetos.";
  if(g.stage==="open") description+="\n"+Array.from({length:g.size*2},(_,i)=>(i+1)+". "+(g.players[i]?tag(g.players[i]):"—")).join("\n");
  if(g.teams) description+="\nTime A "+g.teams[0].map(tag).join(" ")+"\nTime B "+g.teams[1].map(tag).join(" ");
  if(g.rosterRevision&&g.appliedRevision!==g.rosterRevision)description+="\nAguardando sincronização da substituição no CS2.";
  if(active){
    const turn=g.stage==="vote"?captainVotes(g).length+"/"+g.players.length+" votos":
      "Vez do capitão do Time "+(team===0?"A":"B")+": "+tag(g.teams[team][0]);
    description+="\n"+turn+" · <t:"+Math.floor(g.deadline/1000)+":R>";
  }
  if(["assigned","live","done"].includes(g.stage)) description+="\n**Mapa:** "+g.maps[0]+(g.score?" · "+g.score:"");
  if(g.stage==="assigned"||g.stage==="live"){
    if(g.stage==="assigned")description+="\nAguarde a liberação da partida para entrar.";
    if(!(g.queuePosition>1))description+="\n```\n"+connectCommand(env)+"\n```";
  }
  const lobbyVoice=voiceRooms(env)[g.size]?.[0];
  if(lobbyVoice&&["open","vote","draft","veto","assigned"].includes(g.stage)){
    description+="\nAguarde em <#"+lobbyVoice+">. O bot move os jogadores quando a partida for liberada.";
  }
  const components=[];
  if(g.stage==="open"){
    const controls=[["Entrar","join",3],["Sair","leave",4],["Fechar","close",2]];
    if(canStart4v4(g))controls.push(["Forçar início 4v4","start4v4",1]);
    components.push({type:1,components:controls.map(([label,action,style])=>({type:2,label,style,custom_id:id(action)}))});
  }
  const buttons = active ? options.slice(0,15).map(value=>[g.names[value]??value,g.stage+":"+value]) : [];

  if(g.stage==="assigned"&&!(g.queuePosition>1))buttons.push(["Exportar","exportar"],["Liberar","liberar"]);
  if(g.stage==="live")buttons.push(["Conectar","conectar"],["Placar","score"]);
  if(["assigned","live"].includes(g.stage))buttons.push(["Cancelar","cancelar"]);
  if(active&&options.length>15){
    buttons.splice(0,15);
    components.push({type:1,components:[{type:3,custom_id:id(g.stage),placeholder:names[g.stage],options:options.map(value=>({value,label:value}))}]});
  }
  for(let n=0;n<buttons.length;n+=5)components.push({type:1,components:buttons.slice(n,n+5).map(([label,action])=>({type:2,label:label.slice(0,80),style:2,custom_id:id(action)}))});
  if(g.stage!=="veto") components.push({type:1,components:[["Meu rating","rating"],["Ranking","ranking"]].map(([label,action])=>({type:2,label,style:2,custom_id:id(action)}))});
  return {embeds:[{title:"Lobby "+matchMode(g)+(g.number?" · #"+g.number:"")+(names[g.stage]?" · "+names[g.stage]:""),description,color:0xe68a22}],components,allowed_mentions:{parse:[]}};
}
async function canHost(interaction, env) {
  const guildId=interaction.guild_id;
  const headers={Authorization:"Bot "+env.DISCORD_TOKEN};
  const request=path=>fetch("https://discord.com/api/v10/guilds/"+guildId+path,{
    headers,signal:AbortSignal.timeout(1500),
  });
  try {
    const [guildResponse,rolesResponse]=await Promise.all([request(""),request("/roles")]);
    if(!guildResponse.ok||!rolesResponse.ok)return false;
    const [guild,roles]=await Promise.all([guildResponse.json(),rolesResponse.json()]);
    if(guild.owner_id===interaction.member.user.id)return true;
    const hosts=roles.filter(role=>role.name.trim().toLowerCase()==="host");
    if(hosts.length!==1)return false;
    const host=hosts[0];
    return roles.some(role=>role.id!==env.DISCORD_WL_ROLE_ID&&role.name.trim().toLowerCase()!=="wl"&&interaction.member.roles?.includes(role.id)&&
      (role.id===host.id||role.position>host.position||
      (role.position===host.position&&BigInt(role.id)<BigInt(host.id))));
  } catch {
    return false;
  }
}

function matchConfig(g,s){
  const [team1,team2]=g.teams.map((team,n)=>({
    name:n?"Time B":"Time A",players:Object.fromEntries(team.map(id=>[s.steam[id],g.names[id]]))
  }));
  return {matchid:g.number,num_maps:1,maplist:g.maps,map_sides:["knife"],skip_veto:true,
    wingman:g.size===2,roster_revision:g.rosterRevision??0,
    players_per_team:teamSize(g),min_players_to_ready:teamSize(g),team1,team2};
}

const historyChannels = env => JSON.parse(env.HISTORY_CHANNELS || '{}');
const hostChannels = env => new Set(JSON.parse(env.HOST_CHANNELS || '[]'));

function resultCard(g){
  return {allowed_mentions:{parse:[]},embeds:[{
    title:matchMode(g)+" · #"+g.number+" · "+g.maps[0]+" · "+g.score,
    fields:g.results.map((team,n)=>({
      name:"Time "+(n===0?"A":"B")+" · "+(n===g.winner?"Vitória":"Derrota"),
      value:team.map(({id,before,after})=>tag(id)+" · "+before+" → "+after+
        " Elo ("+(after>=before?"+":"")+(after-before)+")").join("\n")||"Sem jogadores na escalação final.",
    })),
  }]};
}

const voiceRooms = env => JSON.parse(env.VOICE_ROOMS || '{}');

function validScore(blue,red,forfeitTeam=null){
  return [blue,red].every(score=>Number.isInteger(score)&&score>=0&&score<=200) &&
    (forfeitTeam==null ? blue!==red : [1,2].includes(forfeitTeam));
}

function ratingTable(state, size) {
  const all = state.leagueRatings ??= {};
  return all[size] ??= {};
}

function finishResult(state,g,blue,red,forfeitTeam=null){
  const table=ratingTable(state,g.size);
  const winner=forfeitTeam==null ? (blue>red?0:1) : 2-forfeitTeam;
  const avg=g.teams.map(t=>t.length?t.reduce((sum,id)=>sum+(table[id]?.elo??1000),0)/t.length:1000);
  const delta=Math.max(1,Math.round(32*(1-1/(1+10**((avg[1-winner]-avg[winner])/400)))));
  g.winner=winner;
  g.results=g.teams.map((team,n)=>team.map(id=>{
    const r=table[id]??={elo:1000,wins:0,losses:0};
    const before=r.elo;
    r.elo=Math.max(0,r.elo+(n===winner?delta:-delta));
    if(n===winner)r.wins++;else r.losses++;
    return {id,before,after:r.elo};
  }));
  g.score=blue+" × "+red;
  if(forfeitTeam!=null)g.score+=` · Desistência do Time ${forfeitTeam===1?"A":"B"}`;
  g.leagueRated=true;
  g.stage="done";
  g.resultPublishAt=Date.now();
}

export class Bot extends DurableObject {
  async fetch(request){
    const i=await request.json();
    const siteRequest = new URL(request.url).pathname === "/site-api";
    if (siteRequest) {
      const user = String(i.user ?? "");
      if (!/^\d{17,20}$/.test(user))
        return Response.json({error:"Entre com Discord para acessar."},{status:401});
      if (!this.env.DISCORD_GUILD_ID || !this.env.DISCORD_TOKEN)
        return Response.json({error:"A verificação do Discord está indisponível."},{status:503});
      try {
        const response = await this.discordRequest(`guilds/${this.env.DISCORD_GUILD_ID}/members/${user}`, "GET", undefined, 4000);
        const member = await response.json();
        if (member.pending)
          return Response.json({error:"Conclua a entrada no servidor do Discord.",code:"guild_required"},{status:403});
      } catch (error) {
        if (error.status === 404)
          return Response.json({error:"Entre no servidor do Discord para acessar.",code:"guild_required"},{status:403});
        return Response.json({error:"Não foi possível verificar seu acesso pelo Discord agora."},{status:503});
      }
      if (i.action === "membership") return Response.json({member:true});
    }
    if(new URL(request.url).pathname==="/bridge"&&i.admin_access===true)
      return this.bridgeAdminAccess(i);
    return this.ctx.blockConcurrencyWhile(async()=>{
      const s=await this.ctx.storage.get("state")??{games:{},steam:{},counter:0};
      const draftsChanged=finishPendingDrafts(s);
      let panelsChanged = false;
      for (const queue of Object.values(s.permanentQueues ?? {})) {
        if (!queue.message || queue.layoutVersion === queuePanelVersion || queue.refreshAt) continue;
        queue.refreshAt = Date.now();
        panelsChanged = true;
      }
      const formedMatch = siteRequest && i.action === "site-state" && formQueuedMatch(s,this.env);
      const queueChanged = syncQueue(s);
      const connectionChanged = refreshConnectionCard(s,this.env);
      if(queueChanged||draftsChanged||panelsChanged||connectionChanged||formedMatch){
        await this.ctx.storage.put("state",s);
        await this.scheduleTurns(s);
      }
      if(siteRequest){
        const size=Number(i.mode);
        if(i.action==="site-state"){
          if(![2,5].includes(size))return Response.json({error:"Modo inválido."},{status:400});
          const names={...(s.userNames??{})};
          for(const game of Object.values(s.games).sort((a,b)=>(a.number??0)-(b.number??0)))
            Object.assign(names,game.names??{});
          const players=Object.entries(s.leagueRatings?.[size]??{})
            .map(([id,r])=>({id,name:names[id]??"Jogador",elo:r.elo??1000,wins:r.wins??0,losses:r.losses??0}))
            .sort((a,b)=>b.elo-a.elo||b.wins-a.wins||a.id.localeCompare(b.id)).slice(0,100);
          const queue=s.permanentQueues?.[size];
          const entries=queue?.entries?.map(entry=>({id:entry.user,name:entry.name??names[entry.user]??"Jogador"}))??[];
          const user = String(i.user ?? "");
          const match = user && queueOrder(s).find(game => game.size === size &&
            game.stage !== "open" && game.players?.includes(user));
          return Response.json({mode:size,players,mapPool:configuredMapPool(size,this.env),queue:{configured:!!queue,count:entries.length,players:entries,
            position:user?entries.findIndex(entry=>entry.id===user)+1:0},
            ...(user && { steamLinked: validSteamId(s.steam?.[user]) }),
            ...(match && { match: { number: match.number, stage: match.stage,
              map: ["assigned", "live"].includes(match.stage) ? match.maps?.[0] : undefined,
              mapPool: match.originalMapPool,
              remainingMaps: match.stage === "veto" ? match.maps : undefined,
              vetoTeam: match.stage === "veto" ? match.turn + 1 : undefined,
              url: match.message && this.env.DISCORD_GUILD_ID
                ? `https://discord.com/channels/${this.env.DISCORD_GUILD_ID}/${match.channel}/${match.message}`
                : null } }),
            server:{connectedPlayers:s.bridgePlayers?.length??0,seenAt:s.bridgeSeenAt??null}});
        }
        if(i.action==="leaderboard"){
          if(![1,2,3,5].includes(size))return Response.json({error:"Modo inválido."},{status:400});
          const names={...(s.userNames??{})};
          for(const game of Object.values(s.games).sort((a,b)=>(a.number??0)-(b.number??0)))
            Object.assign(names,game.names??{});
          const rows=Object.entries(s.leagueRatings?.[size]??{})
            .map(([id,r])=>({id,name:names[id]??"Jogador",elo:r.elo??1000,wins:r.wins??0,losses:r.losses??0}))
            .sort((a,b)=>b.elo-a.elo||b.wins-a.wins||a.id.localeCompare(b.id)).slice(0,100);
          return Response.json({mode:size,players:rows});
        }
        if(i.action==="queue-status"){
          if(![1,2,5].includes(size))return Response.json({error:"Modo inválido."},{status:400});
          const queue=s.permanentQueues?.[size];
          if(!queue)return Response.json({mode:size,count:0,players:[],configured:false});
          return Response.json({mode:size,count:queue.entries.length,configured:true,
            players:queue.entries.map(entry=>({id:entry.user,name:entry.name??s.userNames?.[entry.user]??"Jogador"})),
            position:i.user?queue.entries.findIndex(entry=>entry.user===String(i.user))+1:0});
        }
        if(i.action==="queue-change"){
          const user=String(i.user??"");
          if(!user||user.length>24||![1,2,5].includes(size)||!['pull','leave'].includes(i.change)||
             typeof i.name!=="string"||i.name.length>128)
            return Response.json({error:"Pedido inválido."},{status:400});
          const queue=s.permanentQueues?.[size];
          if(!queue)return Response.json({error:"A fila ainda não está configurada neste modo."},{status:409});
          s.userNames??={};
          s.userNames[user]=i.name;
          if(i.change==="pull"){
            if(!validSteamId(s.steam?.[user]))
              return Response.json({error:"Vincule e selecione seu SteamID64 no Discord antes de buscar."},{status:409});
            if(!queue.entries.some(entry=>entry.user===user)){
              s.queueSequence=(s.queueSequence??0)+1;
              queue.entries.push({user,name:i.name,sequence:s.queueSequence,joinedAt:Date.now()});
            }else{
              const entry=queue.entries.find(item=>item.user===user);
              entry.name=i.name;
            }
          }else queue.entries=queue.entries.filter(entry=>entry.user!==user);
          if(!queue.message){
            try{
              const response=await this.discordRequest(`channels/${queue.channel}/messages?limit=100`);
              const messages=await response.json();
              const componentId=`fila:${size}:entrar:${queue.panel}`;
              queue.message=messages.find(message=>message.author?.bot&&
                message.components?.some(row=>row.components?.some(component=>component.custom_id===componentId)))?.id??null;
            }catch(error){console.error("Não foi possível localizar o painel da fila:",error.message);}
          }
          if(!queue.message)return Response.json({error:"O painel do Discord ainda não está disponível."},{status:409});
          queue.refreshAt=Date.now();
          formQueuedMatch(s,this.env);
          syncQueue(s);
          await this.ctx.storage.put("state",s);
          await this.scheduleTurns(s);
          const searching=queue.entries.some(entry=>entry.user===user);
          const game=Object.values(s.games).find(match=>match.players?.includes(user)&&!['done','closed'].includes(match.stage));
          return Response.json({mode:size,searching,position:searching?queue.entries.findIndex(entry=>entry.user===user)+1:0,
            match:!searching&&i.change==="pull"?game?.number??null:null,
            count:queue.entries.length,players:queue.entries.map(entry=>({id:entry.user,name:entry.name??"Jogador"}))});
        }
        if(i.action==="profile"){
          const user=String(i.user??"");
          if(!user||user.length>24)return Response.json({error:"Usuário inválido."},{status:400});
          const names={...(s.userNames??{})};
          const history=Object.values(s.games).filter(game=>game.stage==="done"&&game.leagueRated&&game.players?.includes(user))
            .sort((a,b)=>(b.number??0)-(a.number??0)).slice(0,30);
          for(const game of Object.values(s.games).sort((a,b)=>(a.number??0)-(b.number??0)))
            Object.assign(names,game.names??{});
          return Response.json({id:user,name:names[user]??"Jogador",
            ratings:Object.fromEntries([1,2,3,5].map(mode=>[mode,s.leagueRatings?.[mode]?.[user]??{elo:1000,wins:0,losses:0}])),
            matches:history.map(game=>({mode:game.size,map:game.maps?.[0]??null,score:game.score??null,
              won:game.teams?.[game.winner]?.includes(user)??false,
              number:game.number}))});
        }
        return Response.json({error:"Ação desconhecida."},{status:400});
      }
      if(new URL(request.url).pathname==="/bridge"){
        const games=Object.values(s.games);
        if(i.status===true){
          const game=serverGame(s);
          return Response.json({bridge_seen_at:s.bridgeSeenAt??null,connected_players:s.bridgePlayers?.length??0,
            wl_role:this.wlRole?.id??null,pending_moves:Object.values(s.teamMoves??{}).filter(move=>move.expires_at>Date.now()).length,
            match:game?{id:game.number,revision:game.rosterRevision??0,applied_revision:game.appliedRevision??0}:null,
            queue:queueOrder(s).map(g=>({id:g.number,stage:g.stage,position:g.queuePosition,players:g.players?.length??0}))});
        }
        if(i.team_moves_applied!==undefined){
          if(!Array.isArray(i.team_moves_applied)||i.team_moves_applied.length>32)return new Response(null,{status:400});
          for(const applied of i.team_moves_applied){
            const move=s.teamMoves?.[applied.steamid];
            if(!move||move.id!==applied.id||![0,1,null].includes(applied.team))continue;
            const game=games.find(g=>g.number===move.matchid&&["assigned","live"].includes(g.stage));
            if(game){
              game.teams=game.teams.map(team=>team.filter(id=>id!==move.discord));
              if(applied.team!==null)game.teams[applied.team].push(move.discord);
              game.players=game.teams.flat();
              game.names[move.discord]=move.name;
              game.rosterRevision=(game.rosterRevision??0)+1;
              game.refreshAt=Date.now();
              this.ctx.waitUntil(this.movePushedPlayer(game,move.discord,applied.team));
            }
            delete s.teamMoves[applied.steamid];
          }
          await this.ctx.storage.put("state",s);
          await this.scheduleTurns(s);
          return new Response(null,{status:204});
        }
        if(i.result!==undefined){
          const {matchid,map,blue,red,forfeitTeam=null}=i.result??{};
          const finished=games.find(g=>g.number===matchid&&g.maps?.[0]===map);
          if(!finished||!validScore(blue,red,forfeitTeam))return Response.json({error:"Partida, mapa ou placar inválido."},{status:409});
          if(finished.stage==="done")return new Response(null,{status:204});
          if(finished.stage!=="live")return new Response(null,{status:409});
          finishResult(s,finished,blue,red,forfeitTeam);
          formQueuedMatch(s,this.env);
          syncQueue(s);
          await this.ctx.storage.put("state",s);
          await this.scheduleTurns(s);
          const cutoff=(BigInt(Date.now()-1420070400000)<<22n).toString();
          if(hostChannels(this.env).has(finished.channel))
            this.ctx.waitUntil(this.cleanHost(finished.channel,cutoff,finished.message).catch(error=>console.error(error.message)));
          this.ctx.waitUntil(this.moveTeams(finished,true));
          return new Response(null,{status:204});
        }
        const g=serverGame(s);
        if(!g)return Response.json(null);
        if(i.roster_applied!==undefined){
          if(i.matchid!==g.number||i.roster_applied!==(g.rosterRevision??0))return new Response(null,{status:409});
          if(g.appliedRevision===i.roster_applied)return new Response(null,{status:204});
          g.appliedRevision=i.roster_applied;
          g.refreshAt=Date.now();
          await this.ctx.storage.put("state",s);
          await this.scheduleTurns(s);
          return new Response(null,{status:204});
        }
        if(i.ready===undefined)return Response.json(matchConfig(g,s));
        if(i.ready!==g.number||i.map!==g.maps[0])return new Response(null,{status:409});
        if(g.stage==="live")return new Response(null,{status:204});
        g.stage="live";
        delete g.refreshAt;
        await this.ctx.storage.put("state",s);
        this.ctx.waitUntil(this.update(g));
        this.ctx.waitUntil(this.moveTeams(g));
        return new Response(null,{status:204});
      }
      const user=i.member.user.id;
      const options=Object.fromEntries((i.data.options??[]).map(o=>[o.name,o.value]));
      const games=Object.values(s.games);
      const channelGames=queueOrder(s).filter(g=>g.channel===i.channel_id);
      let g=channelGames.find(g=>g.stage!=="live"&&g.host===user)??channelGames.find(g=>g.stage!=="live")??channelGames[0];
      if(i.data.name==="resultado")g=channelGames.find(g=>g.stage==="live")??g;
      if(i.data.name==="sub")g=channelGames.find(g=>g.stage==="live"&&(g.players.includes(options.sai)||g.dropped?.[options.sai]))??
        channelGames.find(g=>g.players.includes(options.sai)||g.dropped?.[options.sai])??g;
      const host=()=>g&&(g.host===user||(BigInt(i.member.permissions??0)&32n)!==0n);
      const persist=async()=>{
        formQueuedMatch(s,this.env);
        syncQueue(s);
        await this.ctx.storage.put("state",s);
        await this.scheduleTurns(s);
      };
      const [target,step,action,value]=(i.data.custom_id??"").split(":");
      let command=i.data.name;
      if (command === "painel-fila") {
        if ((BigInt(i.member.permissions ?? 0) & 8n) === 0n)
          return answer("Somente administradores podem configurar a fila.");
        const size = options.modo;
        if (!permanentModes.includes(size)) return answer("Modo inválido.");
        const queues = s.permanentQueues ??= {};
        const existing = queues[size];
        if (existing && existing.channel !== i.channel_id)
          return answer(`O painel desse modo já está em <#${existing.channel}>.`);
        try {
          await this.setQueueChannelPermissions(i.channel_id, i.guild_id);
        } catch (error) {
          return answer(error instanceof Error && error.message === "Canal inválido." ? error.message :
            "Não consegui configurar o canal. Confira se o bot tem permissão para gerenciar canais e permissões.");
        }
        const queue = queues[size] = { channel: i.channel_id, panel: i.id,
          entries: existing?.entries ?? [], waitSamples: existing?.waitSamples ?? [], layoutVersion: queuePanelVersion };
        await persist();
        return Response.json({ type: 4, data: queuePanel(size, queue) });
      }
      if (target === "fila" && i.type === 3) {
        const size = Number(step);
        const queue = s.permanentQueues?.[size];
        if (!queue || queue.panel !== value || queue.channel !== i.channel_id || !i.message?.id ||
            (queue.message && queue.message !== i.message.id))
          return answer("Painel de fila inválido.");
        if (action === "status") return queueSearchStatus(size, queue, user);
        if (action === "entrar") {
          if (!validSteamId(s.steam[user])) return answer("Vincule seu SteamID64 com /steam.");
          if (!queue.entries.some(entry => entry.user === user)) {
            s.queueSequence = (s.queueSequence ?? 0) + 1;
            queue.entries.push({
              user, sequence: s.queueSequence, joinedAt: Date.now(),
              name: i.member.nick || i.member.user.global_name || i.member.user.username,
            });
          } else {
            const entry = queue.entries.find(item => item.user === user);
            entry.joinedAt ??= Date.now();
          }
        } else if (action === "sair") {
          queue.entries = queue.entries.filter(entry => entry.user !== user);
        } else return answer("Ação indisponível.");
        queue.message = i.message.id;
        queue.refreshAt = Date.now();
        await persist();
        if (action === "sair") return answer(`Você saiu da fila ${size}v${size}.`);
        if (!queue.entries.some(entry => entry.user === user))
          return answer("Partida encontrada. Veja o card da partida neste canal.");
        return queueSearchStatus(size, queue, user);
      }
      if(target&&i.type===3){
        const clicked=s.games[target];
        if(!clicked||clicked.channel!==i.channel_id||(clicked.message&&clicked.message!==i.message?.id))return answer("Card desatualizado.");
        const expired=hasTurn(clicked)&&clicked.deadline<=Date.now();
        if(expired)advance(clicked);
        if(expired||String(clicked.step)!==step){
          if(!ongoing(clicked))return answer("Este lobby já foi encerrado.");
          clicked.message=i.message.id;
          delete clicked.refreshAt;
          await persist();
          return Response.json({type:7,data:card(clicked,this.env)});
        }
      }
      if(target&&["rating","ranking","exportar","liberar","conectar","cancelar","score","submit","start4v4"].includes(action)){
        g=s.games[target];
        if(!g||g.channel!==i.channel_id||String(g.step)!==step)return answer("Card desatualizado.");
        if(i.type===3){
          if(g.message&&g.message!==i.message?.id)return answer("Card desatualizado.");
          g.message=i.message.id;
        }
        command=action;
      }
      const scores=s.leagueRatings??={};
      const table=g?(scores[g.size]??={}):{};
      switch(command){
        case "rating": {
          const r=table[user]??{elo:1000,wins:0,losses:0};
          return answer(g.size+"v"+g.size+" · "+r.elo+" Elo · "+r.wins+"V / "+r.losses+"D");
        }
        case "ranking": {
          const rows=Object.entries(table).sort((a,b)=>b[1].elo-a[1].elo||b[1].wins-a[1].wins).slice(0,10);
          return answer("Ranking "+g.size+"v"+g.size+"\n"+(rows.map(([id,r],n)=>(n+1)+". "+tag(id)+" · "+r.elo+" Elo").join("\n")||"Nenhuma partida registrada."),{allowed_mentions:{parse:[]}});
        }
        case "score":
          if(!host()||g.stage!=="live")return answer("Disponível ao host da partida.");
          return Response.json({type:9,data:{title:"Placar final",custom_id:g.id+":"+g.step+":submit",components:["blue","red"].map(side=>({type:1,components:[{type:4,custom_id:side,label:side==="blue"?"Rounds Time A":"Rounds Time B",style:1,required:true,max_length:3}]}))}});

        case "steam":
        case "cadastrar": {
          const delegated=command==="cadastrar";
          if(delegated&&(BigInt(i.member.permissions??0)&40n)===0n)
            return answer("Apenas a administração do Discord pode cadastrar SteamID para outro usuário.");
          const account=delegated?options.usuario:user;
          if(delegated&&(!/^\d{17,20}$/.test(account??"")||!i.data.resolved?.members?.[account]||
              !i.data.resolved?.users?.[account]||i.data.resolved.users[account].bot))
            return answer("Selecione um membro do servidor Discord; contas de bot não podem ser cadastradas.");
          if(!validSteamId(options.steamid))return answer("SteamID inválido. Informe o SteamID64 com 17 números, sem link de perfil.");
          if(steamUsers(s).some(id=>id!==account&&steamIds(s,id).includes(options.steamid)))
            return answer("Esse SteamID já está vinculado a outro usuário. Desvincule a conta anterior primeiro.");
          if(steamIds(s,account).includes(options.steamid))
            return answer("Esse SteamID já está cadastrado para esse usuário.");
          if(!delegated&&games.some(game=>ongoing(game)&&game.players.includes(account)))
            return answer("Você está numa fila ou partida. Saia da fila ou aguarde o fim da partida antes de alterar o SteamID.");
          const previous=s.steam[account]??null;
          (s.steamAccounts??={})[account]=[...steamIds(s,account),options.steamid];
          if(!previous||(delegated&&s.bridgePlayers?.includes(options.steamid)))
            selectSteamAccount(s,account,options.steamid);
          (s.steamRegistrations??=[]).push({user:account,steamid:options.steamid,previous,by:user,at:Date.now()});
          s.steamRegistrations=s.steamRegistrations.slice(-100);
          this.wlMembers?.delete(account);
          await persist();
          return answer((delegated?"SteamID "+options.steamid+" cadastrado para "+tag(account)+".":"SteamID cadastrado.")+" Total: "+steamIds(s,account).length+" conta(s). O servidor reconhece a conta conectada automaticamente; o rating permanece no mesmo perfil do Discord.",{allowed_mentions:{parse:[]}});
        }
        case "contas": {
          const account=options.usuario??user;
          if(account!==user&&(BigInt(i.member.permissions??0)&40n)===0n)
            return answer("Apenas a administração pode consultar contas de outro usuário.");
          const accounts=steamIds(s,account);
          return answer(accounts.length?"Contas Steam de "+tag(account)+":\n"+accounts.slice(0,50).map(id=>id+(id===s.steam[account]?" · selecionada":"")).join("\n")+(accounts.length>50?"\nMais "+(accounts.length-50)+" contas cadastradas.":""):"Nenhum SteamID cadastrado.",{allowed_mentions:{parse:[]}});
        }
        case "unlink": {
          if(games.some(g=>ongoing(g)&&g.players.includes(user)) ||
            Object.values(s.permanentQueues ?? {}).some(q=>q.entries.some(entry=>entry.user===user)))
            return answer("Saia da fila ou aguarde o fim da partida antes de desvincular.");
          const accounts=steamIds(s,user);
          if(!accounts.length)return answer("Você não tem SteamID vinculado.");
          if(options.steamid!==undefined&&!accounts.includes(options.steamid))return answer("Esse SteamID não está vinculado a você.");
          const remaining=options.steamid?accounts.filter(id=>id!==options.steamid):[];
          if(remaining.length){
            (s.steamAccounts??={})[user]=remaining;
            if(!remaining.includes(s.steam[user]))s.steam[user]=remaining.find(id=>s.bridgePlayers?.includes(id))??remaining[0];
          } else {
            delete s.steam[user];
            if(s.steamAccounts)delete s.steamAccounts[user];
          }
          this.wlMembers?.delete(user);
          await persist();
          return answer(options.steamid?"SteamID desvinculado. Contas restantes: "+remaining.length+".":"Todos os SteamIDs foram desvinculados. Use /steam para vincular novamente.");
        }
        case "lobby":
          if (Object.values(s.permanentQueues ?? {}).some(queue => queue.channel === i.channel_id))
            return answer("Use o botão Entrar na fila no painel deste canal.");
          if(!await canHost(i,this.env))return answer("Apenas o cargo Host ou superior pode abrir lobby.");
          if(![1,2,3,5].includes(options.modo))return answer("Modo inválido.");
          if(queueOrder(s).length>=2)return answer("Já há duas partidas na fila: uma atual e uma próxima. Aguarde uma terminar ou cancele um lobby.");
          g={id:i.id,number:++s.counter,host:user,channel:i.channel_id,size:options.modo,players:[],names:{},votes:{},stage:"open",step:0};
          s.games[g.id]=g;
          await persist();
          if(hostChannels(this.env).has(g.channel))this.ctx.waitUntil(this.cleanHost(g.channel,i.id).catch(error=>console.error(error)));
          return Response.json({type:4,data:card(g,this.env)});
        case "forcestart":
        case "start4v4":
          if(!g||!canStart4v4(g))return answer("O 4v4 exige exatamente oito jogadores num lobby 5v5 aberto neste canal.");
          if(!host())return answer("Só o host ou a moderação pode forçar o início.");
          if(!startLobby(g,this.env))return answer("MAP_POOL inválido.");
          if(i.type===2&&g.message)g.refreshAt=Date.now();
          await persist();
          if(i.type===3)return Response.json({type:7,data:card(g,this.env)});
          return answer("Lobby fechado em 4v4. Vote nos capitães pelo card do lobby.");
        case "drop": {
          const droppedUser=options.usuario;
          const queue=channelGames.find(game=>game.stage!=="live"&&game.players.includes(droppedUser))??
            queueOrder(s).find(game=>game.stage!=="live"&&game.players.includes(droppedUser))??
            (g?.players.includes(droppedUser)?g:null)??queueOrder(s).find(game=>game.players.includes(droppedUser));
          if(!queue)return answer("Esse usuário não está em nenhuma fila ou partida ativa.");
          if(queue.host!==user&&(BigInt(i.member.permissions??0)&40n)===0n)
            return answer("Apenas o host dessa fila ou a administração pode remover jogadores.");
          const active=["assigned","live"].includes(queue.stage);
          const reset=hasTurn(queue);
          if(active){
            const team=queue.teams.findIndex(players=>players.includes(droppedUser));
            if(team<0)return answer("Jogador não encontrado na escalação.");
            (queue.dropped??={})[droppedUser]={team,index:queue.teams[team].indexOf(droppedUser),name:queue.names[droppedUser],at:Date.now()};
            queue.teams[team]=queue.teams[team].filter(id=>id!==droppedUser);
            queue.rosterRevision=(queue.rosterRevision??0)+1;
            for(const [steam,move] of Object.entries(s.teamMoves??{}))
              if(move.discord===droppedUser&&move.matchid===queue.number)delete s.teamMoves[steam];
          } else {
            queue.stage="open";
            queue.votes={};
            for(const key of ["teams","left","order","maps","deadline","turn","teamSize"])delete queue[key];
            delete queue.names[droppedUser];
          }
          queue.players=queue.players.filter(id=>id!==droppedUser);
          queue.step++;
          queue.refreshAt=Date.now();
          await persist();
          if(active)this.ctx.waitUntil(this.movePushedPlayer(queue,droppedUser,null));
          return answer(tag(droppedUser)+" removido da "+(active?"escalação. O CS2 sincroniza a remoção sem reiniciar. Para repor a vaga, use /sub sai:"+tag(droppedUser)+" entra:@substituto.":"fila."+(reset?" A fila foi reaberta; votação e vetos recomeçam quando completar.":" A vaga já está disponível.")),{allowed_mentions:{parse:[]}});
        }
        case "empurrar": {
          const wl=this.env.DISCORD_WL_ROLE_ID&&i.member.roles?.includes(this.env.DISCORD_WL_ROLE_ID);
          if(!wl&&(BigInt(i.member.permissions??0)&40n)===0n)return answer("Disponível ao cargo wl ou à administração do Discord.");
          if(!s.bridgeSeenAt||Date.now()-s.bridgeSeenAt>45000)return answer("A integração de admin ainda precisa estar ativa no CS2.");
          const {jogador,time}=options;
          if(!["ct","t","spec"].includes(time))return answer("Escolha CT, T ou espectador.");
          const steam=steamIds(s,jogador).find(id=>id===s.steam[jogador]&&s.bridgePlayers?.includes(id))??steamIds(s,jogador).find(id=>s.bridgePlayers?.includes(id))??s.steam[jogador];
          if(!steam)return answer("O jogador precisa cadastrar o SteamID64 com /steam.");
          if(!s.bridgePlayers?.includes(steam))return answer("O jogador precisa estar conectado ao servidor CS2.");
          const active=serverGame(s);
          const account=i.data.resolved?.users?.[jogador];
          const member=i.data.resolved?.members?.[jogador];
          if(!account)return answer("Selecione o jogador pelo campo de usuário do Discord.");
          (s.teamMoves??={})[steam]={id:i.id,steamid:steam,discord:jogador,side:time,
            name:member?.nick||account.global_name||account.username,matchid:active?.number??null,expires_at:Date.now()+30000};
          await persist();
          return answer("Movimentação solicitada: "+tag(jogador)+" → "+time.toUpperCase()+". O CS2 aplica a troca na próxima sincronização.",{allowed_mentions:{parse:[]}});
        }
        case "sub": {
          if(!g||!["assigned","live"].includes(g.stage)||!host())return answer("O host ou a moderação pode substituir jogadores após o veto.");
          if(!s.bridgeSeenAt||Date.now()-s.bridgeSeenAt>45000)return answer("A sincronização de substitutos ainda precisa estar ativa no servidor CS2.");
          const {sai,entra}=options;
          const vacancy=g.dropped?.[sai];
          if((!g.players.includes(sai)&&!vacancy)||sai===entra||g.players.includes(entra))return answer("Escolha um jogador da partida ou removido com /drop para sair e outra pessoa para entrar.");
          if(!s.steam[entra])return answer("O substituto precisa cadastrar o SteamID64 com /steam.");
          if(occupiedElsewhere(s,g,entra))return answer("O substituto já está em outro lobby de espera.");
          const member=i.data.resolved?.members?.[entra];
          const account=i.data.resolved?.users?.[entra];
          if(!account)return answer("Selecione o substituto pelo campo de usuário do Discord.");
          const team=vacancy?vacancy.team:g.teams.findIndex(players=>players.includes(sai));
          if(vacancy){
            g.teams[team].splice(Math.min(vacancy.index,g.teams[team].length),0,entra);
            g.players=g.teams.flat();
            delete g.dropped[sai];
          } else {
            g.teams[team]=g.teams[team].map(id=>id===sai?entra:id);
            g.players=g.players.map(id=>id===sai?entra:id);
          }
          g.names[entra]=member?.nick||account.global_name||account.username;
          g.rosterRevision=(g.rosterRevision??0)+1;
          (g.substitutions??=[]).push({out:sai,in:entra,team,at:Date.now()});
          g.refreshAt=Date.now();
          await persist();
          this.ctx.waitUntil(this.moveSubstitution(g,sai,entra,team));
          return answer("Substituição solicitada no Time "+(team===0?"A":"B")+": "+tag(sai)+" → "+tag(entra)+". O servidor aplica a troca na próxima sincronização.",{allowed_mentions:{parse:[]}});
        }
        case "exportar":
          if(!host()||g.stage!=="assigned")return answer("Disponível ao host após o veto.");
          if(serverGame(s)?.id!==g.id)return answer("Este lobby é a próxima partida. Aguarde o servidor liberar para carregar a configuração.");
          const config=matchConfig(g,s);
          return answer("Salve como premiere.json na pasta csgo e rode matchzy_loadmatch premiere.json.\n```json\n"+JSON.stringify(config)+"\n```");
        case "conectar":
          if(!games.some(g=>g.stage==="live"&&g.players.includes(user)))return answer("Sem partida liberada.");
          return answer(connectCommand(this.env));
        case "submit":
          for(const row of i.data.components){
            const field=row.components[0];
            if(!/^\d{1,3}$/.test(field.value)||Number(field.value)>200)return answer("Placar inválido.");
            options[field.custom_id]=Number(field.value);
          }
          command="resultado";
        case "liberar":
        case "cancelar":
        case "resultado":
          if(!host()||!ongoing(g))return answer("Disponível ao host ou à moderação em um lobby ativo.");
          if(command==="liberar"){
            if(g.stage!=="assigned"||serverGame(s)?.id!==g.id)return answer("Partida indisponível ou servidor ocupado. Este lobby aguarda sua vez na fila.");
            g.stage="live";
          } else if(command==="resultado"){
            if(g.stage!=="live"||!validScore(options.blue,options.red))return answer("Placar ou partida inválida.");
            finishResult(s,g,options.blue,options.red);
          } else g.stage="closed";
          delete g.refreshAt;
          await persist();
          if(command!=="resultado")this.ctx.waitUntil(this.update(g));
          else if(hostChannels(this.env).has(g.channel))
            this.ctx.waitUntil(this.cleanHost(g.channel,i.id,g.message).catch(error=>console.error(error.message)));
          this.ctx.waitUntil(this.moveTeams(g,command!=="liberar"));
          return answer(command==="resultado"?"Placar e Elo registrados.":command==="cancelar"?"Lobby encerrado.":"Partida liberada. Use Conectar no card.");
      }
      const id=target;
      g=s.games[id];
      if(!g||String(g.step)!==step||g.channel!==i.channel_id||(g.message&&g.message!==i.message.id))return answer("Card desatualizado.");
      g.message=i.message.id;
      if(action==="join"&&g.stage==="open"){
        if(!s.steam[user]||g.players.includes(user)||occupiedElsewhere(s,g,user))return answer("Use /steam antes de entrar e saia da outra fila de espera se houver.");
        g.players.push(user);g.names[user]=i.member.nick||i.member.user.global_name||i.member.user.username;
        if(g.players.length===g.size*2&&!startLobby(g,this.env))return answer("MAP_POOL inválido.");
      } else if(action==="leave"&&g.stage==="open"&&g.players.includes(user))g.players=g.players.filter(p=>p!==user);
      else if(action==="close"&&g.stage==="open"&&host())g.stage="closed";
      else if(action===g.stage&&hasTurn(g)){
        const choice=value??i.data.values?.[0];
        if(action==="vote"&&g.players.includes(user)&&g.players.includes(choice)){
          if (choice === user) return answer("Vote em outro jogador para capitão.");
          g.votes[user]=choice;
          if(captainVotes(g).length===g.players.length)advance(g);
        } else if(action==="draft"&&g.teams[g.order[0]][0]===user&&g.left.includes(choice))advance(g,choice);
        else if(action==="veto"&&g.teams[g.turn][0]===user&&g.maps.includes(choice))advance(g,choice);
        else return answer(action==="vote"?"Votação disponível apenas aos jogadores do lobby.":
          "Essa ação só está disponível pro capitão da vez: "+tag(g.teams[action==="draft"?g.order[0]:g.turn][0])+".");
      } else return answer("Ação indisponível.");
      delete g.refreshAt;
      await persist();
      if(g.stage==="closed"){
        this.ctx.waitUntil(this.update(g));
        return answer("Lobby encerrado.");
      }
      return Response.json({type:7,data:card(g,this.env)});
    });
  }
  async bridgeAdminAccess(input){
    if(!Array.isArray(input.players)||input.players.length>32||input.players.some(id=>!validSteamId(id)))
      return new Response(null,{status:400});
    const state=await this.ctx.storage.get("state")??{games:{},steam:{},counter:0};
    const requested=new Set(input.players);
    const linked=steamUsers(state).map(discord=>[discord,steamIds(state,discord).filter(steam=>requested.has(steam))]).filter(([,accounts])=>accounts.length);
    const now=Date.now();
    this.wlMembers??=new Map();
    let wlRole;
    try {
      if(!this.wlRole||this.wlRole.expires<=now){
        const roles=await (await this.discordRequest("guilds/"+this.env.DISCORD_GUILD_ID+"/roles","GET",undefined,1500)).json();
        const matches=roles.filter(role=>this.env.DISCORD_WL_ROLE_ID?role.id===this.env.DISCORD_WL_ROLE_ID:role.name.trim().toLowerCase()==="wl");
        this.wlRole={id:matches.length===1?matches[0].id:null,expires:Date.now()+10000};
      }
      wlRole=this.wlRole.id;
    } catch(error){console.error("Falha ao consultar cargo WL:",error.message);}
    const grants=await Promise.all(linked.map(async([discord,accounts])=>{
      if(!wlRole)return null;
      try {
        let cached=this.wlMembers.get(discord);
        if(!cached||cached.expires<=now||cached.role!==wlRole){
          const member=await (await this.discordRequest("guilds/"+this.env.DISCORD_GUILD_ID+"/members/"+discord,"GET",undefined,1500)).json();
          cached={allowed:member.roles.includes(wlRole),role:wlRole,expires:Date.now()+10000};
          this.wlMembers.set(discord,cached);
        }
        return cached.allowed?accounts.map(steam=>({discord,steam})):null;
      } catch(error){
        this.wlMembers.delete(discord);
        console.error("Falha ao consultar membro WL:",error.message);
        return null;
      }
    }));
    return this.ctx.blockConcurrencyWhile(async()=>{
      const current=await this.ctx.storage.get("state")??state;
      current.bridgeSeenAt=Date.now();
      current.bridgePlayers=[...requested];
      const rosterChanged=useConnectedAccounts(current,requested);
      const draftChanged=finishPendingDrafts(current);
      const formedMatch=formQueuedMatch(current,this.env);
      const queueChanged=syncQueue(current);
      const connectionChanged=refreshConnectionCard(current,this.env);
      for(const [steam,move] of Object.entries(current.teamMoves??{}))
        if(move.expires_at<=Date.now())delete current.teamMoves[steam];
      await this.ctx.storage.put("state",current);
      if(rosterChanged||draftChanged||queueChanged||connectionChanged||formedMatch)await this.scheduleTurns(current);
      const games=Object.values(current.games);
      const game=serverGame(current);
      const admins=grants.flat().filter(g=>g&&steamIds(current,g.discord).includes(g.steam)).map(g=>g.steam);
      const moves=Object.values(current.teamMoves??{}).filter(move=>requested.has(move.steamid));
      return Response.json({match:game?matchConfig(game,current):null,admin_steamids:admins,
        admin_valid_until:Date.now()+30000,team_commands:moves});
    });
  }
  async movePushedPlayer(game,user,team){
    const rooms=voiceRooms(this.env)[game.size];
    if(!rooms||!this.env.DISCORD_TOKEN)return;
    try {
      const path="guilds/"+this.env.DISCORD_GUILD_ID;
      const state=await (await this.discordRequest(path+"/voice-states/"+user)).json();
      const destination=team===null?rooms[0]:rooms[team+1];
      if(rooms.includes(state.channel_id)&&state.channel_id!==destination)
        await this.discordRequest(path+"/members/"+user,"PATCH",{channel_id:destination});
    } catch(error){if(error.status!==404)console.error("Falha ao mover jogador de voz:",error.message);}
  }
  async moveSubstitution(game,outgoing,incoming,team){
    const rooms=voiceRooms(this.env)[game.size];
    if(!rooms||!this.env.DISCORD_TOKEN)return;
    const [lobby,...teams]=rooms;
    await Promise.all([[outgoing,teams[team],lobby],[incoming,lobby,teams[team]]].map(async([user,from,to])=>{
      try {
        const path="guilds/"+this.env.DISCORD_GUILD_ID;
        const state=await (await this.discordRequest(path+"/voice-states/"+user)).json();
        if(state.channel_id===from)await this.discordRequest(path+"/members/"+user,"PATCH",{channel_id:to});
      } catch(error){if(error.status!==404)console.error("Falha na voz do substituto:",error.message);}
    }));
  }
  async moveTeams(game, returning=false){
    const rooms=voiceRooms(this.env)[game.size];
    if(!rooms||!game.teams||!this.env.DISCORD_TOKEN)return;
    const [lobby,...teams]=rooms;
    const guild="guilds/"+this.env.DISCORD_GUILD_ID;
    await Promise.all(game.teams.flatMap((team,index)=>team.map(async user=>{
      try {
        const response=await this.discordRequest(guild+"/voice-states/"+user);
        const {channel_id}=await response.json();
        if(channel_id!==(returning?teams[index]:lobby))return;
        await this.discordRequest(guild+"/members/"+user,"PATCH",{channel_id:returning?lobby:teams[index]});
      } catch(error) {
        if(error.status!==404)console.error("Falha ao mover jogador na voz:",error.message);
      }
    })));
  }

  async setQueueChannelPermissions(channelId, guildId) {
    const path = "channels/" + channelId;
    const channel = await (await this.discordRequest(path, "GET", undefined, 1000)).json();
    if (channel.guild_id !== guildId || channel.type !== 0) throw new Error("Canal inválido.");
    const everyone = channel.permission_overwrites?.find(entry => entry.id === guildId);
    const read = (1n << 10n) | (1n << 16n);
    const send = (1n << 11n) | (1n << 38n) | (1n << 35n) | (1n << 36n);
    await this.discordRequest(path + "/permissions/" + guildId, "PUT", {
      type: 0,
      allow: String((BigInt(everyone?.allow ?? 0) | read) & ~send),
      deny: String((BigInt(everyone?.deny ?? 0) | send) & ~read),
    }, 1000);
  }

  async discordRequest(path,method="GET",payload,timeout){
    const attempts=timeout?1:4;
    for(let attempt=0;attempt<attempts;attempt++){
      const response=await fetch("https://discord.com/api/v10/"+path,{
        method,headers:{Authorization:"Bot "+this.env.DISCORD_TOKEN,"Content-Type":"application/json",
          "User-Agent":"DiscordBot (https://discord.com, 1.0)"},
        body:payload===undefined?undefined:JSON.stringify(payload),
        signal:timeout?AbortSignal.timeout(timeout):undefined,
      });
      if(response.status===429){
        const {retry_after}=await response.json();
        if(timeout)throw Object.assign(new Error("Discord rate limit"),{retryAfter:retry_after});
        if(!Number.isFinite(retry_after)||retry_after>10)throw new Error("Discord rate limit");
        await new Promise(resolve=>setTimeout(resolve,retry_after*1000+100));
        continue;
      }
      if(!response.ok&&!(method==="DELETE"&&response.status===404)){
        throw Object.assign(new Error("Discord "+method+" HTTP "+response.status),{status:response.status});
      }
      return response;
    }
    throw new Error("Discord rate limit");
  }
  async cleanHost(channel,before,preserveMessage){
    if(!hostChannels(this.env).has(channel)||!this.env.DISCORD_TOKEN||!/^\d+$/.test(before))return;
    const path="channels/"+channel+"/messages";
    const state=await this.ctx.storage.get("state");
    const active=Object.values(state?.games??{}).filter(g=>ongoing(g)&&g.channel===channel);
    const protectedCard=m=>m.id===preserveMessage||m.components?.some(row=>row.components?.some(c=>c.custom_id?.startsWith("fila:")))||
      active.some(g=>m.id===g.message||m.components?.some(row=>row.components?.some(c=>c.custom_id?.startsWith(g.id+":"))));
    const recentLimit=BigInt(Date.now()-14*86400000+60000-1420070400000)<<22n;
    while(true){
      const page=await (await this.discordRequest(path+"?limit=100&before="+before)).json();
      if(!page.length)return;
      const removable=page.filter(m=>!protectedCard(m));
      const recent=removable.filter(m=>BigInt(m.id)>recentLimit).map(m=>m.id);
      if(recent.length>=2)await this.discordRequest(path+"/bulk-delete","POST",{messages:recent});
      for(const message of removable){
        if(recent.length<2||BigInt(message.id)<=recentLimit)await this.discordRequest(path+"/"+message.id,"DELETE");
      }
      before=page.at(-1).id;
    }
  }
  async publishResult(g) {
    const summary = { ...resultCard(g), components: [] };
    if (!g.resultHostSent) {
      let updated = false;
      if (g.message) {
        try {
          await this.discordRequest(`channels/${g.channel}/messages/${g.message}`, "PATCH", summary, 2000);
          updated = true;
        } catch (error) {
          if (error.status !== 404) throw error;
        }
      }
      if (!updated) await this.discordRequest(`channels/${g.channel}/messages`, "POST",
        { ...summary, nonce: `result-${g.number}`, enforce_nonce: true }, 2000);
      g.resultHostSent = true;
    }
    const history = historyChannels(this.env)[g.size];
    if (history && history !== g.channel && !g.resultHistorySent) {
      await this.discordRequest(`channels/${history}/messages`, "POST",
        { ...summary, nonce: `history-${g.number}`, enforce_nonce: true }, 2000);
      g.resultHistorySent = true;
    }
    delete g.resultPublishAt;
  }
  async update(g){
    if(!this.env.DISCORD_TOKEN)return;
    if(g.message){
      const terminal=["closed","done"].includes(g.stage);
      try {
        await this.discordRequest("channels/"+g.channel+"/messages/"+g.message,
          terminal?"DELETE":"PATCH",terminal?undefined:card(g,this.env));
      } catch(error){console.error(error);}
    }
  }
  async scheduleTurns(s){
    const deadlines=Object.values(s.games).flatMap(g=>[
      ...(hasTurn(g)&&!g.publishAt?[g.deadline]:[]),...(g.refreshAt&&g.message?[g.refreshAt]:[]),
      ...(g.publishAt?[g.publishAt]:[]),...(this.env.DISCORD_TOKEN&&g.resultPublishAt?[g.resultPublishAt]:[]),
    ]);
    for (const queue of Object.values(s.permanentQueues ?? {}))
      if (queue.message && queue.refreshAt) deadlines.push(queue.refreshAt);
    if(deadlines.length)await this.ctx.storage.setAlarm(Math.min(...deadlines));
  }
  async alarm(){
    await this.ctx.blockConcurrencyWhile(async()=>{
      const s=await this.ctx.storage.get("state");
      if(!s)return;
      const now=Date.now();
      const pending=[];
      for (const [size, queue] of Object.entries(s.permanentQueues ?? {})) {
        if (!queue.message || !queue.refreshAt || queue.refreshAt > now) continue;
        try {
          await this.discordRequest(`channels/${queue.channel}/messages/${queue.message}`, "PATCH",
            queuePanel(Number(size), queue), 1500);
          queue.layoutVersion = queuePanelVersion;
          delete queue.refreshAt;
        } catch (error) {
          if (error.status === 404 || error.status === 403) {
            delete queue.refreshAt;
            queue.layoutVersion = queuePanelVersion;
          }
          else queue.refreshAt = now + Math.max(5000, (Number(error.retryAfter) || 0) * 1000);
        }
      }
      for(const g of Object.values(s.games)){
        if (g.stage === "done" && g.resultPublishAt && g.resultPublishAt <= now && this.env.DISCORD_TOKEN) {
          try { await this.publishResult(g); }
          catch (error) {
            console.error("Placar Discord", g.number, error.message);
            g.resultPublishAttempts = (g.resultPublishAttempts ?? 0) + 1;
            const permanent = [400, 401, 403, 404].includes(error.status);
            if (permanent || g.resultPublishAttempts >= 6) delete g.resultPublishAt;
            else g.resultPublishAt = Date.now() + Math.max(5000, (Number(error.retryAfter) || 0) * 1000);
          }
          continue;
        }
        if (g.publishAt) {
          if (g.publishAt > now) continue;
          try {
            g.deadline = Date.now() + 30000;
            const response = await this.discordRequest(`channels/${g.channel}/messages`, "POST",
              { ...card(g,this.env), nonce: g.id, enforce_nonce: true }, 1500);
            g.message = (await response.json()).id;
            delete g.publishAt;
          } catch (error) {
            g.publishAt = now + Math.max(5000, (Number(error.retryAfter) || 0) * 1000);
          }
          continue;
        }
        const expired=hasTurn(g)&&g.deadline<=now;
        if(expired)advance(g);
        if(!g.message||!this.env.DISCORD_TOKEN||(!expired&&!(g.refreshAt&&g.refreshAt<=now)))continue;
        g.refreshAt=now+5000;
        pending.push(g);
      }
      syncQueue(s);
      await this.ctx.storage.put("state",s);
      await this.scheduleTurns(s);
      if(!pending.length)return;
      await Promise.all(pending.map(async g=>{
        try {
          await this.discordRequest("channels/"+g.channel+"/messages/"+g.message,"PATCH",card(g,this.env),1500);
          g.cardAddress=this.env.CS2_ADDRESS??"";
          delete g.refreshAt;
        } catch(error){
          console.error("Falha ao atualizar o lobby do Discord:",error.message);
          if(error.status>=400&&error.status<500){
            g.cardAddress=this.env.CS2_ADDRESS??"";
            delete g.refreshAt;
          }
          else g.refreshAt=Date.now()+Math.max(5000,(Number(error.retryAfter)||0)*1000);
        }
      }));
      await this.ctx.storage.put("state",s);
      await this.scheduleTurns(s);
    });
  }
}
const hex = value => Uint8Array.from(value.match(/../g).map(x=>parseInt(x,16)));
export default {
  async fetch(request,env){
    if(request.method==="GET"&&new URL(request.url).pathname==="/")return new Response("Premiere Discord Bot");
    if(new URL(request.url).pathname==="/site-api"){
      if(request.method!=="POST"||!env.SITE_API_TOKEN||request.headers.get("Authorization")!=="Bearer "+env.SITE_API_TOKEN)
        return new Response(null,{status:401});
      return env.BOT.getByName(env.DISCORD_GUILD_ID).fetch("https://bot/site-api",{method:"POST",body:await request.text()});
    }
    if(new URL(request.url).pathname==="/match-bridge"){
      if(request.method!=="POST"||!env.MATCH_BRIDGE_TOKEN||request.headers.get("Authorization")!=="Bearer "+env.MATCH_BRIDGE_TOKEN)
        return new Response(null,{status:401});
      return env.BOT.getByName(env.DISCORD_GUILD_ID).fetch("https://bot/bridge",{method:"POST",body:await request.text()});
    }
    if(request.method!=="POST"||new URL(request.url).pathname!=="/interactions")return new Response(null,{status:404});
    const signature=request.headers.get("X-Signature-Ed25519");
    const timestamp=request.headers.get("X-Signature-Timestamp");
    if(!/^[a-f0-9]{128}$/i.test(signature??"")||!/^\d+$/.test(timestamp??"")||Math.abs(Date.now()/1000-Number(timestamp))>300||!env.DISCORD_PUBLIC_KEY)return new Response(null,{status:401});
    const body=await request.text();
    const key=await crypto.subtle.importKey("raw",hex(env.DISCORD_PUBLIC_KEY),"Ed25519",false,["verify"]);
    if(!await crypto.subtle.verify("Ed25519",key,hex(signature),new TextEncoder().encode(timestamp+body)))return new Response(null,{status:401});
    let i;
    try { i=JSON.parse(body); } catch { return new Response(null,{status:400}); }
    if(i.type===1)return Response.json({type:1});
    if(i.guild_id!==env.DISCORD_GUILD_ID||![2,3,5].includes(i.type))return answer("Servidor ou interação inválida.");
    return env.BOT.getByName(i.guild_id).fetch("https://bot/",{method:"POST",body});
  },
};

