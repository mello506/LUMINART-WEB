(() => {
"use strict";
const CPANEL_UPLOAD="https://luminart.online/Add-on-v19/01-LUMITUBE/upload_lumitube.php";
const REPO="mello506/LUMINART-WEB";
const VISUAL_FILE="catalogo_visual.json";
const MAP_FILES=[
 ["fileFilmes","mapa_links_filmes.json"],
 ["fileSeries","mapa_links_series.json"],
 ["fileNovelas","mapa_links_novelas.json"],
 ["fileDesenhos","mapa_links_desenhos.json"],
 ["fileAnimes","mapa_links_animes.json"]
];
const $=id=>document.getElementById(id);
let busy=false;
function status(message){$("publishStatus").textContent=message}
function setBusy(value,label){
 busy=value;
 ["publishVisual","publishMaps","publishAll"].forEach(id=>{$(id).disabled=value});
 if(value)$("footerStatus").textContent=label||"Publicando arquivos";
 else $("footerStatus").textContent="Aguardando arquivos";
}
function selectedFile(id,expectedName){
 const input=$(id),file=input.files&&input.files[0];
 if(!file)throw Error("Selecione o arquivo "+expectedName+".");
 if(file.name.toLowerCase()!==expectedName.toLowerCase())throw Error("O arquivo selecionado em "+expectedName+" tem nome diferente: "+file.name);
 if(file.size<3)throw Error("O arquivo "+expectedName+" está vazio ou incompleto.");
 return file;
}
async function readJson(id,expectedName,isVisual){
 const file=selectedFile(id,expectedName);
 let data;
 try{data=JSON.parse(await file.text())}catch{throw Error("O arquivo "+expectedName+" não contém JSON válido.")}
 if(!data||typeof data!=="object"||Array.isArray(data))throw Error("Estrutura inválida em "+expectedName+": esperado um objeto JSON.");
 if(isVisual){
  if(!data.items||typeof data.items!=="object"||Array.isArray(data.items))throw Error("catalogo_visual.json precisa conter um objeto 'items'.");
  if(Object.keys(data.items).length===0)throw Error("catalogo_visual.json está sem obras. Publicação bloqueada para evitar apagar o catálogo online.");
 }else if(Object.keys(data).length===0)throw Error(expectedName+" está vazio. Publicação bloqueada.");
 return {file,data};
}
function toBase64(text){
 const bytes=new TextEncoder().encode(text);
 let binary="";
 for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
 return btoa(binary);
}
async function publishVisualFile(token,prepared){
 const url="https://api.github.com/repos/"+REPO+"/contents/"+VISUAL_FILE;
 const headers={"Accept":"application/vnd.github+json","Authorization":"Bearer "+token,"X-GitHub-Api-Version":"2022-11-28"};
 const current=await fetch(url,{headers,cache:"no-store"});
 let sha="";
 if(current.ok){const existing=await current.json();sha=existing.sha}
 else if(current.status!==404)throw Error("Não foi possível consultar catalogo_visual.json no GitHub: HTTP "+current.status);
 const content=JSON.stringify(prepared.data,null,2);
 const response=await fetch(url,{method:"PUT",headers:headers,body:JSON.stringify({
  message:"Publica catálogo visual cumulativo da LUMINART",
  content:toBase64(content),
  ...(sha?{sha}: {})
 })});
 if(!response.ok){
  const result=await response.json().catch(()=>({}));
  throw Error("GitHub recusou catalogo_visual.json: HTTP "+response.status+(result.message?" — "+result.message:""));
 }
}
async function publishMapFile(token,name,prepared){
 const form=new FormData();
 form.append("token",token);
 form.append("nome",name);
 form.append("arquivo",new Blob([JSON.stringify(prepared.data,null,2)],{type:"application/json"}),name);
 const response=await fetch(CPANEL_UPLOAD,{method:"POST",body:form});
 const result=await response.json().catch(()=>({}));
 if(!response.ok||result.success===false||result.sucesso===false){
  throw Error("cPanel recusou "+name+": HTTP "+response.status+(result.message?" — "+result.message:(result.mensagem?" — "+result.mensagem:"")));
 }
}
async function getToken(){
 const token=$("publicationToken").value.trim();
 if(!token)throw Error("Informe o token de publicação.");
 return token;
}
async function runVisual(){
 const token=await getToken();
 const prepared=await readJson("fileVisual",VISUAL_FILE,true);
 setBusy(true,"Enviando catálogo ao GitHub");
 status("Validando e publicando catalogo_visual.json...");
 try{await publishVisualFile(token,prepared);status("Catálogo visual publicado com sucesso no GitHub.");}
 finally{setBusy(false);$("publicationToken").value=""}
}
async function runMaps(){
 const token=await getToken();
 const prepared=[];
 for(const [id,name] of MAP_FILES)prepared.push({name,data:await readJson(id,name,false)});
 setBusy(true,"Enviando mapas ao cPanel");
 try{
  for(let i=0;i<prepared.length;i++){
   status("Enviando mapa "+(i+1)+" de "+prepared.length+": "+prepared[i].name);
   await publishMapFile(token,prepared[i].name,prepared[i].data);
  }
  status("Concluído: os cinco mapas foram publicados no cPanel.");
 }catch(e){status("Publicação interrompida. "+(e.message||String(e)));throw e}
 finally{setBusy(false);$("publicationToken").value=""}
}
async function runAll(){
 const token=await getToken();
 const visual=await readJson("fileVisual",VISUAL_FILE,true);
 const maps=[];
 for(const [id,name] of MAP_FILES)maps.push({name,data:await readJson(id,name,false)});
 setBusy(true,"Publicando catálogo e mapas");
 try{
  status("1/6 — Publicando catálogo visual no GitHub...");
  await publishVisualFile(token,visual);
  for(let i=0;i<maps.length;i++){
   status((i+2)+"/6 — Enviando "+maps[i].name+" ao cPanel...");
   await publishMapFile(token,maps[i].name,maps[i].data);
  }
  status("Concluído: catálogo visual no GitHub e cinco mapas no cPanel.");
 }catch(e){status("Publicação interrompida. "+(e.message||String(e)));throw e}
 finally{setBusy(false);$("publicationToken").value=""}
}
async function action(fn){
 if(busy)return;
 try{await fn()}catch(e){status(e.message||String(e));$("footerStatus").textContent="Verifique os arquivos e tente novamente";$("publicationToken").value=""}
}
$("publishVisual").addEventListener("click",()=>action(runVisual));
$("publishMaps").addEventListener("click",()=>action(runMaps));
$("publishAll").addEventListener("click",()=>action(runAll));
for(const [id,name] of [["fileVisual",VISUAL_FILE],...MAP_FILES]){
 $(id).addEventListener("change",()=>{
  const file=$(id).files&&$(id).files[0];
  if(file)$("footerStatus").textContent=name+" selecionado";
 });
}
})();