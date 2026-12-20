// Treat birthdays as calendar dates. Do not shift a birthday through UTC.
export function calendarDay(now=Date.now(),east=-new Date(now).getTimezoneOffset()){
  const minutes=Number.isInteger(east)&&east>=-720&&east<=840?east:0;
  return new Date(now+minutes*60000).toISOString().slice(0,10);
}

export function dateError(value,today=calendarDay()){
  if(!value)return 'Tug‘ilgan kun, oy va yilni kiriting.';
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return 'Tug‘ilgan sanani to‘liq kiriting.';
  const date=new Date(value+'T00:00:00Z');
  if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==value||value.slice(0,4)==='0000')
    return 'Bunday sana yo‘q. Kun, oy va yilni tekshiring.';
  if(value>today)return 'Tug‘ilgan sana kelajakda bo‘lishi mumkin emas.';
  const age=Number(today.slice(0,4))-Number(value.slice(0,4))-(today.slice(5)<value.slice(5)?1:0);
  if(age<18)return 'Ro‘yxatdan o‘tish uchun 18 yoshga to‘lgan bo‘lishingiz kerak.';
  return '';
}

export function validName(name){
  return typeof name==='string'&&/^[\p{L}][\p{L}\p{M}'‘’ʻʼ\- ]{1,39}$/u.test(name.trim());
}
