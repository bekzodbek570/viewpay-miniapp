const $=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e};
function card(place){
 const e=$('article');e.style.cssText='padding:.8rem;margin:.5rem;border:1px solid #547395;border-radius:12px;background:#102743;overflow-wrap:anywhere';
 const name=$('h3',place.name);name.style.margin='0 0 .4rem';e.append(name);
 const coordinates=place.lat.toFixed(6)+', '+place.lon.toFixed(6);
 const address=$('p',place.address?'Manzil: '+place.address:'Manzil manbada ko‘rsatilmagan.');address.style.margin='.2rem 0';
 const coord=$('p','Koordinatalar: '+coordinates+(place.center?' (obyekt markazi)':''));coord.style.cssText='margin:.2rem 0;user-select:text';
 e.append(address,coord);
 if(place.distanceKm!=null){const p=$('p','Taxminiy masofa: '+place.distanceKm.toLocaleString('uz-UZ')+' km (to‘g‘ri chiziq)');p.style.margin='.2rem 0';e.append(p);}
 if(place.languageListed)e.append($('p','O‘zbek tili manbada belgilangan. Borishdan oldin aniqlashtiring.'));
 const actions=$('div');actions.style.cssText='display:flex;flex-wrap:wrap;gap:.45rem;align-items:center;margin-top:.4rem';
 const copy=$('button','Nusxalash');copy.type='button';
 copy.onclick=async()=>{try{await navigator.clipboard.writeText([place.name,place.address,coordinates].filter(Boolean).join('\n'));copy.textContent='Nusxalandi';}catch{copy.textContent='Matnni belgilab nusxalang';}};
 const link=$('a','Xaritani alohida ochish');link.target='_blank';link.rel='noopener noreferrer';
 link.href='https://www.openstreetmap.org/?mlat='+place.lat+'&mlon='+place.lon+'#map=17/'+place.lat+'/'+place.lon;
 const source=$('a','Manba');source.target='_blank';source.rel='noopener noreferrer';
 if(/^(node|way|relation)\/\d+$/.test(place.osm||''))source.href='https://www.openstreetmap.org/'+place.osm;
 actions.append(copy,link);if(source.href)actions.append(source);e.append(actions);
 return e;
}
export async function loadNearby({city,category,grid,frame,status,isCurrent}){
 status.textContent='Joylar qidirilmoqda…';frame.replaceChildren();
 let r,data;
 try{
   r=await fetch('/api/nearby-places',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({city,category,...(grid?{grid}:{})}),signal:AbortSignal.timeout(23000)});
   data=await r.json().catch(()=>({}));
 }catch{}
 if(!isCurrent())return;
 if(!r?.ok){status.textContent=data?.error||'Joylar yuklanmadi. Yangilashni bosing.';return;}
 const items=Array.isArray(data.items)?data.items:[];
 const intro=$('p',(data.distanceApprox?'Taxminiy joy atrofida':'Shahar markazi atrofida')+' · '+data.radiusKm+' km gacha. Topilgan joylar OpenStreetMap ma’lumotlariga asoslanadi.'+(category==='halal'?' Halollik sertifikatini joyning o‘zidan tekshiring.':''));
 intro.style.margin='.4rem .8rem';frame.append(intro);
 status.textContent=data.stale?'Oldin olingan ro‘yxat. Yangilanish kechikmoqda.':items.length?items.length+' ta joy':'Bu hududda ushbu turdagi joy manbada topilmadi.';
 if(items.length>0){
   const list=$('div');list.setAttribute('role','list');
   for(const place of items){const item=card(place);item.setAttribute('role','listitem');list.append(item);}
   frame.append(list);
 }
 const foot=$('p');foot.style.margin='.5rem .8rem';
 const osm=$('a','© OpenStreetMap contributors');osm.href='https://www.openstreetmap.org/copyright';osm.target='_blank';osm.rel='noopener noreferrer';
 const license=$('a','ODbL');license.href='https://opendatacommons.org/licenses/odbl/';license.target='_blank';license.rel='noopener noreferrer';
 if(data.source==='Geoapify'){const a=$('a','Geoapify');a.href='https://www.geoapify.com/';a.target='_blank';a.rel='noopener';foot.append(document.createTextNode('Powered by '),a,document.createTextNode(' · '));}
 foot.append(osm,document.createTextNode(' · '),license);frame.append(foot);
}
