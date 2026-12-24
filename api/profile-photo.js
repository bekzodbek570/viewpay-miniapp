// Legacy Telegram image proxy. Never permit arbitrary numeric ID/anonymous
// requests. The current Railway server does not mount this route.
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(req.method!=='GET')return res.status(405).end();
  const userId=String(req.query?.user_id||'');
  if(!req.siteViewer?.id||!req.siteActive?.()||String(req.siteViewer.id)!==userId)return res.status(403).end();
  if(!/^\d{5,20}$/.test(userId))return res.status(400).end();
  const botToken=process.env.TELEGRAM_BOT_TOKEN||process.env.BOT_TOKEN;
  if(!botToken)return res.status(503).end();
  // Use an authenticated owner-scoped private uploaded avatar instead of
  // relaying arbitrary Telegram profile data via a legacy, unused endpoint.
  return res.status(410).end();
}
