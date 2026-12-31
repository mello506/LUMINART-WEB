(() => {
"use strict";
const MAP_URL="https://luminart.online/Add-on-v19/01-LUMITUBE/maps/index.php?mapa=mapa_links_desenhos.json";
const MAP_BASE="https://luminart.online/Add-on-v19/01-LUMITUBE/maps/index.php?mapa=";
const CPANEL_UPLOAD="https://luminart.online/Add-on-v19/01-LUMITUBE/upload_lumitube.php";
const MAP_FILES=["mapa_links_filmes.json","mapa_links_series.json","mapa_links_novelas.json","mapa_links_desenhos.json","mapa_links_animes.json"];
const REPO="mello506/LUMINART-WEB";
const VISUAL_FILE="catalogo_visual.json";
const $=id=>document.getElementById(id);
let entries=[],visual={version:1,items:{}},selectedKey="",activeLibrary="SERIES";
const clean=v=>String(v??"").trim();
function decodeName(value){let s=String(value||"");try{s=decodeURIComponent(s)}catch{}s=s.split(/[?#]/)[0].replace(/\\/g,"/").split("/").filter(Boolean).pop()||s;s=s.replace(/\.[a-z0-9]{2,5}$/i,"").replace(/[_]+/g," ").replace(/\s+/g," ").trim();return s||"Conteúdo"}
function first(o,n){for(const k of n)if(typeof o?.[k]==="string"&&o[k].trim())return o[k].trim();return ""}
function extract(data){let src=data;if(src&&!Array.isArray(src)&&typeof src==="object"){for(const n of ["links","map","maps","videos","desenhos","items","arquivos"])if(src[n]&&(Array.isArray(src[n])||typeof src[n]==="object")){src=src[n];break}}const out=[];const add=(key,v)=>{let target="",title="";if(typeof v==="string"){const kt=clean(key),vt=v.trim();if(/^https?:\/\//i.test(kt)){target=kt;title=decodeName(kt)}else{target=vt;title=kt}}else if(v&&typeof v==="object"){target=first(v,["url","link","path","src","target","href","arquivo"]);title=first(v,["title","titulo","name","nome","label"])}if(target)out.push({key:clean(key),title,target})};if(Array.isArray(src))src.forEach((v,i)=>add(v&&typeof v==="object"?first(v,["id","key","fantasy","fantasia","name","nome","title","titulo"])||String(i+1):String(i+1),v));else if(src&&typeof src==="object")Object.entries(src).forEach(([k,v])=>add(k,v));return out}
function keyOf(item){return clean(item.target).replace(/\\/g,"/").toLocaleLowerCase("pt-BR")}
function meta(item){return visual.items[keyOf(item)]||{}}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function updateStats(){const vals=Object.values(visual.items),collections=new Set(vals.map(x=>clean(x.collection)).filter(Boolean));$("statTotal").textContent=entries.length;$("statEdited").textContent=vals.filter(x=>x&&Object.keys(x).length).length;$("statFeatured").textContent=vals.filter(x=>x.featured===true).length;$("statCollections").textContent=collections.size}
function filtered(){const q=clean($("filterText").value).toLocaleLowerCase("pt-BR"),type=$("filterType").value,state=$("filterState").value;return entries.filter(it=>{const m=meta(it),title=m.title||it.title||decodeName(it.target),hay=(title+" "+it.target).toLocaleLowerCase("pt-BR");if(q&&!hay.includes(q))return false;const itemType=String(m.type||"DESENHOS").toUpperCase();if(activeLibrary==="FILMES"&&itemType!=="FILMES")return false;if(activeLibrary==="SERIES"&&itemType==="FILMES")return false;if(type&&itemType!==type)return false;if(state==="edited"&&!Object.keys(m).length)return false;if(state==="pending"&&Object.keys(m).length)return false;if(state==="featured"&&!m.featured)return false;return true})}
function renderList(){const list=filtered();$("resultCount").textContent=list.length+" itens";$("itemList").innerHTML=list.length?list.map(it=>{const k=keyOf(it),m=meta(it),name=m.title||it.title||decodeName(it.target);return '<button type="button" class="item-row '+(selectedKey===k?"active":"")+'" data-key="'+esc(k)+'">'+(m.poster?'<img src="'+esc(m.poster)+'" alt="">':'<span class="item-thumb">▣</span>')+'<span class="item-info"><strong>'+esc(name)+'</strong><small>'+esc(m.type||"DESENHOS")+(m.category?" · "+esc(m.category):"")+'</small></span><span class="mark">'+(m.featured?"★":"")+'</span></button>'}).join(""):'<div class="empty">Nenhum conteúdo corresponde aos filtros.</div>'}
function renderCollections(){const groups=new Map();entries.forEach(it=>{const m=meta(it),name=clean(m.collection);if(!name)return;groups.set(name,(groups.get(name)||0)+1)});const root=$("collectionList");root.innerHTML=groups.size?[...groups.entries()].sort((a,b)=>a[0].localeCompare(b[0],"pt-BR")).map(([name,count])=>'<article class="collection-card"><h3>'+esc(name)+'</h3><p>'+count+' conteúdo(s) · '+esc([...new Set(entries.filter(it=>clean(meta(it).collection)===name).map(it=>meta(it).type||"DESENHOS"))].join(", "))+'</p><button class="btn btn-ghost" type="button" data-collection="'+esc(name)+'">Ver conteúdos</button></article>').join(""):'<div class="empty">Nenhuma coleção cadastrada. Informe o mesmo nome de coleção nas fichas dos conteúdos que deseja agrupar.</div>'}
function render(){updateStats();renderList();renderCollections()}
function selectItem(k){const it=entries.find(x=>keyOf(x)===k);if(!it)return;selectedKey=k;const m=meta(it);$("itemKey").value=k;$("editorTitle").textContent=m.title||it.title||decodeName(it.target);$("editorType").textContent=m.type||"DESENHOS";$("title").value=m.title||it.title||decodeName(it.target);$("type").value=m.type||"DESENHOS";$("category").value=m.category||"";$("collection").value=m.collection||"";$("poster").value=m.poster||"";$("fanart").value=m.fanart||"";$("description").value=m.description||"";$("featured").checked=m.featured===true;preview();$("editorStatus").textContent="Arquivo de origem: "+it.target;renderList()}
function preview(){const u=clean($("poster").value);$("posterPreview").hidden=!u;$("previewHint").hidden=!!u;if(u)$("posterPreview").src=u}
function save(e){e.preventDefault();if(!selectedKey)return;const it=entries.find(x=>keyOf(x)===selectedKey);if(!it)return;visual.items[selectedKey]={title:clean($("title").value),type:$("type").value,category:clean($("category").value),collection:clean($("collection").value),poster:clean($("poster").value),fanart:clean($("fanart").value),description:clean($("description").value),featured:$("featured").checked};$("editorStatus").textContent="Alterações guardadas neste navegador. Publique para disponibilizá-las no catálogo.";render();selectItem(selectedKey)}
function removeMeta(){if(!selectedKey)return;delete visual.items[selectedKey];$("editorStatus").textContent="Personalização removida. O link original continua no mapa do cPanel.";render();selectItem(selectedKey)}
async function load(){const b=$("refresh");b.disabled=true;b.textContent="Carregando...";$("footerStatus").textContent="Lendo biblioteca";try{const [mr,vr]=await Promise.all([fetch(MAP_URL+"&v="+Date.now(),{cache:"no-store"}),fetch("./"+VISUAL_FILE+"?v="+Date.now(),{cache:"no-store"})]);if(!mr.ok)throw Error("Falha ao consultar biblioteca: HTTP "+mr.status);entries=extract(await mr.json());if(!entries.length)throw Error("O mapa não retornou links reconhecíveis.");if(vr.ok){const d=await vr.json();if(d&&d.items&&typeof d.items==="object")visual={version:1,items:d.items}}render();if(!selectedKey&&filtered().length)selectItem(keyOf(filtered()[0]));$("footerStatus").textContent=entries.length+" conteúdos disponíveis"}catch(e){$("footerStatus").textContent=e.message;$("itemList").innerHTML='<div class="empty">'+esc(e.message)+'</div>'}finally{b.disabled=false;b.textContent="Atualizar biblioteca"}}
async function publish(){const token=clean($("publicationToken").value);if(!token){$("publishStatus").textContent="Informe o token GitHub para publicar.";return}const b=$("publish");b.disabled=true;b.textContent="Publicando...";$("publishStatus").textContent="";try{const url="https://api.github.com/repos/"+REPO+"/contents/"+VISUAL_FILE,headers={"Accept":"application/vnd.github+json","Authorization":"Bearer "+token,"X-GitHub-Api-Version":"2022-11-28"};const current=await fetch(url,{headers});let sha="";if(current.ok)sha=(await current.json()).sha;else if(current.status!==404)throw Error("Não foi possível consultar o arquivo no GitHub: HTTP "+current.status);const payload=JSON.stringify({version:1,updated_at:new Date().toISOString(),items:visual.items},null,2);const bytes=new TextEncoder().encode(payload);let bin="";bytes.forEach(x=>bin+=String.fromCharCode(x));const response=await fetch(url,{method:"PUT",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({message:"Atualiza central de administração do catálogo LUMINART",content:btoa(bin),...(sha?{sha}:{})})});if(!response.ok){const d=await response.json().catch(()=>({}));throw Error("GitHub recusou a publicação: HTTP "+response.status+(d.message?" — "+d.message:""))}$("publishStatus").textContent="Catálogo visual publicado com sucesso. Aguarde a atualização do site.";$("githubToken").value=""}catch(e){$("publishStatus").textContent=e.message||String(e)}finally{b.disabled=false;b.textContent="Publicar catálogo visual"}}
async function publishMaps(){
 const token=clean($("publicationToken").value);
 if(!token){$("publishStatus").textContent="Cole o token no campo Token de publicação.";return false}
 const button=$("publishMaps");button.disabled=true;button.textContent="Enviando mapas...";
 $("publishStatus").textContent="Lendo e enviando os cinco mapas ao cPanel...";
 const results=[];
 try{
  for(const name of MAP_FILES){
   const source=await fetch(MAP_BASE+encodeURIComponent(name)+"&v="+Date.now(),{cache:"no-store"});
   if(!source.ok)throw Error("Falha ao ler "+name+": HTTP "+source.status);
   const raw=await source.text();
   let parsed;try{parsed=JSON.parse(raw)}catch{throw Error("O conteúdo de "+name+" não é um JSON válido.")}
   const form=new FormData();
   form.append("token",token);
   form.append("nome",name);
   form.append("arquivo",new Blob([JSON.stringify(parsed,null,2)],{type:"application/json"}),name);
   const response=await fetch(CPANEL_UPLOAD,{method:"POST",body:form});
   const result=await response.json().catch(()=>({}));
   if(!response.ok||result.success===false||result.sucesso===false){
    throw Error("cPanel recusou "+name+": HTTP "+response.status+(result.message?" — "+result.message:(result.mensagem?" — "+result.mensagem:"")));
   }
   results.push(name);
   $("publishStatus").textContent="Enviado "+results.length+" de "+MAP_FILES.length+": "+name;
  }
  $("publishStatus").textContent="Concluído: os cinco mapas foram enviados ao cPanel.";
  return true;
 }catch(e){
  $("publishStatus").textContent="Envio interrompido após "+results.length+" mapa(s): "+(e.message||String(e));
  return false;
 }finally{
  button.disabled=false;button.textContent="Publicar mapas no cPanel";
 }
}
async function publishAll(){
 const token=clean($("publicationToken").value);
 if(!token){$("publishStatus").textContent="Cole o token no campo Token de publicação.";return}
 const button=$("publishAll");button.disabled=true;button.textContent="Publicando tudo...";
 try{
  await publish();
  if($("publishStatus").textContent.includes("recusou")||$("publishStatus").textContent.includes("Não foi possível")||$("publishStatus").textContent.includes("Informe"))return;
  $("publicationToken").value=token;
  await publishMaps();
 }finally{button.disabled=false;button.textContent="Publicar tudo"}
}
function backup(){ $("backupData").value=JSON.stringify({version:1,items:visual.items},null,2);$("backupStatus").textContent="Cópia JSON preparada."}
function restore(){try{const d=JSON.parse($("backupData").value);if(!d||!d.items||typeof d.items!=="object"||Array.isArray(d.items))throw Error("Formato inválido: esperado objeto com items.");visual={version:1,items:d.items};render();if(selectedKey)selectItem(selectedKey);$("backupStatus").textContent="Cópia restaurada neste navegador. Publique para aplicar no catálogo."}catch(e){$("backupStatus").textContent="Não foi possível restaurar: "+e.message}}
document.querySelectorAll(".library-tab").forEach(b=>b.addEventListener("click",()=>{activeLibrary=b.dataset.library;$("filterType").value="";document.querySelectorAll(".library-tab").forEach(x=>x.classList.toggle("active",x===b));selectedKey="";renderList();const firstItem=filtered()[0];if(firstItem)selectItem(keyOf(firstItem));else{$("editorTitle").textContent=activeLibrary==="FILMES"?"Nenhum filme nesta fonte":"Nenhuma série nesta fonte";$("editorType").textContent=activeLibrary==="FILMES"?"FILMES":"SÉRIES";$("itemKey").value="";}}));
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===b));document.querySelectorAll(".tab-panel").forEach(p=>p.hidden=p.id!=="panel-"+b.dataset.tab)}));
$("itemList").addEventListener("click",e=>{const b=e.target.closest("[data-key]");if(b)selectItem(b.dataset.key)});
$("collectionList").addEventListener("click",e=>{const b=e.target.closest("[data-collection]");if(!b)return;$("filterText").value="";$("filterType").value="";$("filterState").value="";document.querySelector('[data-tab="contents"]').click();const name=b.dataset.collection;const matches=entries.filter(it=>clean(meta(it).collection)===name);$("itemList").innerHTML=matches.map(it=>{const k=keyOf(it),m=meta(it);return '<button type="button" class="item-row" data-key="'+esc(k)+'"><span class="item-info"><strong>'+esc(m.title||it.title||decodeName(it.target))+'</strong><small>'+esc(m.type||"DESENHOS")+'</small></span></button>'}).join("");$("resultCount").textContent=matches.length+" itens na coleção"});
$("editor").addEventListener("submit",save);$("remove").addEventListener("click",removeMeta);$("refresh").addEventListener("click",load);$("publish").addEventListener("click",publish);$("publishMaps").addEventListener("click",publishMaps);$("publishAll").addEventListener("click",publishAll);$("filterText").addEventListener("input",renderList);$("filterType").addEventListener("change",renderList);$("filterState").addEventListener("change",renderList);$("poster").addEventListener("input",preview);$("makeBackup").addEventListener("click",backup);$("copyBackup").addEventListener("click",async()=>{try{await navigator.clipboard.writeText($("backupData").value);$("backupStatus").textContent="JSON copiado."}catch{$("backupStatus").textContent="Selecione e copie o conteúdo manualmente."}});$("restoreBackup").addEventListener("click",restore);load();
})();