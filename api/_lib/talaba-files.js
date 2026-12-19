import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
export const mime = {
  pdf:'application/pdf',
  docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
const paged = new Set(['mustaqil','referat','diplom','kurs','slides']);
function text(value='', max=250) {
  if(typeof value !== 'string'||value.length>max)throw new Error('size');
  return value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\u202a-\u202e]/g,'').trim();
}
export function normalizeDoc(input,format){
  if(!Object.hasOwn(mime,format)||!input||typeof input!=='object')throw new Error('format');
  const data={};
  for(const key of ['uni','title','name','type','subject','author','teacher','group','city','faculty']){
    data[key]=text(input[key]).replace(/\s+/g,' ');
  }
  if(!data.name||!data.title||!data.subject||!data.uni)throw new Error('missing');
  if(!Array.isArray(input.parts)||input.parts.length>100)throw new Error('sections');
  data.parts=input.parts.map(p=>({title:text(p.title,800),text:text(p.text,12000)}));
  if(!data.parts.length&&format!=='xlsx')throw new Error('empty');
  if(format==='pptx'&&data.parts.length>20)throw new Error('slides');
  if(paged.has(data.type)&&data.parts.length>32)throw new Error('pages');
  if(format==='xlsx'){
    if(!Array.isArray(input.rows)||!input.rows.length||input.rows.length>151)throw new Error('rows');
    data.rows=input.rows.map(r=>{
      if(!Array.isArray(r)||!r.length||r.length>8)throw new Error('columns');
      return r.map(v=>Number.isFinite(v)?v:text(v,4096));
    });
  }
  if(JSON.stringify(data).length>210000)throw new Error('size');
  return data;
}
function meta(d) {
  return [d.author&&((d.type==='cv'?'':'Bajardi — ')+d.author),d.group&&'Guruh — '+d.group,
    d.teacher&&'Tekshirdi — '+d.teacher,[d.city,new Date().getFullYear()].filter(Boolean).join(' · ')].filter(Boolean);
}
function makePdf(d){
  const PDFDocument=require('pdfkit');
  const pdf=new PDFDocument({size:'A4',margin:54,info:{Title:d.title,Creator:'Vibe Talaba'}});
  const chunks=[];
  const result=new Promise((resolve,reject)=>{
    pdf.on('data',x=>chunks.push(x));pdf.on('end',()=>resolve(Buffer.concat(chunks)));pdf.on('error',reject);
  });
  const regular=require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf');
  const bold=require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf');
  pdf.registerFont('Body',regular).registerFont('Head',bold);
  const W=pdf.page.width-108;
  const header = (t,size=16,align='left')=>pdf.font('Head').fontSize(size).fillColor('#123355').text(t,{align,width:W,lineGap:3}).moveDown(.6);
  const para = (t,size=12,align='left')=>pdf.font('Body').fontSize(size).fillColor('#23384c').text(t,{align,width:W,lineGap:5}).moveDown(.6);
  if(paged.has(d.type)){
    pdf.moveTo(54,48).lineTo(54+W,48).lineWidth(3).stroke('#16796c');
    pdf.y=72;
    header(d.uni,14,'center');if(d.faculty)para(d.faculty,11,'center');
    pdf.y=Math.max(pdf.y,229);
    para(d.subject,13,'center');header(d.name.toUpperCase(),21,'center');header(d.title,16,'center');
    pdf.y=Math.max(510,pdf.y+16);
    para(meta(d).join('\n'),11,'right');
  }else{
    header(d.name+' · '+d.title,18);
    para([d.uni,...meta(d)].join('\n'),10);
  }
  if(d.type==='chart'){
    const max=Math.max(1,...d.parts.map(p=>Math.abs(Number(p.text))));
    if(!Number.isFinite(max))throw new Error('Invalid chart');
    for(const part of d.parts){
      if(pdf.y>700)pdf.addPage();
      para(part.title+'   '+part.text,11);
      pdf.rect(54,pdf.y,W,12).fill('#e8eff6');
      pdf.rect(54,pdf.y,W*Math.abs(Number(part.text))/max,12).fill(Number(part.text)<0?'#ab4550':'#137e75');
      pdf.y+=28;
    }
  }else for(const [i,p] of d.parts.entries()){
    if(paged.has(d.type))pdf.addPage();
    else if(pdf.y>680)pdf.addPage();
    if(paged.has(d.type)){
      pdf.font('Body').fontSize(9).fillColor('#18796c').text(d.name+'    /    '+(i+2),{align:'right'}).moveDown(1.6);
    }
    if(p.title)header(p.title,d.type==='test'?11:16);
    let size=d.type==='test'?11:12;
    if(paged.has(d.type)){
      pdf.font('Body');
      while(size>9 && pdf.fontSize(size).heightOfString(p.text,{width:W,lineGap:5})>pdf.page.height-pdf.y-56)size-=.5;
    }
    para(p.text,size);
  }
  pdf.end();
  return result;
}
async function makeWord(d){
  const {Document,Packer,Paragraph,TextRun,PageBreak,AlignmentType}=require('docx');
  const blocks=[];
  const add=(line,size=26,bold=false,center=false,space=100)=>{
    blocks.push(new Paragraph({alignment:center?AlignmentType.CENTER:AlignmentType.LEFT,
      spacing:{after:space,line:320},children:[new TextRun({text:line,bold,size,font:'Times New Roman',color:bold?'133654':'202936'})]}));
  };
  add(d.uni,28,true,true);
  if(d.faculty)add(d.faculty,25,false,true);
  if(paged.has(d.type))add(' ',20,false,true,1300);
  add(d.name.toUpperCase(),36,true,true);add(d.subject,26,false,true);
  if(d.title!==d.subject)add(d.title,30,true,true,paged.has(d.type)?1400:200);
  for(const s of meta(d))add(s,24,false,true);
  for(const part of d.parts){
    if(paged.has(d.type))blocks.push(new Paragraph({children:[new PageBreak()]}));
    if(part.title)add(part.title,28,true,false,150);
    for(const line of part.text.split('\n'))add(line,part.text.length>1550?22:26,false,false,70);
  }
  const doc=new Document({creator:'Vibe Talaba',title:d.title,sections:[{children:blocks}]});
  return Packer.toBuffer(doc);
}
async function makeDeck(d){
  const Deck=require('pptxgenjs');
  const ppt=new Deck();ppt.layout='LAYOUT_WIDE';ppt.author='Vibe Talaba';ppt.title=d.title;
  const slides=[{title:d.title,text:[d.subject,d.faculty,...meta(d)].filter(Boolean).join('\n')},...d.parts];
  slides.forEach(({title,text},i)=>{
    const slide=ppt.addSlide();
    const ink=i?'15324D':'FFFFFF';
    slide.background={color:i?'F4F8FA':'102C43'};
    slide.addShape(ppt.ShapeType.rect,{x:0,y:0,w:.19,h:7.5,line:{transparency:100},fill:{color:'28B49E'}});
    const add=(str,y,h,fontSize,extra={})=>slide.addText(str,{x:.82,y,w:11.5,h,fontSize,fontFace:'Arial',color:ink,margin:0,fit:'shrink',valign:'middle',...extra});
    add(d.uni,.35,.64,15,{bold:true,color:i?'127568':'87F0D8'});
    add(title,1.12,1.5,32,{bold:true});
    add(text,2.88,3.54,21,{paraSpaceAfter:10,valign:'top'});
    add(String(i+1)+'   /   '+slides.length,6.72,.35,13,{align:'right'});
  });
  return ppt.write({outputType:'nodebuffer',compression:true});
}
async function makeSheet(d){
  const write=require('write-excel-file/node');
  const rows=d.rows.map((r,i)=>r.map(v=>({type:typeof v==='number'?Number:String,value:v,wrap:true,
    ...(i?{backgroundColor:i%2?'#F0F6FA':'#FFFFFF'}:{fontWeight:'bold',backgroundColor:'#123650',color:'#FFFFFF'})})));
  return write(rows,{buffer:true,sheet:'Vibe Talaba',stickyRowsCount:1,
    columns:d.rows[0].map((_,i)=>({width:d.type==='test'?65:d.type==='schedule'?[16,10,35,25,55][i]:34}))});
}
export async function makeFile(format,doc){
  if(format==='pdf')return makePdf(doc);
  if(format==='docx')return makeWord(doc);
  if(format==='pptx')return makeDeck(doc);
  if(format==='xlsx')return makeSheet(doc);
  throw new Error('Unsupported file');
}
