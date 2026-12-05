const required = (name,type,extra={}) => ({name,type,description:name,required:true,...extra});
const commands = [
  ["steam","Cadastra seu SteamID64",[required("steamid",3)]],
  ["cadastrar","Admin: adiciona uma conta Steam a um usuário",[required("usuario",6),required("steamid",3,{min_length:17,max_length:17})]],
  ["contas","Lista suas contas Steam ou as contas de um usuário",[{name:"usuario",type:6,description:"Usuário para consultar (somente administração)",required:false}]],
  ["unlink","Desvincula uma conta Steam ou todas as suas contas",[{name:"steamid",type:3,description:"SteamID64 para remover; deixe vazio para remover todas",required:false,min_length:17,max_length:17}]],
  ["lobby","Abre uma fila",[required("modo",4,{choices:[1,2,3,5].map(value=>({name:value+"v"+value,value}))})]],
  ["painel-fila","Admin: configura o painel permanente neste canal",[required("modo",4,{choices:[1,2,5].map(value=>({name:value+"v"+value,value}))})]],
  ["forcestart","Inicia um lobby 5v5 como 4v4 quando houver oito jogadores"],
  ["drop","Host/admin: remove um jogador da fila ou escalação",[required("usuario",6)]],
  ["sub","Substitui um jogador da partida",[required("sai",6),required("entra",6)]],
  ["empurrar","Move um jogador no servidor CS2",[required("jogador",6),required("time",3,{choices:[{name:"CT",value:"ct"},{name:"T",value:"t"},{name:"Espectador",value:"spec"}]})]],
  ["exportar","Mostra a configuração MatchZy"],
  ["liberar","Libera o connect para os jogadores"],
  ["conectar","Mostra como entrar no CS2"],
  ["resultado","Registra o placar",["blue","red"].map(name=>required(name,4,{min_value:0,max_value:200}))],
  ["cancelar","Encerra o lobby"],
];
const { DISCORD_TOKEN, DISCORD_APP_ID, DISCORD_GUILD_ID } = process.env;
if (!DISCORD_TOKEN || ![DISCORD_APP_ID,DISCORD_GUILD_ID].every(id=>/^\d+$/.test(id??""))) {
  throw new Error("Configure DISCORD_TOKEN, DISCORD_APP_ID e DISCORD_GUILD_ID.");
}
const base="https://discord.com/api/v10/applications/"+DISCORD_APP_ID+"/guilds/"+DISCORD_GUILD_ID+"/commands";
const selected=new Set(process.argv.slice(2));
for(const [name,description,options=[]] of commands){
  if(selected.size&&!selected.has(name))continue;
  for(let attempt=0;;attempt++){
    const permissions = { cadastrar: "32", "painel-fila": "8" }[name];
    const response=await fetch(base,{method:"POST",headers:{Authorization:"Bot "+DISCORD_TOKEN,"Content-Type":"application/json"},body:JSON.stringify({name,description,options,...(permissions?{default_member_permissions:permissions}:{})})});
    if(response.ok)break;
    if(response.status===429&&attempt<4){
      const details=await response.json();
      const wait=Number(details.retry_after);
      if(Number.isFinite(wait)&&wait>=0&&wait<=60){
        await new Promise(resolve=>setTimeout(resolve,Math.ceil(wait*1000)+100));
        continue;
      }
    }
    throw new Error(name+": Discord HTTP "+response.status);
  }
  console.log(name+" registrado");
}
