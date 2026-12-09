/* DocConvert — logica da pagina (extraido do index.html inline). Libs PDF carregadas sob demanda. */
"use strict";
/* Sem bloqueios de cópia/DevTools: código client-side é público por natureza. */
const state = { img: [], comp: [], opt: [] };
const MAX_TOTAL = 200 * 1024 * 1024;
const getEl = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function formatSize(b){ if(!isFinite(b)) return '—'; if(b<1024) return b+' B'; if(b<1048576) return (b/1024).toFixed(1)+' KB'; return (b/1048576).toFixed(2)+' MB'; }
function sleep(ms){ return new Promise(r=>setTimeout(r,ms)); }

/* Libs PDF auto-hospedadas e carregadas sob demanda (so na aba usada). */
const LIB_URLS={pdflib:"assets/lib/pdf-lib.min.js?v=20261209d",pdfjs:"assets/lib/pdf.min.js?v=20261209d"};
const libPromises={};
function loadScriptOnce(src){
  if([...document.scripts].some(s=>(s.src||"").includes(src.split("?")[0])))return Promise.resolve();
  return new Promise((res,rej)=>{const s=document.createElement("script");s.src=src;s.onload=res;s.onerror=()=>rej(new Error("Falha ao carregar "+src));document.head.appendChild(s);});
}
function loadPdfLib(){
  if(typeof PDFLib!=="undefined")return Promise.resolve();
  libPromises.pdflib ??= loadScriptOnce(LIB_URLS.pdflib);
  return libPromises.pdflib;
}
function loadPdfJs(){
  if(typeof pdfjsLib!=="undefined")return Promise.resolve();
  libPromises.pdfjs ??= loadScriptOnce(LIB_URLS.pdfjs).then(()=>{
    try{ pdfjsLib.GlobalWorkerOptions.workerSrc=new URL("assets/lib/pdf.worker.min.js?v=20261209d",document.baseURI).href; }catch(e){}
  });
  return libPromises.pdfjs;
}

