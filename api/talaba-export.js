import { verifyTelegramInitData } from './telegram-auth.js';
import { normalizeDoc, makeFile, mime } from './_lib/talaba-files.js';

// No public uploads. Only a separate, explicit "send to me" action can
// address Telegram, and the recipient always comes from verified launch data.
const busy=new Set();
export default async function handle(req,res){
  res.setHeader('Cache-Control','private, no-store');
  const fail=(status,error)=>res.status(status).json({error});
  if(req.method!=='POST')return fail(405,'POST kerak.');
  const {format,document,initData,toSelf}=req.body||{};
  const user=verifyTelegramInitData(initData);
  if(!user)return fail(401,'Telegram orqali botni qayta oching.');
  if(busy.size>=4||busy.has(user.id))return fail(429,'Fayl tayyorlanmoqda. Biroz kuting.');
  let doc;
  try{doc=normalizeDoc(document,format)}
  catch{return fail(400,'Hujjat ma’lumotlari noto‘g‘ri yoki matn juda uzun.')}
  busy.add(user.id);
  try{
    const buffer=await makeFile(format,doc);
    const filename='Vibe-Talaba.'+format;
    if(toSelf===true){
      const token=process.env.TELEGRAM_BOT_TOKEN||process.env.BOT_TOKEN;
      const body=new FormData();
      body.append('chat_id',String(user.id));
      body.append('document',new Blob([buffer],{type:mime[format]}),filename);
      const response=await fetch('https://api.telegram.org/bot'+token+'/sendDocument',{
        method:'POST',body,signal:AbortSignal.timeout(25000),redirect:'error',
      });
      if(!response.ok||!(await response.json()).ok)return fail(502,'Botni /start bilan oching yoki faylni telefonga yuklang.');
      return res.status(200).json({ok:true});
    }
    res.setHeader('Content-Type',mime[format]);
    res.setHeader('Content-Disposition','attachment; filename="'+filename+'"');
    res.setHeader('X-Content-Type-Options','nosniff');
    return res.status(200).send(buffer);
  }catch{
    return fail(502,toSelf?'Telegramdan javob kelmadi. Shaxsiy chatni tekshiring.':'Faylni yaratib bo‘lmadi.');
  }finally{busy.delete(user.id)}
}
