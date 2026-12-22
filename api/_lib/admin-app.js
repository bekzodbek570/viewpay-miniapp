import {readFileSync} from 'node:fs';
import stories from '../stories.js';
import dating from '../dating.js';
import {moderationAdmin as owner} from './site-moderation.js';

const root=new URL('../../web/admin-app/',import.meta.url);
const assets=new Map([['index.html','html'],['app.js','application/javascript'],['app.css','css'],['icon.svg','image/svg+xml'],['manifest.webmanifest','application/manifest+json'],['sw.js','application/javascript']]);
const storyActions=new Set(['list','create','upload','delete','admin_details']);
const datingActions=new Set(['admin_list','admin_hide','admin_spam','admin_delete','admin_premium_request','admin_premium_grant','admin_premium_revoke']);
const allowedOrigin=new Set(['https://vibego.uz','https://www.vibego.uz']);
export function installAdminApp(app,{login,storyHandler=stories,datingHandler=dating}){
  const files=new Map(Array.from(assets,([file,type])=>[file,{type,body:readFileSync(new URL(file,root),'utf8')}]));
  const png=JSON.parse(readFileSync(new URL('icons.json',root),'utf8'));
  for(const size of [192,512])files.set('icon-'+size+'.png',{type:'png',body:Buffer.from(png[size],'base64')});
  const privateHeaders=res=>res.set({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'});
  app.get('/admin-app',(req,res,next)=>req.path==='/admin-app'?privateHeaders(res).redirect(308,'/admin-app/'):next());
  app.get(['/admin-app/','/admin-app/:asset'],(req,res,next)=>{
    const {asset='index.html'}=req.params,file=files.get(asset);if(!file)return next();
    privateHeaders(res);
    if(asset==='index.html')res.set('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    if(asset==='sw.js')res.set('Service-Worker-Allowed','/admin-app/');
    res.type(file.type).send(file.body);
  });
  const denied=(res,status=403,text='Faqat administrator uchun.')=>res.status(status).json({error:text});
  async function account(req,res){
    privateHeaders(res);
    try{
      const current=await login.account(req);
      if(!current){denied(res,401,'VibeGo hisobiga kiring.');return null;}
      if(String(current.initDataUnsafe?.user?.id)!==owner){denied(res);return null;}
      return current;
    }catch{denied(res,503,'Kirish xizmati vaqtincha ishlamayapti.');return null;}
  }
  app.get('/admin-app/api/session',async(req,res)=>{
    if(req.get('sec-fetch-site')==='cross-site')return denied(privateHeaders(res));
    const a=await account(req,res);
    if(a)res.json({ok:true,account:{initData:a.initData,initDataUnsafe:{user:{id:owner}}}});
  });
  for(const [name,actions,handler] of [['stories',storyActions,storyHandler],['dating',datingActions,datingHandler]]){
    app.post('/admin-app/api/'+name,async(req,res,next)=>{
      privateHeaders(res);
      if(!allowedOrigin.has(req.get('origin'))||req.get('sec-fetch-site')==='cross-site')return denied(res);
      const a=await account(req,res);if(!a)return;
      const body=req.body;
      if(!body||!actions.has(body.action)||body.admin_action!==undefined||body.initData!==a.initData)return denied(res);
      if(name==='stories'&&body.action==='upload'&&!/^image\/(?:jpeg|png|webp)$|^video\/(?:mp4|webm)$/.test(body.mime_type||''))return denied(res,400,'Rasm yoki video turini tekshiring.');
      // This value comes exclusively from a server-verified owner session.
      req.vibeAdminAppUser=a.initDataUnsafe.user;
      return Promise.resolve(handler(req,res)).catch(next);
    });
  }
}