/* Região viva única (role="status"): acumula avisos num intervalo curto. */
let anunciosPendentes=[],timerAnuncio=null;
function anunciar(msg){
  if(!msg)return;
  const el=document.getElementById("anuncio");
  if(!el)return;
  anunciosPendentes.push(msg);
  clearTimeout(timerAnuncio);
  timerAnuncio=setTimeout(()=>{
    const texto=anunciosPendentes.join(" ");
    anunciosPendentes=[];
    el.textContent="";
    setTimeout(()=>{el.textContent=texto;},60);
  },350);
}
// Decodifica base64 em blocos: evita estouro de pilha/memória do atob em string única (páginas em alto DPI)
function b64ToBytes(b64){
  const bin=atob(b64), len=bin.length, out=new Uint8Array(len), CH=0x8000;
  for(let i=0;i<len;i+=CH){ const n=Math.min(CH,len-i); for(let j=0;j<n;j++) out[i+j]=bin.charCodeAt(i+j); }
  return out;
}
// Aviso não-bloqueante quando as libs de CDN ainda estão carregando
function needLib(id,msg){
  log(id,msg,'err');
  showResult(id,'<span style="font-size:1.6rem">⚠️</span><div class="result-info"><strong>Bibliotecas ainda carregando</strong><span>'+esc(msg)+'</span></div>',true);
}
function sanitize(name){ return (name||'documento').replace(/[\\/:*?"<>|]+/g,'-').slice(0,80) || 'documento'; }
function baseName(name){ return (name||'documento').replace(/\.[^.\\/]+$/,''); }
function dateSuffix(d){ d=d||new Date(); const m=String(d.getMonth()+1).padStart(2,'0'), day=String(d.getDate()).padStart(2,'0'); return d.getFullYear()+'-'+m+'-'+day; }
function outName(inputName){ return sanitize(baseName(inputName))+'_'+dateSuffix()+'.pdf'; }

function switchTab(id, btn){
  const tab=btn||document.querySelector('[data-tab="'+id+'"]');
  document.querySelectorAll('.tab-btn').forEach(b=>{const on=b===tab;b.classList.toggle('active',on);b.setAttribute('aria-selected',on?'true':'false');b.tabIndex=on?0:-1;});
  document.querySelectorAll('.panel').forEach(p=>{const on=p.id==='panel-'+id;p.classList.toggle('active',on);p.hidden=!on;});
}
document.querySelectorAll('.tab-btn').forEach((b,i,arr)=>{
  b.addEventListener('click',()=>switchTab(b.dataset.tab,b));
  b.addEventListener('keydown',e=>{
    let n=null;
    if(e.key==='ArrowRight')n=(i+1)%arr.length;
    else if(e.key==='ArrowLeft')n=(i-1+arr.length)%arr.length;
    else if(e.key==='Home')n=0;
    else if(e.key==='End')n=arr.length-1;
    if(n!==null){e.preventDefault();arr[n].focus();switchTab(arr[n].dataset.tab,arr[n]);}
  });
});

// Drop zones
[['dz-img','img','file-img'],['dz-comp','comp','file-comp'],['dz-opt','opt','file-opt']].forEach(([dz,type,input])=>{
  const z=getEl(dz), inp=getEl(input);
  /* dz e <label for>: clique e teclado abrem o seletor nativamente. */
  inp.addEventListener('change',()=>{ addFiles(type,inp.files); inp.value=''; });
  ['dragenter','dragover'].forEach(ev=>z.addEventListener(ev,e=>{e.preventDefault();z.classList.add('dragover');}));
  ['dragleave','drop'].forEach(ev=>z.addEventListener(ev,e=>{e.preventDefault();z.classList.remove('dragover');}));
  z.addEventListener('drop',e=>addFiles(type,e.dataTransfer.files));
});

function addFiles(type,files){
  const arr=state[type]; let added=0;
  for(const f of files){
    if(/\.(tif|tiff)$/i.test(f.name)){ log('img','Ignorado (TIFF não suportado pelos navegadores — converta para PNG/JPG antes): '+f.name,'warn'); continue; }
    if(type!=='img' && f.type!=='application/pdf' && !/\.pdf$/i.test(f.name)){ log(type==='comp'?'comp':'opt','Ignorado (não-PDF): '+f.name,'warn'); continue; }
    if(type==='img' && !f.type.startsWith('image/')){ log('img','Ignorado (não-imagem): '+f.name,'warn'); continue; }
    if(!arr.find(x=>x.name===f.name&&x.size===f.size)){ arr.push(f); added++; }
  }
  if(type==='comp' && arr.length>1) state.comp=[arr[arr.length-1]]; // 1 por vez
  const total=arr.reduce((s,f)=>s+f.size,0);
  if(total>MAX_TOTAL){ log(type==='img'?'img':type,'⚠ Total acima de 200 MB — o navegador pode travar. Considere dividir.', 'warn'); }
  if(added) renderFileList(type);
  updateBtns();
}
function moveFile(type,i,dir){
  const arr=state[type], j=i+dir;
  if(j<0||j>=arr.length) return;
  [arr[i],arr[j]]=[arr[j],arr[i]];
  renderFileList(type);
}
function renderFileList(type){
  const list=getEl('list-'+type); list.innerHTML='';
  state[type].forEach((f,i)=>{
    const row=document.createElement('div'); row.className='file-item';
    const icon=f.type.startsWith('image/')?'🖼️':'📄';
    let extra='';
    if(type==='opt') extra='<button class="file-remove" type="button" data-act="up" title="Mover para cima" aria-label="Mover para cima">↑</button><button class="file-remove" type="button" data-act="down" title="Mover para baixo" aria-label="Mover para baixo">↓</button>';
    row.innerHTML='<span aria-hidden="true">'+icon+'</span><span class="file-name">'+esc(f.name)+'</span><span class="file-size">'+formatSize(f.size)+'</span><span class="file-actions">'+extra+'<button class="file-remove" type="button" data-act="rm" title="Remover" aria-label="Remover arquivo">✕</button></span>';
    row.querySelector('[data-act="rm"]').onclick=()=>removeFile(type,i);
    if(type==='opt'){ row.querySelector('[data-act="up"]').onclick=()=>moveFile(type,i,-1); row.querySelector('[data-act="down"]').onclick=()=>moveFile(type,i,1); }
    list.appendChild(row);
  });
  renderFileList._last ??= {};
  if(renderFileList._last[type]!==state[type].length){
    renderFileList._last[type]=state[type].length;
    anunciar(state[type].length+" arquivo(s) na lista.");
  }
}
function removeFile(type,i){ state[type].splice(i,1); renderFileList(type); updateBtns(); }
function clearFiles(type){
  state[type]=[]; renderFileList(type); hideResult(type); updateBtns();
  const lid='log-'+type; getEl(lid).innerHTML=''; getEl(lid).classList.remove('visible');
}
getEl('btn-clear-img').onclick=()=>clearFiles('img');
getEl('btn-clear-comp').onclick=()=>clearFiles('comp');
getEl('btn-clear-opt').onclick=()=>clearFiles('opt');
function updateBtns(){
  getEl('btn-convert-img').disabled=state.img.length===0;
  getEl('btn-compress').disabled=state.comp.length===0;
  getEl('btn-optimize').disabled=state.opt.length===0;
}
function setProgress(id,pct,label){
  getEl('prog-'+id).classList.add('visible');
  getEl('prog-'+id+'-fill').value=pct;
  getEl('prog-'+id+'-pct').textContent=pct+'%';
  if(label) getEl('prog-'+id+'-label').textContent=label;
}
function log(id,msg,cls){
  const el=getEl('log-'+id); el.classList.add('visible');
  const line=document.createElement('div'); if(cls) line.className='log-'+cls;
  line.textContent='['+new Date().toLocaleTimeString('pt-BR')+'] '+msg;
  el.appendChild(line); el.scrollTop=el.scrollHeight;
}
function showResult(id,html,warn){
  const el=getEl('res-'+id); el.innerHTML=html;
  el.classList.add('visible'); el.classList.toggle('warn',!!warn);
  anunciar(el.textContent.replace(/\s+/g,' ').trim().slice(0,180));
}
function hideResult(type){ getEl('res-'+type).classList.remove('visible'); getEl('prog-'+type).classList.remove('visible'); }
function downloadBlob(blob,name){
  const url=URL.createObjectURL(blob); const a=document.createElement('a');
  a.href=url; a.download=name; document.body.appendChild(a); a.click();
  setTimeout(()=>{URL.revokeObjectURL(url);a.remove();},1500);
}
function readFileAB(file){ return new Promise((res,rej)=>{ const fr=new FileReader(); fr.onload=e=>res(e.target.result); fr.onerror=()=>rej(new Error('Erro ao ler '+file.name)); fr.readAsArrayBuffer(file); }); }
function readFileDataURL(file){ return new Promise((res,rej)=>{ const fr=new FileReader(); fr.onload=e=>res(e.target.result); fr.onerror=()=>rej(new Error('Erro ao ler '+file.name)); fr.readAsDataURL(file); }); }
function loadImage(src){ return new Promise((res,rej)=>{ const img=new Image(); img.onload=()=>res(img); img.onerror=()=>rej(new Error('Falha ao carregar imagem')); img.src=src; }); }

/* Sliders + perfis */
getEl('img-quality').addEventListener('input',e=>getEl('img-quality-val').textContent=e.target.value+'%');
const PROFILES={screen:{quality:35,dpi:72,label:'Tela',est:'65–80%'},ebook:{quality:55,dpi:96,label:'eBook',est:'55–70%'},office:{quality:72,dpi:120,label:'Office',est:'40–60%'},print:{quality:85,dpi:150,label:'Impressão',est:'20–40%'},custom:{label:'Personalizado'}};
function applyProfile(name){
  document.querySelectorAll('.profile-btn').forEach(b=>{const on=b.dataset.p===name;b.classList.toggle('active-profile',on);b.setAttribute('aria-pressed',on?'true':'false');});
  const p=PROFILES[name]||PROFILES.custom;
  if(name!=='custom'){ getEl('c-quality').value=p.quality; getEl('c-dpi').value=p.dpi; }
  refreshEstimate(p.label||'Personalizado', p.est);
}
function refreshEstimate(label,est){
  const q=parseInt(getEl('c-quality').value), d=parseInt(getEl('c-dpi').value);
  getEl('est-quality').textContent=q+'%'; getEl('est-dpi').textContent=d; getEl('est-mode').textContent=label;
  getEl('est-reduction').textContent='~'+(est||(q<50?'60–80%':q<75?'35–60%':'10–35%'));
  getEl('c-quality-val').textContent=q+'%'; getEl('c-dpi-val').textContent=d+' dpi';
}
document.querySelectorAll('.profile-btn').forEach(b=>b.addEventListener('click',()=>applyProfile(b.dataset.p)));
getEl('c-quality').addEventListener('input',()=>applyProfile('custom'));
getEl('c-dpi').addEventListener('input',()=>applyProfile('custom'));

/* ═══ 1. Imagens → PDF ═══ */
getEl('btn-convert-img').addEventListener('click', convertImages);
async function convertImages(){
  if(!state.img.length) return;
  try{ await loadPdfLib(); }catch(e){ needLib('img','Não foi possível carregar a biblioteca PDF. Verifique a conexão e tente de novo.'); return; }
  if(typeof PDFLib==='undefined'){ needLib('img','Biblioteca PDF ainda carregando. Aguarde alguns segundos e tente de novo.'); return; }
  const btn=getEl('btn-convert-img'); btn.disabled=true; hideResult('img');
  getEl('log-img').innerHTML='';
  const level=getEl('pdfa-level').value, pageSize=getEl('page-size').value, orient=getEl('orientation').value;
  const quality=parseInt(getEl('img-quality').value)/100, margin=parseInt(getEl('margin-size').value);
  const doMerge=getEl('tog-merge').checked;
  const fullXmp=getEl('tog-xmp').checked;
  const title=getEl('meta-title').value.trim()||'Documento PDF', author=getEl('meta-author').value.trim()||'DocConvert';
  const subject=getEl('meta-subject').value.trim(), keywords=getEl('meta-keywords').value.trim();
  const SIZES={a4:[595.28,841.89],letter:[612,792],a3:[841.89,1190.55]};
  try{
    log('img','Iniciando — '+state.img.length+' imagem(ns) — perfil '+level.toUpperCase(),'info'); setProgress('img',5,'Iniciando...');
    const {PDFDocument}=PDFLib;
    const merged=doMerge?await PDFDocument.create():null;
    const singles=[];
    for(let idx=0;idx<state.img.length;idx++){
      const file=state.img[idx];
      setProgress('img',Math.round(5+(idx/state.img.length)*85),'Processando '+file.name+'…');
      try{
        const url=await readFileDataURL(file); const im=await loadImage(url);
        /* Compressao na origem: limita os pixels embutidos ao util na pagina
           (150 dpi na pagina final; 2560 px no modo "original") ANTES de codificar,
           entao a reducao nao depende so da qualidade JPEG. */
        const PRINT_DPI=150, MAX_ORIGINAL_DIM=2560;
        let W,H,maxWpx,maxHpx;
        if(pageSize==='original'){
          const s0=Math.min(1,MAX_ORIGINAL_DIM/Math.max(im.naturalWidth,im.naturalHeight));
          W=Math.round(im.naturalWidth*s0); H=Math.round(im.naturalHeight*s0);
          maxWpx=W; maxHpx=H;
        }else{
          let pw,ph; [pw,ph]=SIZES[pageSize];
          const aspect=im.naturalWidth/im.naturalHeight;
          W=pw; H=ph;
          if(orient==='landscape')[W,H]=[Math.max(pw,ph),Math.min(pw,ph)];
          else if(orient==='portrait')[W,H]=[Math.min(pw,ph),Math.max(pw,ph)];
          else if(aspect>1&&pw/ph<=1)[W,H]=[ph,pw];
          maxWpx=W*PRINT_DPI/72; maxHpx=H*PRINT_DPI/72;
        }
        const scale=Math.min(1,maxWpx/im.naturalWidth,maxHpx/im.naturalHeight);
        const cw=Math.max(1,Math.round(im.naturalWidth*scale)), ch=Math.max(1,Math.round(im.naturalHeight*scale));
        const cv=document.createElement('canvas'); cv.width=cw; cv.height=ch;
        cv.getContext('2d').drawImage(im,0,0,cw,ch);
        const b64=cv.toDataURL('image/jpeg',quality).split(',')[1];
        const bytes=b64ToBytes(b64);
        const doc=doMerge?merged:await PDFDocument.create();
        const emb=await doc.embedJpg(bytes);
        const page=doc.addPage([W,H]);
        const dw=W-margin*2, dh=H-margin*2, s=Math.min(dw/emb.width,dh/emb.height);
        const sw=emb.width*s, sh=emb.height*s;
        page.drawImage(emb,{x:margin+(dw-sw)/2,y:margin+(dh-sh)/2,width:sw,height:sh});
        if(!doMerge){ stampMeta(doc,{title:file.name.replace(/\.[^.]+$/,''),author,subject,keywords,level,full:fullXmp}); singles.push({doc,name:outName(file.name)}); }
        if(scale<1) log('img','↳ '+file.name+' redimensionada para '+cw+'×'+ch+'px antes de codificar (compressão)','info');
        log('img','✓ '+file.name+' → página '+Math.round(sw)+'×'+Math.round(sh)+' pt','ok');
      }catch(err){ log('img','✗ '+file.name+': '+err.message,'err'); }
    }
    setProgress('img',90,'Finalizando…');
    const before=state.img.reduce((s,f)=>s+f.size,0); let after=0;
    if(doMerge&&merged){
      stampMeta(merged,{title,author,subject,keywords,level,full:fullXmp});
      const bytes=await merged.save({useObjectStreams:true}); after=bytes.length;
      const mergedName=outName(state.img[0].name);
      downloadBlob(new Blob([bytes],{type:'application/pdf'}),mergedName);
      log('img','PDF gerado: '+mergedName+' ('+formatSize(after)+'). Lembrete: compatibilidade não certificada — valide no veraPDF se precisar de prova formal.','ok');
    } else {
      for(const {doc,name} of singles){ const b=await doc.save({useObjectStreams:true}); after+=b.length; downloadBlob(new Blob([b],{type:'application/pdf'}),name); await sleep(250); log('img','Salvo: '+name+' ('+formatSize(b.length)+')','ok'); }
    }
    setProgress('img',100,'Concluído!');
    const ratio=before>0?((1-after/before)*100).toFixed(1):'—';
    showResult('img','<span style="font-size:1.6rem">✅</span><div class="result-info"><strong>PDF gerado com sucesso!</strong><span>'+state.img.length+' imagem(ns) · Perfil '+level.toUpperCase()+'</span><div class="result-stats"><div class="stat"><span class="val">'+state.img.length+'</span><span class="lbl">Imagens</span></div><div class="stat"><span class="val">'+formatSize(before)+'</span><span class="lbl">Original</span></div><div class="stat"><span class="val">'+formatSize(after)+'</span><span class="lbl">Gerado</span></div><div class="stat green"><span class="val">'+ratio+'%</span><span class="lbl">Var.</span></div></div></div>');
  }catch(err){ log('img','Erro crítico: '+err.message,'err'); setProgress('img',100,'Erro!'); }
  finally{ btn.disabled=state.img.length===0; }
}
function stampMeta(doc,{title,author,subject,keywords,level,full}){
  const now=new Date();
  doc.setTitle(title||'');
  if(full===false){ doc.setProducer('DocConvert v2'); doc.setCreationDate(now); doc.setModificationDate(now); return; }
  doc.setAuthor(author||''); doc.setSubject(subject||'');
  doc.setKeywords(keywords?keywords.split(',').map(s=>s.trim()):[]);
  doc.setProducer('DocConvert v2 (pdf-lib)'); doc.setCreator('DocConvert — PDF compatível '+(level||'').toUpperCase());
  doc.setCreationDate(now); doc.setModificationDate(now);
}

/* ═══ 2. Compressão ═══ */
getEl('btn-compress').addEventListener('click', compressPDF);
async function compressPDF(){
  if(!state.comp.length) return;
  try{ await Promise.all([loadPdfLib(),loadPdfJs()]); }catch(e){ needLib('comp','Não foi possível carregar as bibliotecas PDF. Verifique a conexão e tente de novo.'); return; }
  if(typeof pdfjsLib==='undefined'||typeof PDFLib==='undefined'){ needLib('comp','Bibliotecas ainda carregando. Aguarde alguns segundos e tente de novo.'); return; }
  const btn=getEl('btn-compress'); btn.disabled=true; hideResult('comp'); getEl('log-comp').innerHTML='';
  const quality=parseInt(getEl('c-quality').value)/100, dpi=parseInt(getEl('c-dpi').value);
  const mode=getEl('c-mode').value, preserve=getEl('c-preserve-text').checked;
  const whiteBg=getEl('c-white-bg').checked, removeMeta=getEl('c-meta').checked;
  const scale=dpi/72;
  try{
    const file=state.comp[0], orig=file.size;
    log('comp','Carregando '+file.name+' ('+formatSize(orig)+') — modo '+mode+' — '+dpi+' dpi @ '+Math.round(quality*100)+'%','info');
    setProgress('comp',5,'Carregando PDF…');
    const buf=await readFileAB(file);
    // Clona ANTES de entregar ao PDF.js: o getDocument transfere (detached) o buffer para o worker
    const bufCopy=buf.slice(0);
    let pdf;
    try{ pdf=await pdfjsLib.getDocument({data:new Uint8Array(buf)}).promise; }
    catch(e){ throw new Error('Não foi possível abrir (protegido por senha ou corrompido). '+e.message); }
    const n=pdf.numPages;
    log('comp','PDF aberto — '+n+' página(s)','info');
    const {PDFDocument}=PDFLib;
    const out=await PDFDocument.create();
    let srcDoc=null;
    if(mode==='smart'&&preserve){
      try{ srcDoc=await PDFDocument.load(bufCopy,{ignoreEncryption:true}); }
      catch(e){ srcDoc=null; log('comp','⚠ Não foi possível reaproveitar o original para preservar texto — todas as páginas serão rasterizadas.','warn'); }
    }
    const canvas=getEl('comp-canvas'), ctx=canvas.getContext('2d');
    let kept=0, raster=0;
    for(let i=1;i<=n;i++){
      setProgress('comp',Math.round(5+(i/n)*85),'Página '+i+' de '+n+'…');
      const page=await pdf.getPage(i);
      let isTextOnly=false;
      if(mode==='smart'&&preserve&&srcDoc){
        try{
          // Operadores primeiro (barato): se há imagem, nem extrai o texto
          const ops=await page.getOperatorList();
          const fnArray=ops.fnArray||[];
          const hasImage=fnArray.some(fn=>fn===pdfjsLib.OPS.paintImageXObject||fn===pdfjsLib.OPS.paintInlineImageXObject||fn===pdfjsLib.OPS.paintImageXObjectRepeat);
          if(!hasImage){
            const txt=await page.getTextContent();
            const chars=(txt.items||[]).map(t=>t.str).join('').trim().length;
            isTextOnly=chars>50;
          }
        }catch(e){ isTextOnly=false; }
      }
      if(isTextOnly){
        const [copied]=await out.copyPages(srcDoc,[i-1]); out.addPage(copied); kept++;
        log('comp','p.'+i+' — texto vetorial preservado (sem rasterizar)','ok');
        continue;
      }
      const vp=page.getViewport({scale});
      if(vp.width*vp.height>16000000) throw new Error('Página '+i+' muito grande para '+dpi+' dpi — reduza o DPI e tente de novo.');
      canvas.width=Math.round(vp.width); canvas.height=Math.round(vp.height);
      if(whiteBg){ ctx.fillStyle='#fff'; ctx.fillRect(0,0,canvas.width,canvas.height); } else ctx.clearRect(0,0,canvas.width,canvas.height);
      await page.render({canvasContext:ctx,viewport:vp}).promise;
      const b64=canvas.toDataURL('image/jpeg',quality).split(',')[1];
      const imgBytes=b64ToBytes(b64);
      const emb=await out.embedJpg(imgBytes);
      const o=page.getViewport({scale:1});
      out.addPage([o.width,o.height]).drawImage(emb,{x:0,y:0,width:o.width,height:o.height});
      raster++;
      log('comp','p.'+i+' — '+canvas.width+'×'+canvas.height+'px → JPEG '+formatSize(imgBytes.length),'ok');
      await sleep(0);
    }
    if(removeMeta){ out.setProducer('DocConvert v2'); out.setCreator('DocConvert'); out.setKeywords([]); }
    else{ try{ const m=await pdf.getMetadata(); const inf=m.info||{};
      if(inf.Title)out.setTitle(inf.Title);
      if(inf.Author)out.setAuthor(inf.Author);
      if(inf.Subject)out.setSubject(inf.Subject);
      if(inf.Keywords)out.setKeywords(String(inf.Keywords).split(/[\s,;]+/).filter(Boolean));
      if(inf.Producer)out.setProducer(inf.Producer);
      if(inf.Creator)out.setCreator(inf.Creator);
      if(inf.CreationDate)out.setCreationDate(inf.CreationDate);
      if(inf.ModDate)out.setModificationDate(inf.ModDate);
    }catch(e){} }
    out.setModificationDate(new Date());
    setProgress('comp',93,'Salvando…');
    const bytes=await out.save({useObjectStreams:true});
    const blob=new Blob([bytes],{type:'application/pdf'});
    const name=outName(file.name);
    downloadBlob(blob,name);
    const saved=orig-bytes.length, pct=((saved/orig)*100).toFixed(1);
    setProgress('comp',100,'Concluído!');
    log('comp','Original: '+formatSize(orig)+' → Resultado: '+formatSize(bytes.length)+' ('+(saved>=0?pct+'% menor':Math.abs(pct)+'% maior — já estava otimizado')+') · '+kept+' preservada(s), '+raster+' rasterizada(s)', saved>=0?'ok':'warn');
    const good=saved>=orig*0.05;
    showResult('comp','<span style="font-size:1.6rem">'+(good?'✅':saved>=0?'⚠️':'❌')+'</span><div class="result-info"><strong>'+(good?'Compressão concluída!':saved>=0?'Ganho pequeno — PDF já estava otimizado':'Sem redução — conteúdo é texto vetorial')+'</strong><span>'+esc(file.name)+' · '+n+' pág(s) · '+dpi+' dpi · '+kept+' texto preservado</span><div class="result-stats"><div class="stat"><span class="val">'+formatSize(orig)+'</span><span class="lbl">Original</span></div><div class="stat"><span class="val">'+formatSize(bytes.length)+'</span><span class="lbl">Final</span></div><div class="stat '+(saved>0?'green':'')+'"><span class="val">'+(saved>=0?'−':'+')+formatSize(Math.abs(saved))+'</span><span class="lbl">Diferença</span></div><div class="stat '+(saved>0?'green':'')+'"><span class="val">'+Math.abs(pct)+'%</span><span class="lbl">'+(saved>=0?'Redução':'Aumento')+'</span></div></div></div>',!good);
  }catch(err){ log('comp','Erro: '+err.message,'err'); setProgress('comp',100,'Erro!'); console.error(err); }
  finally{ btn.disabled=state.comp.length===0; }
}

/* ═══ 3. Mesclar ═══ */
getEl('btn-optimize').addEventListener('click', optimizePDF);
async function optimizePDF(){
  if(!state.opt.length) return;
  try{ await loadPdfLib(); }catch(e){ needLib('opt','Não foi possível carregar a biblioteca PDF. Verifique a conexão e tente de novo.'); return; }
  if(typeof PDFLib==='undefined'){ needLib('opt','Biblioteca PDF ainda carregando. Aguarde alguns segundos e tente de novo.'); return; }
  const btn=getEl('btn-optimize'); btn.disabled=true; hideResult('opt'); getEl('log-opt').innerHTML='';
  const title=getEl('opt-title').value.trim(), author=getEl('opt-author').value.trim();
  const pass=getEl('opt-pass').value.trim();
  const op=getEl('opt-op').value;
  if(op==='meta'){ await updateMetadataOnly(); return; }
  async function updateMetadataOnly(){
    btn.disabled=true; hideResult('opt'); getEl('log-opt').innerHTML='';
    try{
      log('opt','Atualizando metadados de '+state.opt.length+' arquivo(s), sem mesclar…','info'); setProgress('opt',10,'Carregando…');
      const {PDFDocument}=PDFLib; let ok=0;
      for(let i=0;i<state.opt.length;i++){
        setProgress('opt',Math.round(10+(i/state.opt.length)*80),'Processando '+(i+1)+'/'+state.opt.length+'…');
        const f=state.opt[i];
        try{
          const doc=await PDFDocument.load(await readFileAB(f),{ignoreEncryption:true});
          if(title)doc.setTitle(title); if(author)doc.setAuthor(author);
          doc.setProducer('DocConvert v2 (pdf-lib)'); doc.setCreator('DocConvert'); doc.setModificationDate(new Date());
          const bytes=await doc.save({useObjectStreams:true});
          const name=outName(f.name);
          downloadBlob(new Blob([bytes],{type:'application/pdf'}),name); ok++;
          log('opt','✓ '+f.name+' → '+name+' ('+formatSize(bytes.length)+')','ok');
          await sleep(250);
        }catch(e){ log('opt','✗ '+f.name+' — protegido ou inválido ('+e.message+')','err'); }
      }
      setProgress('opt',100,'Concluído!');
      showResult('opt','<span style="font-size:1.6rem">✅</span><div class="result-info"><strong>Metadados atualizados!</strong><span>'+ok+' de '+state.opt.length+' arquivo(s) · nome original + data</span></div>');
    }catch(err){ log('opt','Erro: '+err.message,'err'); setProgress('opt',100,'Erro!'); }
    finally{ btn.disabled=state.opt.length===0; }
  }
  try{
    log('opt','Mesclando '+state.opt.length+' arquivo(s) na ordem da lista…','info'); setProgress('opt',10,'Carregando…');
    const {PDFDocument}=PDFLib; const merged=await PDFDocument.create(); let pages=0;
    for(let i=0;i<state.opt.length;i++){
      setProgress('opt',Math.round(10+(i/state.opt.length)*65),'Mesclando '+(i+1)+'/'+state.opt.length+'…');
      const ab=await readFileAB(state.opt[i]);
      let doc; try{ doc=await PDFDocument.load(ab,{ignoreEncryption:true}); }
      catch(e){ log('opt','✗ '+state.opt[i].name+' — protegido ou inválido ('+e.message+')','err'); continue; }
      const idx=doc.getPageIndices();
      (await merged.copyPages(doc,idx)).forEach(p=>merged.addPage(p));
      pages+=idx.length; log('opt','✓ '+state.opt[i].name+' — '+idx.length+' pág(s)','ok');
    }
    if(pages===0) throw new Error('Nenhuma página válida para mesclar.');
    setProgress('opt',82,'Metadados…');
    if(title)merged.setTitle(title); if(author)merged.setAuthor(author);
    merged.setProducer('DocConvert v2 (pdf-lib)'); merged.setCreator('DocConvert'); merged.setCreationDate(new Date());
    if(pass||getEl('opt-noprint').checked||getEl('opt-nocopy').checked)
      log('opt','⚠ Senha/flags registradas como metadados informativos — sem criptografia real (limitação do navegador).','warn');
    setProgress('opt',92,'Salvando…');
    const bytes=await merged.save({useObjectStreams:true});
    const name=outName(state.opt[0].name);
    downloadBlob(new Blob([bytes],{type:'application/pdf'}),name);
    setProgress('opt',100,'Concluído!');
    log('opt','Salvo: '+name+' ('+formatSize(bytes.length)+', '+pages+' págs)','ok');
    showResult('opt','<span style="font-size:1.6rem">✅</span><div class="result-info"><strong>Mesclagem concluída!</strong><span>'+state.opt.length+' arquivo(s) · '+pages+' página(s)</span><div class="result-stats"><div class="stat"><span class="val">'+state.opt.length+'</span><span class="lbl">Arquivos</span></div><div class="stat"><span class="val">'+pages+'</span><span class="lbl">Páginas</span></div><div class="stat green"><span class="val">'+formatSize(bytes.length)+'</span><span class="lbl">Final</span></div></div></div>');
  }catch(err){ log('opt','Erro: '+err.message,'err'); setProgress('opt',100,'Erro!'); }
  finally{ btn.disabled=state.opt.length===0; }
}
refreshEstimate('Office','40–60%');
updateBtns();

/* Service worker ocioso (pos-load): offline e extra, nao compete com a abertura. */
if("serviceWorker" in navigator){
  const registrarSW=()=>{
    if("requestIdleCallback" in window)window.requestIdleCallback(()=>navigator.serviceWorker.register("sw.js").catch(()=>{}),{timeout:4000});
    else setTimeout(()=>navigator.serviceWorker.register("sw.js").catch(()=>{}),1500);
  };
  if(document.readyState==="complete")registrarSW();
  else window.addEventListener("load",registrarSW,{once:true});
}
