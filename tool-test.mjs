import {PDFDocument,StandardFonts,degrees,rgb} from 'pdf-lib'; import JSZip from 'jszip';
let pass=0,fail=[]; const ok=(n,c)=>c?pass++:fail.push(n);
async function sample(){const d=await PDFDocument.create();const f=await d.embedFont(StandardFonts.Helvetica);
 for(let i=1;i<=4;i++){const p=d.addPage([595,842]);p.drawText(`FolioForge page ${i} hello world`,{x:56,y:760,size:18,font:f});p.drawRectangle({x:56,y:640,width:200,height:60,color:rgb(.8,.2,.1)})}
 d.setTitle('Sample');d.setAuthor('Shaurya');return d}
const src=await sample(); const bytes=await src.save();
const load=()=>PDFDocument.load(bytes);
async function copy(idx){const s=await load(),o=await PDFDocument.create();(await o.copyPages(s,idx)).forEach(p=>o.addPage(p));return o}
// merge
{const o=await PDFDocument.create();for(const b of [bytes,bytes]){const d=await PDFDocument.load(b);(await o.copyPages(d,d.getPageIndices())).forEach(p=>o.addPage(p))}ok('merge',o.getPageCount()===8)}
ok('split/extract',(await copy([0,1])).getPageCount()===2);
ok('delete',(await copy([1,2,3])).getPageCount()===3);
ok('reverse',(await copy([3,2,1,0])).getPageCount()===4);
ok('duplicate',(await copy([0,0,1,2,3])).getPageCount()===5);
{const d=await load();d.getPage(0).setRotation(degrees(90));ok('rotate',d.getPage(0).getRotation().angle===90)}
{const d=await load();d.insertPage(1,[595,842]);ok('blank',d.getPageCount()===5)}
// edit family
for(const [name,fn] of [
 ['watermark',async d=>{const f=await d.embedFont(StandardFonts.HelveticaBold);d.getPages().forEach(p=>p.drawText('DRAFT',{x:200,y:400,size:46,font:f,opacity:.14,rotate:degrees(32)}))}],
 ['pagenum',async d=>{const f=await d.embedFont(StandardFonts.Helvetica);d.getPages().forEach((p,i)=>p.drawText(`Page ${i+1}`,{x:280,y:26,size:10,font:f}))}],
 ['header',async d=>{const f=await d.embedFont(StandardFonts.Helvetica);d.getPages().forEach(p=>{p.drawText('H',{x:42,y:800,size:10,font:f});p.drawText('F',{x:42,y:26,size:10,font:f})})}],
 ['bates',async d=>{const f=await d.embedFont(StandardFonts.HelveticaBold);d.getPages().forEach((p,i)=>p.drawText(`DOC-${i+1}`,{x:500,y:26,size:10,font:f}))}],
 ['annotate',async d=>{const f=await d.embedFont(StandardFonts.HelveticaBold);d.getPage(0).drawText('Reviewed',{x:56,y:750,size:16,font:f})}],
 ['highlight',async d=>{d.getPage(0).drawRectangle({x:48,y:670,width:500,height:54,color:rgb(1,.85,.25),opacity:.38})}],
 ['crop',async d=>{d.getPages().forEach(p=>p.setCropBox(36,36,523,770))}],
 ['metadata',async d=>{d.setTitle('New');d.setAuthor('S')}],
]){const d=await load();await fn(d);const out=await d.save();const r=await PDFDocument.load(out);ok(name,r.getPageCount()===4&&(name!=='metadata'||r.getTitle()==='New'))}
{const d=await load(),o=await PDFDocument.create();for(const i of d.getPageIndices()){const[e]=await o.embedPdf(d,[i]);const p=o.addPage([595,842]);p.drawPage(e,{x:0,y:0,width:595,height:842})}ok('resize',o.getPageCount()===4)}
{const d=await load();const out=await d.save({useObjectStreams:true});ok('optimize',(await PDFDocument.load(out)).getPageCount()===4)}
{const d=await load();ok('inspect',d.getPageCount()===4&&d.getTitle()==='Sample')}
// images->pdf + sign embed: 1x1 png
const png=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII='),c=>c.charCodeAt(0));
{const o=await PDFDocument.create();const img=await o.embedPng(png);o.addPage([595,842]).drawImage(img,{x:50,y:50,width:100,height:100});ok('img-pdf',(await PDFDocument.load(await o.save())).getPageCount()===1)}
{const d=await load();const img=await d.embedPng(png);d.getPage(3).drawImage(img,{x:365,y:56,width:180,height:64});ok('sign',(await PDFDocument.load(await d.save())).getPageCount()===4)}
// zip (pdf-jpg/png packaging)
{const z=new JSZip();z.file('page-1.jpg',png);const b=await z.generateAsync({type:'uint8array'});const r=await JSZip.loadAsync(b);ok('zip-packaging',!!r.file('page-1.jpg'))}
// pdfjs text + render availability
try{const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');const doc=await pdfjs.getDocument({data:bytes}).promise;
 let t='';for(let i=1;i<=doc.numPages;i++){const tc=await(await doc.getPage(i)).getTextContent();t+=tc.items.map(x=>x.str).join(' ')}
 ok('pdf-text',t.includes('FolioForge page 4'));ok('pdfjs-pages',doc.numPages===4);
}catch(e){fail.push('pdf-text:'+e.message)}
console.log(`PASS ${pass}  FAIL ${fail.length} ${fail.join(',')}`);
console.log('Canvas-dependent in-browser only (verified previously by smoke test): compress, grayscale, pdf-jpg, pdf-png, ocr');
