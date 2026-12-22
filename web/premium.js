const $=id=>document.getElementById(id);
const amount=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,' ')+' V Coin';
export const walletBalanceLabel=(wallet,signed)=>signed?(wallet.ownerPremium===true?'∞ V Coin':amount(wallet.balance)):'VibeGo Premium';
const duration=n=>n>=12?n/12+' yil':n+' oy';
function date(value){
  const d=new Date(value);
  const months='yanvar fevral mart aprel may iyun iyul avgust sentabr oktabr noyabr dekabr'.split(' ');
  return d.getDate()+' '+months[d.getMonth()]+' '+d.getFullYear()+', '+[d.getHours(),d.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':');
}
function el(tag,text){
  const item=document.createElement(tag);item.textContent=text;return item;
}
function line(name,value){
  const row=el('div','');row.className='wp-row';row.append(el('span',name),el('strong',value));return row;
}

export function mountPremium({account,signIn,post,personal}){
  let wallet,chosen=1,pending=false,messageTimer;
  const dialog=$('wpConfirm'),accept=$('wpAccept');
  const api=(action,fields={})=>post('/api/site-premium',{initData:account?.initData,action,...fields});
  function message(text){
    clearTimeout(messageTimer);
    $('wpMessage').textContent=text;$('wpMessage').hidden=false;
    messageTimer=setTimeout(()=>$('wpMessage').hidden=true,5000);
  }
  function displayPrices(){
    const list=$('wpPlans');list.replaceChildren();
    for(const entry of wallet.plans){
      const option=el('button','');option.type='button';option.dataset.months=String(entry.months);
      option.append(el('i',''),el('strong',duration(entry.months)));
      const base=wallet.plans[0].price*entry.months;
      if(entry.price&&base>entry.price){
        option.append(el('small','−'+(Math.round(1000*(base-entry.price)/base)/10).toString().replace('.',',')+'%'));
      }
      option.append(el('b',entry.price?amount(entry.price):'Tez kunda'));
      option.disabled=!entry.price;
      option.onclick=()=>{chosen=entry.months;select()};
      list.append(option);
    }
    if(!wallet.plans.some(p=>p.months===chosen&&p.price))chosen=wallet.plans.find(p=>p.price)?.months||1;
    select();
  }
  function select(){
    const plan=wallet.plans.find(p=>p.months===chosen);
    for(const option of $('wpPlans').children)option.setAttribute('aria-pressed',String(Number(option.dataset.months)===chosen));
    const action=$('wpBuy'),detail=$('wpDetail');
    const enough=plan.price&&wallet.balance>=plan.price;
    action.disabled=!!account&&!enough;
    if(wallet.ownerPremium){
      action.disabled=true;
      detail.textContent='VibeGo egasi uchun muddat cheklovisiz, bepul Premium faol.';
      action.textContent='Premium faol ✓';
    }else if(!account){
      detail.textContent='Balans va obuna muddatini ko‘rish uchun saytga kiring.';
      action.textContent='Saytga kirish';
    }else if(!plan.price){
      detail.textContent='Tariflar hali sotuvga chiqmagan.';
      action.textContent='Xarid hozircha yopiq';
    }else{
      detail.textContent=enough?'Xariddan keyin '+amount(wallet.balance-plan.price)+' qoladi.':
        'Yana '+amount(plan.price-wallet.balance)+' kerak. V Coinni kunlik topshiriqlardan oling.';
      action.textContent=(wallet.active?'Uzaytirish':'Premium olish')+' · '+amount(plan.price);
    }
  }
  function render(next){
    wallet=next;
    $('wpLoad').hidden=true;$('wpContent').hidden=false;
    $('wpBadge').textContent=wallet.active?'✦ Premium faol':'V Coin hamyoni';
    $('wpBalance').textContent=walletBalanceLabel(wallet,!!account);
    $('wpUntil').textContent=!account?'Obuna uchun V Coin ishlating.':wallet.ownerPremium?'Egasi uchun cheksiz · Premium muddatsiz':wallet.active?'Amal qiladi · '+date(wallet.until):
      wallet.until?'Obuna tugagan · '+date(wallet.until):'Bepul hisob';
    $('wpDaily').hidden=$('wpTray').hidden=$('wpLog').hidden=!account;
    $('wpAdmin').hidden=$('wpManage').hidden=true;
    $('wpShortcuts').hidden=!wallet.active;
    if(account){
      personal.entitlement({premium:{active:wallet.active,until:wallet.until}});
      renderTasks();
      const history=$('wpEvents');history.replaceChildren();
      for(const row of wallet.history){
        const label=row.type==='live_gift'?'LIVE sovg‘asi · '+({rose:'🌹 Atirgul',heart:'💖 Yurak',star:'⭐ Yulduz',crown:'👑 Toj'}[row.kind]||'Sovg‘a'):row.type==='gift'?'V Coin sovg‘asi · VibeGo':row.type==='premium'?'Premium · '+duration(row.months):wallet.tasks.find(t=>t.id===row.task)?.title||'Kunlik topshiriq';
        const item=line(label,(row.delta>0?'+':'−')+amount(Math.abs(row.delta)));
        item.firstChild.append(el('small',date(row.at)));
        history.append(item);
      }
      if(!wallet.history.length)history.append(el('p','Hamyonda hali amallar yo‘q.'));
    }
    displayPrices();
  }
  function expand(id){
    if($(id).hidden)return;
    $(id).open=true;$(id).scrollIntoView({block:'center'});
  }
  async function load(){
    if(pending)return;
    pending=$('wpRefresh').disabled=true;
    try{render(await api(account?'account':'plans'))}
    catch(e){
      $('wpLoad').hidden=false;$('wpLoad').textContent=e.message+' ';
      const retry=el('button','Qayta urinish');retry.onclick=load;$('wpLoad').append(retry);
      $('wpContent').hidden=true;
    }finally{pending=$('wpRefresh').disabled=false}
  }
  function confirmAction(title,lines,submit,success){
    $('wpConfirmTitle').textContent=title;
    $('wpSummary').replaceChildren(...lines);
    $('wpError').textContent='';accept.disabled=false;accept.textContent='Tasdiqlash';
    dialog.showModal();
    accept.onclick=async()=>{
      if(pending)return;
      pending=accept.disabled=true;accept.textContent='Bajarilmoqda…';
      try{
        const data=await submit();
        dialog.close();pending=false;await success(data);
      }catch(e){
        // No blind resubmission after a dropped response. Fetch the server's
        // new balance before presenting another confirmation.
        $('wpError').textContent=e.message;
        accept.textContent='Hamyonni yangilash';accept.disabled=false;
        accept.onclick=()=>{dialog.close();load()};
      }finally{pending=false}
    };
  }
  $('wpBuy').onclick=()=>{
    if(!account)return signIn('premium');
    const entry=wallet.plans.find(p=>p.months===chosen);
    if(pending||wallet.ownerPremium||!entry.price||entry.price>wallet.balance)return;
    const args={months:chosen,price:entry.price,version:wallet.version,revision:wallet.revision};
    const lines=[line('Muddat',duration(chosen)),line('Sarflanadi',amount(entry.price)),line('Qoladi',amount(wallet.balance-entry.price))];
    if(wallet.active)lines.push(el('p','Muddat faol obunangiz tugaydigan kundan uzayadi.'));
    confirmAction('Premium xaridi',lines,()=>api('buy',args),next=>{
      render(next);window.scrollTo(0,0);message('Premium faollashdi. Amal qiladi · '+date(next.until));
    });
  };
  $('wpRefresh').onclick=load;
  $('wpEarn').onclick=()=>{
    if(!account)return signIn('premium#tasks');
    $('wpDaily').scrollIntoView({block:'center'});
    $('wpTasks').querySelector('button:enabled')?.focus({preventScroll:true});
  };
  $('wpHistory').onclick=()=>expand('wpLog');
  $('wpAdmin').onclick=()=>expand('wpManage');
  const quiz=$('wpQuiz'),area=$('wpQuestions');
  quiz.querySelector('.w-close').onclick=()=>{if(!pending)quiz.close()};
  quiz.oncancel=e=>{if(pending)e.preventDefault()};
  function renderTasks(){
    const earned=wallet.tasks.reduce((n,t)=>n+(t.done?t.reward:0),0);
    const total=wallet.tasks.reduce((n,t)=>n+t.reward,0);
    $('wpEarned').textContent=earned+' / '+total+' VC';
    $('wpEarn').textContent=earned===total?'Bugungi topshiriqlar bajarildi ✓':'Kunlik topshiriqlar →';
    $('wpTasks').replaceChildren(...wallet.tasks.map((t,i)=>{
      const b=el('button','');b.type='button';b.dataset.task=t.id;
      b.append(el('i',t.done?'✓':String(i+1)),el('strong',t.title),el('span','+'+amount(t.reward)));
      b.disabled=t.done;
      b.onclick=()=>begin(t);
      return b;
    }));
  }
  async function begin(task){
    if(pending)return;
    $('wpTaskName').textContent=task.title;
    area.textContent='Savollar yuklanmoqda…';
    if(!quiz.open)quiz.showModal();
    const answers=[];
    pending=true;
    try{
      const data=await api('quiz',{task:task.id});
      function show(){
        const entry=data.questions[answers.length];
        const meter=el('p',(answers.length+1)+' / '+data.questions.length+'  ·  +'+amount(task.reward));
        const title=el('h3',entry.prompt);
        area.replaceChildren(meter,title);
        for(const [i,choice] of entry.choices.entries()){
          const b=el('button',choice);b.type='button';b.className='wp-alt';
          b.onclick=async()=>{
            if(pending)return;
            answers.push(i);
            if(answers.length<data.questions.length){show();return}
            pending=true;area.textContent='Tekshirilmoqda…';
            try{
              const response=await api('submit',{task:task.id,ticket:data.ticket,answers});
              if(response.passed){
                render({...wallet,...response});quiz.close();
                message('To‘g‘ri! +'+amount(response.reward)+' hamyonga tushdi.');
              }else{
                area.replaceChildren(el('h3',response.results.filter(r=>r.right).length+' / '+data.questions.length+' ta to‘g‘ri javob'));
                response.results.forEach((v,n)=>{
                  if(!v.right)area.append(el('p',(n+1)+'-savol. '+v.explanation));
                });
                const again=el('button','Qayta urinish');again.className='wp-primary';
                again.onclick=()=>begin(task);area.append(again);
              }
            }catch(e){failTask(e)}
            finally{pending=false}
          };
          area.append(b);
        }
      }
      show();
    }catch(e){failTask(e)}
    finally{pending=false}
  }
  function failTask(e){
    area.replaceChildren(el('p',e.message));
    const retry=el('button','Yangilash');retry.className='wp-alt';
    retry.onclick=()=>{quiz.close();load()};area.append(retry);
  }
  $('wpTariff').onsubmit=e=>{
    e.preventDefault();if(pending)return;
    const prices=Array.from($('wpRates').querySelectorAll('input'),input=>Number(input.value));
    const revision=wallet.revision;
    confirmAction('Yangi narxlar',wallet.plans.map((p,i)=>line(duration(p.months),amount(prices[i]))),
      ()=>api('prices',{revision,prices}),next=>{render({...wallet,...next});message('Narxlar saqlandi.')});
  };
  $('wpCancel').onclick=dialog.querySelector('.w-close').onclick=()=>{if(!pending)dialog.close()};
  dialog.oncancel=e=>{if(pending)e.preventDefault()};
  load().then(()=>{if(account&&location.hash==='#tasks')$('wpDaily').scrollIntoView({block:'center'})});
}
