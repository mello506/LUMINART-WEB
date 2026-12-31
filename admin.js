(() => {
"use strict";
const CPANEL_UPLOAD="https://luminart.online/Add-on-v19/01-LUMITUBE/upload_lumitube.php";
const REPO="mello506/LUMINART-WEB";
const CATEGORIES=[
 {key:"Filmes",label:"filmes",map:"mapa_links_filmes.json",visual:"catalogo_visual_filmes.json"},
 {key:"Series",label:"séries",map:"mapa_links_series.json",visual:"catalogo_visual_series.json"},
 {key:"Desenhos",label:"desenhos",map:"mapa_links_desenhos.json",visual:"catalogo_visual_desenhos.json"},
 {key:"Novelas",label:"novelas",map:"mapa_links_novelas.json",visual:"catalogo_visual_novelas.json"},
 {key:"Animes",label:"animes",map:"mapa_links_animes.json",visual:"catalogo_visual_animes.json"}
];
const $=id=>document.getElementById(id);
let busy=false;
const BUTTONS=CATEGORIES.map(c=>"publish"+c.key);
function status(message){$("publishStatus").textContent=message}
function setBusy(value,label){
 busy=value;
 BUTTONS.forEach(id=>{$(id).disabled=value});
 $("footerStatus").textContent=value?(label||"Publicando arquivos"):"Aguardando arquivos";
}
function selectedFile(id,expectedName){
 const input=$(id),file=input.files&&input.files[0];
 if(!file)throw Error("Selecione o arquivo "+expectedName+".");
 if(file.name.toLowerCase()!==expectedName.toLowerCase())throw Error("Nome incorreto. Esperado: "+expectedName+"; selecionado: "+file.name);
 if(file.size<3)throw Error("O arquivo "+expectedName+" está vazio ou incompleto.");
 return file;
}
async function readJson(id,expectedName,isVisual){
 const file=selectedFile(id,expectedName);
 let data;
 try{data=JSON.parse(await file.text())}catch{throw Error("O arquivo "+expectedName+" não contém JSON válido.")}
 if(!data||typeof data!=="object"||Array.isArray(data))throw Error("Estrutura inválida em "+expectedName+".");
 if(isVisual){
  if(!data.items||typeof data.items!=="object"||Array.isArray(data.items))throw Error(expectedName+" precisa conter o objeto 'items'.");
  if(Object.keys(data.items).length===0)throw Error(expectedName+" está sem registros. Publicação bloqueada.");
 }else if(Object.keys(data).length===0)throw Error(expectedName+" está vazio. Publicação bloqueada.");
 return {data};
}
function toBase64(value){
 const bytes=new TextEncoder().encode(value);
 let binary="";
 for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
 return btoa(binary);
}
async function publishGithubJson(token,name,data){
 const url="https://api.github.com/repos/"+REPO+"/contents/"+name;
 const headers={"Accept":"application/vnd.github+json","Authorization":"Bearer "+token,"X-GitHub-Api-Version":"2022-11-28"};
 const current=await fetch(url,{headers,cache:"no-store"});
 let sha="";
 if(current.ok){const existing=await current.json();sha=existing.sha}
 else if(current.status!==404)throw Error("Falha ao consultar "+name+" no GitHub: HTTP "+current.status);
 const response=await fetch(url,{method:"PUT",headers,body:JSON.stringify({
  message:"Atualiza "+name+" pela Central LUMINART",
  content:toBase64(JSON.stringify(data,null,2)),
  ...(sha?{sha}:{})
 })});
 if(!response.ok){
  const result=await response.json().catch(()=>({}));
  throw Error("GitHub recusou "+name+": HTTP "+response.status+(result.message?" — "+result.message:""));
 }
}
async function publishMap(token,name,prepared){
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
async function publishCategory(category){
 const token=await getToken();
 const map=await readJson("fileMap"+category.key,category.map,false);
 const visual=await readJson("fileVisual"+category.key,category.visual,true);
 setBusy(true,"Publicando "+category.label);
 try{
  status("Publicando "+category.map+" no cPanel...");
  await publishMap(token,category.map,map);
  status(category.map+" publicado. Enviando "+category.visual+" ao GitHub...");
  await publishGithubJson(token,category.visual,visual.data);
  status("Publicação concluída: mapa no cPanel e catálogo visual no GitHub ("+category.label+").");
 }finally{
  setBusy(false);
  $("publicationToken").value="";
 }
}
async function action(fn){
 if(busy)return;
 try{await fn()}
 catch(error){
  status(error.message||String(error));
  $("footerStatus").textContent="Verifique os arquivos e tente novamente";
  $("publicationToken").value="";
 }
}
for(const category of CATEGORIES){
 $("publish"+category.key).addEventListener("click",()=>action(()=>publishCategory(category)));
 for(const [prefix,name] of [["fileMap",category.map],["fileVisual",category.visual]]){
  $(prefix+category.key).addEventListener("change",()=>{
   const file=$(prefix+category.key).files&&$(prefix+category.key).files[0];
   if(file)$("footerStatus").textContent=name+" selecionado";
  });
 }
}
})();