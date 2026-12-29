import { useEffect, useMemo, useRef, useState } from 'react'
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib'
import JSZip from 'jszip'
import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

type Cat = 'Organise'|'Convert'|'Edit'|'Secure & Inspect'
type Tool = {id:string;name:string;desc:string;cat:Cat;needs:'pdf'|'pdfs'|'images'|'any'}
const TOOLS:Tool[]=[
 {id:'merge',name:'Merge PDF',desc:'Combine files in your exact order',cat:'Organise',needs:'pdfs'},
 {id:'split',name:'Split PDF',desc:'Extract ranges or burst every page',cat:'Organise',needs:'pdf'},
 {id:'extract',name:'Extract Pages',desc:'Pull selected pages into a new PDF',cat:'Organise',needs:'pdf'},
 {id:'delete',name:'Delete Pages',desc:'Remove pages you no longer need',cat:'Organise',needs:'pdf'},
 {id:'reverse',name:'Reverse Pages',desc:'Flip the whole document order',cat:'Organise',needs:'pdf'},
 {id:'duplicate',name:'Duplicate Pages',desc:'Repeat selected pages in place',cat:'Organise',needs:'pdf'},
 {id:'rotate',name:'Rotate PDF',desc:'Turn pages 90°, 180° or 270°',cat:'Organise',needs:'pdf'},
 {id:'blank',name:'Insert Blank Page',desc:'Add a blank page at any position',cat:'Organise',needs:'pdf'},
 {id:'compress',name:'Compress PDF',desc:'Shrink scans with quality control',cat:'Convert',needs:'pdf'},
 {id:'pdf-jpg',name:'PDF to JPG',desc:'Every page as a high-res image',cat:'Convert',needs:'pdf'},
 {id:'pdf-png',name:'PDF to PNG',desc:'Lossless page images in a zip',cat:'Convert',needs:'pdf'},
 {id:'img-pdf',name:'Images to PDF',desc:'JPG & PNG into one clean PDF',cat:'Convert',needs:'images'},
 {id:'grayscale',name:'Grayscale PDF',desc:'Convert colour pages to grey',cat:'Convert',needs:'pdf'},
 {id:'ocr',name:'OCR PDF',desc:'Read scanned pages into text',cat:'Convert',needs:'pdf'},
 {id:'text',name:'PDF to Text',desc:'Extract selectable text instantly',cat:'Convert',needs:'pdf'},
 {id:'watermark',name:'Watermark',desc:'Diagonal stamp on every page',cat:'Edit',needs:'pdf'},
 {id:'pagenum',name:'Page Numbers',desc:'Clean numbering, your format',cat:'Edit',needs:'pdf'},
 {id:'header',name:'Header & Footer',desc:'Add running text top and bottom',cat:'Edit',needs:'pdf'},
 {id:'bates',name:'Bates Numbering',desc:'Legal-style sequential stamps',cat:'Edit',needs:'pdf'},
 {id:'annotate',name:'Add Text',desc:'Write anywhere on any page',cat:'Edit',needs:'pdf'},
 {id:'sign',name:'Sign PDF',desc:'Draw or type your signature',cat:'Edit',needs:'pdf'},
 {id:'highlight',name:'Highlight Box',desc:'Mark a region on selected pages',cat:'Edit',needs:'pdf'},
 {id:'crop',name:'Crop PDF',desc:'Trim margins on every page',cat:'Edit',needs:'pdf'},
 {id:'resize',name:'Resize Pages',desc:'Fit to A4 or US Letter',cat:'Edit',needs:'pdf'},
 {id:'metadata',name:'Edit Metadata',desc:'Title, author, subject, keywords',cat:'Secure & Inspect',needs:'pdf'},
 {id:'optimize',name:'Optimise & Repair',desc:'Rebuild, clean and shrink structure',cat:'Secure & Inspect',needs:'pdf'},
 {id:'inspect',name:'Inspect PDF',desc:'Pages, size, metadata, fonts info',cat:'Secure & Inspect',needs:'pdf'},
]
const save=(b:Blob,name:string)=>{const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}
const pdfBlob=(u:Uint8Array)=>new Blob([u as BlobPart],{type:'application/pdf'})
const base=(n:string)=>n.replace(/\.pdf$/i,'')
const kb=(n:number)=>n>1048576?(n/1048576).toFixed(2)+' MB':(n/1024).toFixed(1)+' KB'
function range(s:string,total:number){const o:number[]=[];for(const p of s.split(',')){const m=p.trim().match(/^(\d+)(?:-(\d+))?$/);if(!m)continue;for(let i=Math.min(+m[1],+(m[2]||m[1]));i<=Math.max(+m[1],+(m[2]||m[1]));i++)if(i>=1&&i<=total&&!o.includes(i-1))o.push(i-1)}return o}

