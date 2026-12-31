(() => {
"use strict";
const CPANEL_UPLOAD="https://luminart.online/Add-on-v19/01-LUMITUBE/upload_lumitube.php";
const REPO="mello506/LUMINART-WEB";
const VISUAL_FILE="catalogo_visual.json";
const SERIES_VISUAL_FILE="catalogo_visual_series.json";
const SERIES_CATALOG_FILE="catalog_series.json";
const MAP_FILES=[
 ["fileFilmes","mapa_links_filmes.json"],
 ["fileSeries","mapa_links_series.json"],
 ["fileNovelas","mapa_links_novelas.json"],
 ["fileDesenhos","mapa_links_desenhos.json"],
 ["fileAnimes","mapa_links_animes.json"]
];
const $=id=>document.getElementById(id);
let busy=false;
const MAP_BUTTONS=["publishVisual","publishSeriesCatalog","publishMapFilmes","publishMapSeries","publishMapNovelas","publishMapDesenhos","publishMapAnimes"];
function status(message){$("publishStatus").textContent=message}
function setBusy(value,label){
 busy=value;
 MAP_BUTTONS.forEach(id=>{$(id).disabled=value});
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
async function publishGithubJson(token,name,data,messageText){
 const url="https://api.github.com/repos/"+REPO+"/contents/"+name;
 const headers={"Accept":"application/vnd.github+json","Authorization":"Bearer "+token,"X-GitHub-Api-Version":"2022-11-28"};
 const current=await fetch(url,{headers,cache:"no-store"});
 let sha="";
 if(current.ok){const existing=await current.json();sha=existing.sha}
 else if(current.status!==404)throw Error("Não foi possível consultar "+name+" no GitHub: HTTP "+current.status);
 const response=await fetch(url,{method:"PUT",headers:headers,body:JSON.stringify({
  message:messageText,
  content:toBase64(JSON.stringify(data,null,2)),
  ...(sha?{sha}: {})
 })});
 if(!response.ok){
  const result=await response.json().catch(()=>({}));
  throw Error("GitHub recusou "+name+": HTTP "+response.status+(result.message?" — "+result.message:""));
 }
}
async function publishVisualFile(token,prepared){
 await publishGithubJson(token,VISUAL_FILE,prepared.data,"Publica catálogo visual cumulativo da LUMINART");
}
async function publishSeriesCatalogFiles(token,visual,catalog){
 await publishGithubJson(token,SERIES_VISUAL_FILE,visual.data,"Publica catálogo visual de séries da LUMINART");
 await publishGithubJson(token,SERIES_CATALOG_FILE,catalog.data,"Publica catálogo de episódios de séries da LUMINART");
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
async function runSeriesCatalog(){
 const token=await getToken();
 const visual=await readJson("fileVisualSeries",SERIES_VISUAL_FILE,true);
 const catalog=await readJson("fileCatalogSeries",SERIES_CATALOG_FILE,false);
 if(Number(visual.data.version)!==2)throw Error(SERIES_VISUAL_FILE+" precisa estar na versão 2.");
 if(!catalog.data.series||typeof catalog.data.series!=="object"||Array.isArray(catalog.data.series)||
    !catalog.data.episodes||typeof catalog.data.episodes!=="object"||Array.isArray(catalog.data.episodes)){
  throw Error(SERIES_CATALOG_FILE+" precisa conter os objetos 'series' e 'episodes'.");
 }
 if(Object.keys(catalog.data.series).length===0||Object.keys(catalog.data.episodes).length===0){
  throw Error(SERIES_CATALOG_FILE+" está sem séries ou episódios. Publicação bloqueada.");
 }
 setBusy(true,"Enviando catálogos de séries ao GitHub");
 status("Validando e publicando os dois catálogos de séries...");
 try{
  await publishSeriesCatalogFiles(token,visual,catalog);
  status("Catálogo visual de séries e catálogo de episódios publicados com sucesso no GitHub.");
 }finally{setBusy(false);$("publicationToken").value=""}
}
async function runOneMap(id,name){
 const token=await getToken();
 const prepared=await readJson(id,name,false);
 setBusy(true,"Enviando "+name+" ao cPanel");
 try{
  status("Validando e enviando "+name+" ao cPanel...");
  await publishMapFile(token,name,prepared);
  status(name+" publicado com sucesso no cPanel.");
 }finally{setBusy(false);$("publicationToken").value=""}
}
async function action(fn){
 if(busy)return;
 try{await fn()}catch(e){status(e.message||String(e));$("footerStatus").textContent="Verifique os arquivos e tente novamente";$("publicationToken").value=""}
}
$("publishVisual").addEventListener("click",()=>action(runVisual));
$("publishSeriesCatalog").addEventListener("click",()=>action(runSeriesCatalog));
const mapButtons=[
 ["publishMapFilmes","fileFilmes","mapa_links_filmes.json"],
 ["publishMapSeries","fileSeries","mapa_links_series.json"],
 ["publishMapNovelas","fileNovelas","mapa_links_novelas.json"],
 ["publishMapDesenhos","fileDesenhos","mapa_links_desenhos.json"],
 ["publishMapAnimes","fileAnimes","mapa_links_animes.json"]
];
for(const [buttonId,inputId,name] of mapButtons){
 $(buttonId).addEventListener("click",()=>action(()=>runOneMap(inputId,name)));
}
for(const [id,name] of [["fileVisual",VISUAL_FILE],["fileVisualSeries",SERIES_VISUAL_FILE],["fileCatalogSeries",SERIES_CATALOG_FILE],...MAP_FILES]){
 $(id).addEventListener("change",()=>{
  const file=$(id).files&&$(id).files[0];
  if(file)$("footerStatus").textContent=name+" selecionado";
 });
}
})();