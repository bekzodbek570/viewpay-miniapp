import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
function verify(initData, token) {
 const p=new URLSearchParams(initData||""); const hash=p.get("hash"); p.delete("hash");
 const check=[...p.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${k}=${v}`).join("\n");
 const secret=crypto.createHmac("sha256","WebAppData").update(token).digest();
 const calc=crypto.createHmac("sha256",secret).update(check).digest("hex");
 const a=Buffer.from(hash||"","hex"),b=Buffer.from(calc,"hex");
 if(!hash||a.length!==b.length||!crypto.timingSafeEqual(a,b)) return null;
 const ts=Number(p.get("auth_date")); const now=Date.now()/1000;
 if(!ts||now-ts>86400||ts>now+60)return null;
 try{return JSON.parse(p.get("user")||"{}")}catch{return null}
}
const allowed=new Set(["miniapp_open","page_view","video_search","music_search","referral_copy"]);
export default async function handler(req,res){
 if(req.method!=="POST")return res.status(405).json({error:"POST kerak"});
 const token=process.env.TELEGRAM_BOT_TOKEN;
 if(!token||!process.env.SUPABASE_URL||!process.env.SUPABASE_SECRET_KEY)return res.status(500).json({error:"Server sozlamalari yetishmaydi"});
 const user=verify(req.body?.initData,token);if(!user?.id)return res.status(403).json({error:"Telegram tekshiruvi xato"});
 const action=String(req.body?.action||"");if(!allowed.has(action))return res.status(400).json({error:"Harakat turi noto‘g‘ri"});
 const details=req.body?.details&&typeof req.body.details==="object"?req.body.details:{};
 const safeDetails={};if(details.page)safeDetails.page=String(details.page).slice(0,40);if(details.query)safeDetails.query=String(details.query).slice(0,100);
 const db=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SECRET_KEY);
 const {error}=await db.from("viewpay_activity_logs").insert({telegram_id:user.id,action,details:safeDetails});
 if(error)return res.status(500).json({error:"Harakat saqlanmadi"});
 return res.status(200).json({ok:true});
}
