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
const BUTTONS=CATEGORIES.map(c=>"publish"+c.key).concat(["saveEditorialConfig","createEditorialCollection","deleteEditorialCollection"]); 
const EDITORIAL_FILE="configuracao_interface.json";
const CATEGORY_FILES=[
 {key:"FILMES",file:"catalogo_visual_filmes.json"},
 {key:"SERIES",file:"catalogo_visual_series.json"},
 {key:"DESENHOS",file:"catalogo_visual_desenhos.json"},
 {key:"NOVELAS",file:"catalogo_visual_novelas.json"},
 {key:"ANIMES",file:"catalogo_visual_animes.json"}
];
let editorialConfig={version:1,featured:[],collections:[]};
let editorialItems=[];
let visualCatalogs={};
let editorialSha="";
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

function editorialItemId(category,key){return category.toLowerCase()+":"+String(key)}
function editorialSlug(value){
 return String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()
  .replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"colecao";
}
async function loadEditorialData(){
 const results=await Promise.all(CATEGORY_FILES.map(async category=>{
  try{
   const response=await fetch("./"+category.file+"?v="+Date.now(),{cache:"no-store"});
   if(!response.ok)throw Error("HTTP "+response.status);
   const data=await response.json();
   visualCatalogs[category.key]=data;
   return Object.entries(data.items||{}).map(([key,meta])=>({
    id:editorialItemId(category.key,key),category:category.key,key,
    name:String(meta.name||meta.title||key),poster:String(meta.poster||""),
    fanart:String(meta.fanart||""),year:meta.year||""
   }));
  }catch(error){return []}
 }));
 editorialItems=results.flat();
 try{
  const response=await fetch("./"+EDITORIAL_FILE+"?v="+Date.now(),{cache:"no-store"});
  if(response.ok){
   const data=await response.json();
   editorialConfig={
    version:1,
    featured:Array.isArray(data.featured)?data.featured:[],
    collections:Array.isArray(data.collections)?data.collections.map((item,index)=>({
     id:String(item.id||("COL_"+(index+1))),name:String(item.name||"Coleção "+(index+1)),
     description:String(item.description||""),cover:String(item.cover||""),fanart:String(item.fanart||""),items:Array.isArray(item.items)?item.items:[]
    })):[]
   };
  }
 }catch(error){console.warn("Configuração editorial ainda não publicada:",error)}
 renderEditorialCollections();
 renderEditorialItems();
 $("editorialStatus").textContent=editorialItems.length+" obras carregadas. Configuração editorial independente.";
}
function renderEditorialCollections(){
 const select=$("editorialCollection"),previous=select.value;
 select.innerHTML='<option value="">Selecione uma coleção</option>'+
  editorialConfig.collections.map(item=>'<option value="'+escapeAttr(item.id)+'">'+escapeHtml(item.name)+'</option>').join("");
 if(editorialConfig.collections.some(item=>item.id===previous))select.value=previous;
 renderEditorialCollectionEditor();
}
function renderEditorialCollectionEditor(){
 const collection=editorialConfig.collections.find(item=>item.id===$("editorialCollection").value);
 $("editorialCollectionEditor").hidden=!collection;
 $("editorialItems").hidden=!collection;
 if(!collection)return;
 $("collectionEditorTitle").textContent="Configuração: "+collection.name;
 $("editorialCollectionName").value=collection.name||"";
 $("editorialCollectionCover").value=collection.cover||"";
 $("editorialCollectionFanart").value=collection.fanart||"";
 $("editorialCollectionDescription").value=collection.description||"";
}
function updateEditorialCollection(){
 const collection=editorialConfig.collections.find(item=>item.id===$("editorialCollection").value);
 if(!collection)return;
 collection.name=$("editorialCollectionName").value.trim()||collection.name;
 collection.cover=$("editorialCollectionCover").value.trim();
 collection.fanart=$("editorialCollectionFanart").value.trim();
 collection.description=$("editorialCollectionDescription").value.trim();
 $("collectionEditorTitle").textContent="Configuração: "+collection.name;
 const select=$("editorialCollection"),selected=select.value;
 select.innerHTML='<option value="">Selecione uma coleção</option>'+
  editorialConfig.collections.map(item=>'<option value="'+escapeAttr(item.id)+'">'+escapeHtml(item.name)+'</option>').join("");
 select.value=selected;
}
function escapeHtml(value){
 return String(value==null?"":value).replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
}
function escapeAttr(value){return escapeHtml(value)}
function renderEditorialItems(){
 const collection=editorialConfig.collections.find(item=>item.id===$("editorialCollection").value);
 if(!collection){$("editorialItems").innerHTML="";return}
 const category=$("editorialCategoryFilter").value,term=$("editorialSearch").value.trim().toLocaleLowerCase("pt-BR");
 const list=editorialItems.filter(item=>(category==="TODOS"||item.category===category)&&
  (!term||(item.name+" "+item.category+" "+item.year).toLocaleLowerCase("pt-BR").includes(term)))
  .sort((x,y)=>x.name.localeCompare(y.name,"pt-BR",{sensitivity:"base"}));
 if(!list.length){$("editorialItems").innerHTML='<div class="empty">Nenhum conteúdo encontrado com esse filtro.</div>';return}
 $("editorialItems").innerHTML=list.map(item=>{
  const featured=editorialConfig.featured.includes(item.id),inCollection=collection.items.includes(item.id);
  const image=item.poster?'<img src="'+escapeAttr(item.poster)+'" alt="" loading="lazy">':'<span class="editorial-no-poster">▶</span>';
  return '<article class="editorial-item">'+image+'<div class="editorial-item-info"><strong>'+escapeHtml(item.name)+'</strong><small>'+escapeHtml(item.category)+(item.year?" · "+escapeHtml(item.year):"")+'</small><div class="editorial-checks">'+
   '<label><input type="checkbox" data-editorial-featured="'+escapeAttr(item.id)+'" '+(featured?"checked":"")+'> Destaque</label>'+
   '<label><input type="checkbox" data-editorial-collection="'+escapeAttr(item.id)+'" '+(inCollection?"checked":"")+'> Na coleção</label>'+
   '</div></div></article>';
 }).join("");
}
function updateEditorialSelection(event){
 const feature=event.target.closest("[data-editorial-featured]");
 if(feature){
  const id=feature.dataset.editorialFeatured;
  editorialConfig.featured=editorialConfig.featured.filter(value=>value!==id);
  if(feature.checked)editorialConfig.featured.push(id);
  return;
 }
 const member=event.target.closest("[data-editorial-collection]");
 if(member){
  const collection=editorialConfig.collections.find(item=>item.id===$("editorialCollection").value);
  if(!collection)return;
  collection.items=collection.items.filter(value=>value!==member.dataset.editorialCollection);
  if(member.checked)collection.items.push(member.dataset.editorialCollection);
 }
}
function createEditorialCollection(){
 const name=$("newCollectionName").value.trim();
 if(!name)throw Error("Informe o nome da coleção.");
 if(editorialConfig.collections.some(item=>item.name.toLocaleLowerCase("pt-BR")===name.toLocaleLowerCase("pt-BR")))throw Error("Já existe uma coleção com esse nome.");
 const base="COL_"+editorialSlug(name).toUpperCase();
 let id=base,n=2;
 while(editorialConfig.collections.some(item=>item.id===id))id=base+"_"+n++;
 editorialConfig.collections.push({id,name,description:"",cover:"",fanart:"",items:[]});
 $("newCollectionName").value="";
 renderEditorialCollections();
 $("editorialCollection").value=id;
 renderEditorialCollectionEditor();
 renderEditorialItems();
 $("editorialStatus").textContent="Coleção criada. Configure a capa, descrição e conteúdos; depois salve.";
}
function deleteEditorialCollection(){
 const id=$("editorialCollection").value;
 if(!id)throw Error("Selecione a coleção que deseja excluir.");
 editorialConfig.collections=editorialConfig.collections.filter(item=>item.id!==id);
 renderEditorialCollections();
 renderEditorialItems();
 $("editorialStatus").textContent="Coleção removida do rascunho. Salve para publicar.";
}
async function saveEditorialConfig(){
 const token=await getToken();
 const url="https://api.github.com/repos/"+REPO+"/contents/"+EDITORIAL_FILE;
 const headers={"Accept":"application/vnd.github+json","Authorization":"Bearer "+token,"X-GitHub-Api-Version":"2022-11-28"};
 const current=await fetch(url,{headers,cache:"no-store"});
 let sha="";
 if(current.ok){const data=await current.json();sha=data.sha}
 else if(current.status!==404)throw Error("Falha ao consultar "+EDITORIAL_FILE+": HTTP "+current.status);
 const content=JSON.stringify({version:1,featured:editorialConfig.featured,collections:editorialConfig.collections},null,2);
 const bytes=new TextEncoder().encode(content);
 let binary="";
 for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
 const response=await fetch(url,{method:"PUT",headers,body:JSON.stringify({
  message:"Atualiza destaques e coleções pela Central LUMINART",
  content:btoa(binary),...(sha?{sha}:{})
 })});
 if(!response.ok){const result=await response.json().catch(()=>({}));throw Error("GitHub recusou "+EDITORIAL_FILE+": HTTP "+response.status+(result.message?" — "+result.message:""))}
 $("editorialStatus").textContent="Destaques e coleções publicados no GitHub.";
 $("publicationToken").value="";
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
document.querySelectorAll("[data-admin-tab]").forEach(button=>{
 button.addEventListener("click",()=>{
  const target=button.dataset.adminTab;
  document.querySelectorAll("[data-admin-tab]").forEach(tab=>{
   const selected=tab===button;
   tab.classList.toggle("active",selected);
   tab.setAttribute("aria-selected",selected?"true":"false");
  });
  document.querySelectorAll(".admin-tab-panel").forEach(panel=>{
   panel.hidden=panel.id!==target;
  });
 });
});
$("editorialCollection").addEventListener("change",()=>{renderEditorialCollectionEditor();renderEditorialItems()});
["editorialCollectionName","editorialCollectionCover","editorialCollectionFanart","editorialCollectionDescription"].forEach(id=>{
 $(id).addEventListener("input",updateEditorialCollection);
 $(id).addEventListener("change",updateEditorialCollection);
});
$("editorialSearch").addEventListener("input",renderEditorialItems);
$("editorialCategoryFilter").addEventListener("change",renderEditorialItems);
$("editorialItems").addEventListener("change",updateEditorialSelection);
$("editorialItems").addEventListener("input",updateEditorialSelection);
$("createEditorialCollection").addEventListener("click",()=>action(async()=>createEditorialCollection()));
$("deleteEditorialCollection").addEventListener("click",()=>action(async()=>deleteEditorialCollection()));
$("saveEditorialConfig").addEventListener("click",()=>action(async()=>{
 setBusy(true,"Salvando destaques e coleções");
 try{await saveEditorialConfig()}finally{setBusy(false)}
}));
loadEditorialData().catch(error=>{$("editorialStatus").textContent=error.message||String(error)});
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