export default function App(){
 const [tool,setTool]=useState<Tool>(TOOLS[0]);const [cat,setCat]=useState<'All'|Cat>('All')
 const [files,setFiles]=useState<File[]>([]);const [busy,setBusy]=useState(false)
 const [msg,setMsg]=useState('Drop a file to begin. Everything runs on this device — no uploads, ever.')
 const [out,setOut]=useState('');const [thumbs,setThumbs]=useState<string[]>([]);const [pages,setPages]=useState(0)
 const [rng,setRng]=useState('1-2');const [txt,setTxt]=useState('DRAFT');const [txt2,setTxt2]=useState('')
 const [num,setNum]=useState(90);const [quality,setQuality]=useState(65);const [query,setQuery]=useState('')
 const input=useRef<HTMLInputElement>(null);const sig=useRef<HTMLCanvasElement>(null);const drawing=useRef(false)
 const [theme,setTheme]=useState(()=>localStorage.getItem('ff-theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'))
 const [drag,setDrag]=useState(0);const [copied,setCopied]=useState(false)
 useEffect(()=>{document.documentElement.dataset.theme=theme;localStorage.setItem('ff-theme',theme)},[theme])
 useEffect(()=>{const io=new IntersectionObserver(es=>es.forEach(e=>e.isIntersecting&&e.target.classList.add('in')),{threshold:.08});document.querySelectorAll('.reveal').forEach(el=>io.observe(el));return()=>io.disconnect()},[cat,query])
 useEffect(()=>{const h=(e:KeyboardEvent)=>{if(e.key==='/'&&!/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)){e.preventDefault();document.querySelector<HTMLInputElement>('.search')?.focus()}};addEventListener('keydown',h);return()=>removeEventListener('keydown',h)},[])
 const pdfs=useMemo(()=>files.filter(f=>/\.pdf$/i.test(f.name)),[files])
 const images=useMemo(()=>files.filter(f=>f.type.startsWith('image/')),[files])
 const shown=TOOLS.filter(t=>(cat==='All'||t.cat===cat)&&(t.name+t.desc).toLowerCase().includes(query.toLowerCase()))

 useEffect(()=>{let dead=false;(async()=>{setThumbs([]);setPages(0);if(!pdfs[0])return;try{
   const doc=await pdfjs.getDocument({data:new Uint8Array(await pdfs[0].arrayBuffer())}).promise;if(dead)return;setPages(doc.numPages)
   const t:string[]=[];for(let i=1;i<=Math.min(doc.numPages,12);i++){const p=await doc.getPage(i);const v=p.getViewport({scale:.32});const c=document.createElement('canvas');c.width=v.width;c.height=v.height;await p.render({canvasContext:c.getContext('2d')!,viewport:v} as never).promise;t.push(c.toDataURL())}
   if(!dead)setThumbs(t)}catch{}})();return()=>{dead=true}},[pdfs[0]?.name,pdfs[0]?.size])

 const add=(l:FileList|File[])=>{const f=[...l];if(!f.length)return;setFiles(p=>[...p,...f]);setMsg(`${f.length} file${f.length>1?'s':''} added. Pick a tool, set options, run. It never leaves this browser.`)}
 const load=async(f:File)=>PDFDocument.load(await f.arrayBuffer(),{ignoreEncryption:true})
 const needPdf=()=>{if(!pdfs[0])throw Error('Add a PDF first.');return pdfs[0]}
 const copyTo=async(src:PDFDocument,idx:number[])=>{const o=await PDFDocument.create();(await o.copyPages(src,idx)).forEach(p=>o.addPage(p));return o}
 const renderPages=async(f:File,scale:number,gray=false)=>{const doc=await pdfjs.getDocument({data:new Uint8Array(await f.arrayBuffer())}).promise;const cs:HTMLCanvasElement[]=[]
   for(let i=1;i<=doc.numPages;i++){const p=await doc.getPage(i);const v=p.getViewport({scale});const c=document.createElement('canvas');c.width=v.width;c.height=v.height;const x=c.getContext('2d')!;x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);await p.render({canvasContext:c.getContext('2d')!,viewport:v} as never).promise
   if(gray){const d=x.getImageData(0,0,c.width,c.height);for(let j=0;j<d.data.length;j+=4){const g=.299*d.data[j]+.587*d.data[j+1]+.114*d.data[j+2];d.data[j]=d.data[j+1]=d.data[j+2]=g}x.putImageData(d,0,0)}cs.push(c)}return cs}
 const canvasPdf=async(cs:HTMLCanvasElement[],q:number)=>{const o=await PDFDocument.create();for(const c of cs){const b=await new Promise<Blob>(r=>c.toBlob(x=>r(x!),'image/jpeg',q));const img=await o.embedJpg(new Uint8Array(await b.arrayBuffer()));const p=o.addPage([c.width*.75,c.height*.75]);p.drawImage(img,{x:0,y:0,width:p.getWidth(),height:p.getHeight()})}return o}

 const run=async()=>{setBusy(true);setOut('');try{const id=tool.id;const f=tool.needs==='images'?undefined:needPdf();const name=f?base(f.name):'folioforge'
  if(id==='merge'){if(pdfs.length<2)throw Error('Merge needs at least two PDFs.');const o=await PDFDocument.create();for(const x of pdfs){const d=await load(x);(await o.copyPages(d,d.getPageIndices())).forEach(p=>o.addPage(p))}save(pdfBlob(await o.save()),'merged.pdf');setMsg(`Merged ${pdfs.length} PDFs into ${o.getPageCount()} pages.`)}
  else if(id==='img-pdf'){if(!images.length)throw Error('Add JPG or PNG images first.');const o=await PDFDocument.create();for(const x of images){const b=new Uint8Array(await x.arrayBuffer());const img=x.type.includes('png')?await o.embedPng(b):await o.embedJpg(b);const p=o.addPage([595,842]);const s=Math.min(535/img.width,782/img.height);p.drawImage(img,{x:(595-img.width*s)/2,y:(842-img.height*s)/2,width:img.width*s,height:img.height*s})}save(pdfBlob(await o.save()),'images.pdf');setMsg(`Built a ${images.length}-page PDF from your images.`)}
  else if(id==='pdf-jpg'||id==='pdf-png'){const cs=await renderPages(f!,2);const zip=new JSZip();for(let i=0;i<cs.length;i++)zip.file(`page-${i+1}.${id==='pdf-jpg'?'jpg':'png'}`,await new Promise<Blob>(r=>cs[i].toBlob(b=>r(b!),id==='pdf-jpg'?'image/jpeg':'image/png',.92)));save(await zip.generateAsync({type:'blob'}),`${name}-images.zip`);setMsg(`${cs.length} page images zipped and downloaded.`)}
  else if(id==='compress'||id==='grayscale'){const cs=await renderPages(f!,id==='compress'?1.35:1.8,id==='grayscale');const o=await canvasPdf(cs,id==='compress'?quality/100:.88);const bytes=await o.save();save(pdfBlob(bytes),`${name}-${id}.pdf`);setMsg(`${id==='compress'?'Compressed':'Grayscaled'}: ${kb(f!.size)} → ${kb(bytes.length)}.`)}
  else if(id==='text'||id==='ocr'){let text='';if(id==='text'){const doc=await pdfjs.getDocument({data:new Uint8Array(await f!.arrayBuffer())}).promise;for(let i=1;i<=doc.numPages;i++){const tc=await(await doc.getPage(i)).getTextContent();text+=`\n\n--- Page ${i} ---\n`+tc.items.map((x:any)=>x.str).join(' ')}}
    else{setMsg('OCR engine loading in your browser… first run downloads the language model.');const T=(await import('tesseract.js')).default;const cs=await renderPages(f!,2);for(let i=0;i<cs.length;i++){setMsg(`OCR reading page ${i+1} of ${cs.length}…`);const r=await T.recognize(cs[i],'eng');text+=`\n\n--- Page ${i+1} ---\n`+r.data.text}}
    save(new Blob([text.trim()],{type:'text/plain'}),`${name}-${id}.txt`);setOut(text.trim().slice(0,6000));setMsg(`${id==='ocr'?'OCR':'Text extraction'} complete — .txt downloaded.`)}
  else{const d=await load(f!);const total=d.getPageCount();const idx=range(rng,total);const font=await d.embedFont(StandardFonts.HelveticaBold);const fontR=await d.embedFont(StandardFonts.Helvetica)
   if(id==='split'||id==='extract'){if(!idx.length)throw Error('Enter pages like 1-3, 5');const o=await copyTo(d,idx);save(pdfBlob(await o.save()),`${name}-pages.pdf`);setMsg(`Extracted ${idx.length} of ${total} pages.`)}
   else if(id==='delete'){if(!idx.length||idx.length>=total)throw Error('Choose some, not all, pages to delete.');const o=await copyTo(d,d.getPageIndices().filter(i=>!idx.includes(i)));save(pdfBlob(await o.save()),`${name}-trimmed.pdf`);setMsg(`Deleted ${idx.length} page(s).`)}
   else if(id==='reverse'){const o=await copyTo(d,[...d.getPageIndices()].reverse());save(pdfBlob(await o.save()),`${name}-reversed.pdf`);setMsg('Page order reversed.')}
   else if(id==='duplicate'){const sel=idx.length?idx:[0];const order:number[]=[];d.getPageIndices().forEach(i=>{order.push(i);if(sel.includes(i))order.push(i)});const o=await copyTo(d,order);save(pdfBlob(await o.save()),`${name}-duplicated.pdf`);setMsg(`Duplicated ${sel.length} page(s).`)}
   else if(id==='rotate'){(idx.length?idx:d.getPageIndices()).forEach(i=>{const p=d.getPage(i);p.setRotation(degrees((p.getRotation().angle+num)%360))});save(pdfBlob(await d.save()),`${name}-rotated.pdf`);setMsg(`Rotated by ${num}°.`)}
   else if(id==='blank'){const at=Math.min(Math.max(num,1),total+1);const ref=d.getPage(Math.min(at-1,total-1)).getSize();d.insertPage(at-1,[ref.width,ref.height]);save(pdfBlob(await d.save()),`${name}-blank.pdf`);setMsg(`Blank page inserted at position ${at}.`)}
   else if(id==='watermark'){d.getPages().forEach(p=>{const{width,height}=p.getSize();p.drawText(txt||'DRAFT',{x:width/2-font.widthOfTextAtSize(txt||'DRAFT',46)/2,y:height/2,size:46,font,color:rgb(.85,.22,.12),opacity:.14,rotate:degrees(32)})});save(pdfBlob(await d.save()),`${name}-watermark.pdf`);setMsg('Watermark applied to every page.')}
   else if(id==='pagenum'){d.getPages().forEach((p,i)=>{const s=(txt||'Page {n} of {total}').replace('{n}',String(i+1)).replace('{total}',String(total));p.drawText(s,{x:p.getWidth()/2-fontR.widthOfTextAtSize(s,10)/2,y:26,size:10,font:fontR,color:rgb(.35,.35,.35)})});save(pdfBlob(await d.save()),`${name}-numbered.pdf`);setMsg('Page numbers added.')}
   else if(id==='header'){d.getPages().forEach(p=>{if(txt)p.drawText(txt,{x:42,y:p.getHeight()-34,size:10,font:fontR,color:rgb(.35,.35,.35)});if(txt2)p.drawText(txt2,{x:42,y:26,size:10,font:fontR,color:rgb(.35,.35,.35)})});save(pdfBlob(await d.save()),`${name}-header.pdf`);setMsg('Header and footer added.')}
   else if(id==='bates'){d.getPages().forEach((p,i)=>{const s=`${txt||'DOC'}-${String(num+i).padStart(6,'0')}`;p.drawText(s,{x:p.getWidth()-42-font.widthOfTextAtSize(s,10),y:26,size:10,font,color:rgb(.1,.1,.1)})});save(pdfBlob(await d.save()),`${name}-bates.pdf`);setMsg('Bates numbers stamped.')}
   else if(id==='annotate'){const p=d.getPage((idx[0]??0));p.drawText(txt||'Note',{x:56,y:p.getHeight()-90,size:Math.max(10,num),font,color:rgb(.85,.22,.12)});save(pdfBlob(await d.save()),`${name}-annotated.pdf`);setMsg('Text added to the selected page.')}
   else if(id==='highlight'){(idx.length?idx:[0]).forEach(i=>{const p=d.getPage(i);p.drawRectangle({x:48,y:p.getHeight()-170,width:p.getWidth()-96,height:54,color:rgb(1,.85,.25),opacity:.38})});save(pdfBlob(await d.save()),`${name}-highlight.pdf`);setMsg('Highlight box placed — adjust pages and re-run if needed.')}
   else if(id==='sign'){const c=sig.current!;const url=c.toDataURL('image/png');const bytes=Uint8Array.from(atob(url.split(',')[1]),ch=>ch.charCodeAt(0));const img=await d.embedPng(bytes);const p=d.getPage(idx[0]??total-1);p.drawImage(img,{x:p.getWidth()-230,y:56,width:180,height:64});if(txt)p.drawText(txt,{x:p.getWidth()-230,y:42,size:9,font:fontR,color:rgb(.4,.4,.4)});save(pdfBlob(await d.save()),`${name}-signed.pdf`);setMsg('Signature placed on the selected page.')}
   else if(id==='crop'){d.getPages().forEach(p=>{const{width,height}=p.getSize();p.setCropBox(num,num,width-2*num,height-2*num)});save(pdfBlob(await d.save()),`${name}-cropped.pdf`);setMsg(`Cropped ${num}pt from every edge.`)}
   else if(id==='resize'){const[W,H]=txt==='Letter'?[612,792]:[595,842];const o=await PDFDocument.create();for(const i of d.getPageIndices()){const[ep]=await o.embedPdf(d,[i]);const p=o.addPage([W,H]);const s=Math.min(W/ep.width,H/ep.height);p.drawPage(ep,{x:(W-ep.width*s)/2,y:(H-ep.height*s)/2,width:ep.width*s,height:ep.height*s})}save(pdfBlob(await o.save()),`${name}-${txt||'A4'}.pdf`);setMsg(`Every page fitted to ${txt||'A4'}.`)}
   else if(id==='metadata'){if(txt)d.setTitle(txt);if(txt2)d.setAuthor(txt2);d.setProducer('FolioForge');d.setModificationDate(new Date());save(pdfBlob(await d.save()),`${name}-metadata.pdf`);setMsg('Metadata updated.')}
   else if(id==='optimize'){d.setProducer('FolioForge');const bytes=await d.save({useObjectStreams:true});save(pdfBlob(bytes),`${name}-optimised.pdf`);setMsg(`Rebuilt cleanly: ${kb(f!.size)} → ${kb(bytes.length)}.`)}
   else if(id==='inspect'){const s=d.getPage(0).getSize();setOut([`File        ${f!.name}`,`Pages       ${total}`,`Size        ${kb(f!.size)}`,`Page size   ${Math.round(s.width)} × ${Math.round(s.height)} pt`,`Title       ${d.getTitle()||'—'}`,`Author      ${d.getAuthor()||'—'}`,`Subject     ${d.getSubject()||'—'}`,`Keywords    ${d.getKeywords()||'—'}`,`Creator     ${d.getCreator()||'—'}`,`Producer    ${d.getProducer()||'—'}`,`Created     ${d.getCreationDate()?.toLocaleString()||'—'}`,`Modified    ${d.getModificationDate()?.toLocaleString()||'—'}`].join('\n'));setMsg('Inspection complete — nothing was uploaded.')}
  }
 }catch(e){setMsg(e instanceof Error?e.message:'That file could not be processed.')}finally{setBusy(false)}}

 const pick=(t:Tool)=>{setTool(t);document.getElementById('workspace')?.scrollIntoView({behavior:'smooth'});
  if(t.id==='pagenum')setTxt('Page {n} of {total}');else if(t.id==='watermark')setTxt('DRAFT');else if(t.id==='bates'){setTxt('DOC');setNum(1)}
  else if(t.id==='blank')setNum(1);else if(t.id==='crop')setNum(36);else if(t.id==='annotate'){setTxt('Reviewed ✓');setNum(16)}else if(t.id==='resize')setTxt('A4')}
 const sigPos=(e:React.PointerEvent)=>{const c=sig.current!,r=c.getBoundingClientRect();return{x:(e.clientX-r.left)*c.width/r.width,y:(e.clientY-r.top)*c.height/r.height}}
 const needsRange=['split','extract','delete','duplicate','rotate','annotate','sign','highlight'].includes(tool.id)
 const needsText=['watermark','pagenum','header','bates','annotate','sign','metadata','resize'].includes(tool.id)
 const needsNum=['rotate','blank','bates','annotate','crop'].includes(tool.id)

 return <div onDragEnter={e=>{e.preventDefault();setDrag(d=>d+1)}} onDragLeave={()=>setDrag(d=>Math.max(0,d-1))} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();setDrag(0);add(e.dataTransfer.files)}}>
  {drag>0&&<div className="dragOverlay"><div><b>Drop to add files</b><span>They stay on this device</span></div></div>}
  <header className="nav"><a className="brand"><span className="logo">F</span>FolioForge</a>
   <nav><a href="#tools">Tools</a><a href="#workspace">Workspace</a><a href="#privacy">Privacy</a></nav>
   <span className="pill"><i/>100% private · no uploads</span><button className="themeBtn" aria-label="Toggle dark mode" onClick={()=>setTheme(theme==='dark'?'light':'dark')}>{theme==='dark'?'☀':'☾'}</button></header>

  <section className="hero reveal"><div>
    <p className="eyebrow">27 tools · one workspace · zero servers</p>
    <h1>Every PDF tool.<br/><em>Zero uploads.</em></h1>
    <p className="lede">Merge, compress, OCR, sign, annotate and convert — entirely inside your browser. Your documents never touch a server, because there isn’t one.</p>
    <div className="cta"><button className="primary" onClick={()=>input.current?.click()}>Select files</button><a href="#tools" className="ghost">Browse 27 tools ↓</a></div>
    <div className="stats"><div><b>27</b><span>tools</span></div><div><b>0</b><span>uploads</span></div><div><b>∞</b><span>files, free</span></div><div><b>100%</b><span>client-side</span></div></div>
  </div>
  <div className="heroCard" id="workspace">
    <div className="cardHead"><span>{tool.cat}</span><b>{tool.name}</b></div>
    <button className="drop" onClick={()=>input.current?.click()}><strong>Drop PDFs or images</strong><span>or click to browse — processed locally</span></button>
    <input ref={input} type="file" multiple accept="application/pdf,image/png,image/jpeg" hidden onChange={e=>e.target.files&&add(e.target.files)}/>
    {!!files.length&&<div className="fileBar"><span>{files.length} file{files.length>1?'s':''} ready</span><button onClick={()=>{setFiles([]);setOut('');setMsg('Cleared. Drop a file to begin.')}}>Clear all</button></div>}{!!files.length&&<ul className="files">{files.map((f,i)=><li key={i}><span className="fname">{f.name}<small>{kb(f.size)}{i===0&&pages?` · ${pages} pages`:''}</small></span>
      <span className="fbtns"><button aria-label="Move up" onClick={()=>setFiles(p=>{const n=[...p];if(i>0)[n[i-1],n[i]]=[n[i],n[i-1]];return n})}>↑</button>
      <button aria-label="Move down" onClick={()=>setFiles(p=>{const n=[...p];if(i<n.length-1)[n[i+1],n[i]]=[n[i],n[i+1]];return n})}>↓</button>
      <button aria-label="Remove" onClick={()=>setFiles(p=>p.filter((_,j)=>j!==i))}>×</button></span></li>)}</ul>}
    {!!thumbs.length&&<div className="thumbs">{thumbs.map((t,i)=><figure key={i}><img src={t} alt={`Page ${i+1}`}/><figcaption>{i+1}</figcaption></figure>)}</div>}
    <div className="opts">
      {needsRange&&<label>Pages<input value={rng} onChange={e=>setRng(e.target.value)} placeholder="1-3, 5"/></label>}
      {needsText&&<label>{tool.id==='metadata'?'Title':tool.id==='header'?'Header':tool.id==='resize'?'Page size':'Text'}
        {tool.id==='resize'?<select value={txt} onChange={e=>setTxt(e.target.value)}><option>A4</option><option>Letter</option></select>
        :<input value={txt} onChange={e=>setTxt(e.target.value)}/>}</label>}
      {(tool.id==='header'||tool.id==='metadata')&&<label>{tool.id==='header'?'Footer':'Author'}<input value={txt2} onChange={e=>setTxt2(e.target.value)}/></label>}
      {needsNum&&<label>{tool.id==='rotate'?'Angle':tool.id==='blank'?'Insert at page':tool.id==='bates'?'Start number':tool.id==='crop'?'Crop (pt)':'Font size'}
        {tool.id==='rotate'?<select value={num} onChange={e=>setNum(+e.target.value)}><option>90</option><option>180</option><option>270</option></select>
        :<input type="number" value={num} onChange={e=>setNum(+e.target.value)}/>}</label>}
      {tool.id==='compress'&&<label className="wide">Quality · {quality}%<input type="range" min={25} max={92} value={quality} onChange={e=>setQuality(+e.target.value)}/></label>}
      {tool.id==='sign'&&<div className="sigWrap"><span>Draw your signature</span>
        <canvas ref={sig} width={560} height={160}
          onPointerDown={e=>{drawing.current=true;const c=sig.current!.getContext('2d')!;c.lineWidth=3;c.lineCap='round';c.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue('--ink').trim()||'#141414';const p=sigPos(e);c.beginPath();c.moveTo(p.x,p.y)}}
          onPointerMove={e=>{if(!drawing.current)return;const c=sig.current!.getContext('2d')!;const p=sigPos(e);c.lineTo(p.x,p.y);c.stroke()}}
          onPointerUp={()=>drawing.current=false}/>
        <button className="clear" onClick={()=>sig.current!.getContext('2d')!.clearRect(0,0,560,160)}>Clear</button></div>}
    </div>
    <button className="run" disabled={busy||!files.length} onClick={run}>{busy?'Working locally…':`Run ${tool.name} →`}</button>
    <p className="msg" role="status" aria-live="polite">{busy&&<span className="spinner"/>}{msg}</p>{out&&<div className="outWrap"><button className="copyBtn" onClick={async()=>{await navigator.clipboard.writeText(out);setCopied(true);setTimeout(()=>setCopied(false),1600)}}>{copied?'Copied ✓':'Copy output'}</button><pre>{out}</pre></div>}
  </div></section>

  <section className="tools reveal" id="tools">
    <div className="toolsHead"><div><p className="eyebrow">The full toolkit</p><h2>Pick a tool. <em>Keep your files.</em></h2></div>
    <input className="search" placeholder="Search 27 tools…  ( / )" aria-label="Search tools" value={query} onChange={e=>setQuery(e.target.value)}/></div>
    <div className="tabs">{(['All','Organise','Convert','Edit','Secure & Inspect'] as const).map(c=>
      <button key={c} className={cat===c?'on':''} onClick={()=>setCat(c)}>{c}</button>)}</div>
    <div className="grid">{shown.map((t,i)=><button key={t.id} className={'card'+(tool.id===t.id?' active':'')} onClick={()=>pick(t)}>
      <span className="num">{String(TOOLS.indexOf(t)+1).padStart(2,'0')}</span><b>{t.name}</b><small>{t.desc}</small><span className="cat">{t.cat}</span></button>)}</div>
    {!shown.length&&<p className="none">No tool matches “{query}”.</p>}
  </section>

  <section className="privacy reveal" id="privacy">
    <h2>Private by architecture,<br/><em>not by promise.</em></h2>
    <div className="prow">
      <div><b>No server</b><p>Every byte is processed with pdf-lib, PDF.js and Tesseract.js running in this tab.</p></div>
      <div><b>No accounts</b><p>No sign-up, no watermarks, no page limits, no “premium” unlock.</p></div>
      <div><b>No trace</b><p>Close the tab and the files, previews and results are gone with it.</p></div>
    </div>
  </section>
  <footer><span className="logo sm">F</span> FolioForge — built by Shaurya Srivastava · React + TypeScript · Your documents stay yours.</footer>
 </div>
}
