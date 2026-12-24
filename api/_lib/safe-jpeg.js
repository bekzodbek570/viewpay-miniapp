import sharp from 'sharp';

const prefix='data:image/jpeg;base64,';
const dimensionLimit=1080;
const maxActive=4;
let active=0;
export class ImageRejected extends Error{}
export class ImageBusy extends Error{}
const invalid=()=>new ImageRejected('JPEG formatidagi, 1080px dan katta bo‘lmagan rasmni tanlang.');

/**
 * Only canonical data JPEGs; bounded bytes before decoding, strict libvips
 * metadata and full decode/re-encode with dimensions/pixels/concurrency caps.
 * Re-encoding removes EXIF and rejects malformed scans rather than trusting SOI.
 * Image validity DOES NOT prove identity, face match, or liveness.
 */
export async function safeJpegData(value, maxChars=250000,inputEdge=dimensionLimit){
  if(!Number.isInteger(inputEdge)||inputEdge<dimensionLimit||inputEdge>1600)throw invalid();
  const pixelLimit=inputEdge*inputEdge;
  if(typeof value!=='string'||value.length>maxChars||!value.startsWith(prefix))throw invalid();
  const encoded=value.slice(prefix.length);
  if(!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)||encoded.length%4)throw invalid();
  const bytes=Buffer.from(encoded,'base64');
  if(bytes.length<50||bytes.toString('base64')!==encoded||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes.at(-2)!==255||bytes.at(-1)!==217)throw invalid();
  if(active>=maxActive)throw new ImageBusy('Rasm xizmati band. Qayta urinib ko‘ring.');
  active++;
  try{
    const img=sharp(bytes,{failOn:'warning',limitInputPixels:pixelLimit,sequentialRead:true,animated:false});
    const m=await img.metadata();
    if(m.format!=='jpeg'||!Number.isInteger(m.width)||!Number.isInteger(m.height)||m.width<1||m.height<1||m.width>inputEdge||m.height>inputEdge||m.width*m.height>pixelLimit||(m.pages&&m.pages!==1))throw invalid();
    const result=await img.rotate().resize({width:dimensionLimit,height:dimensionLimit,fit:"inside",withoutEnlargement:true}).jpeg({quality:80,mozjpeg:true}).toBuffer();
    const canonical=prefix+result.toString('base64');
    if(canonical.length>maxChars)throw invalid();
    return canonical;
  }catch(e){if(e instanceof ImageRejected)throw e;throw invalid();}
  finally{active--;}
}
