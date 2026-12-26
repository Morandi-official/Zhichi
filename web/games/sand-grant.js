// An offline campaign, evaluated against the *previous* activity snapshot
// before the rolling history can change. Never send profile data or a list
// of recipients to a room. Unity owns the durable count of passes consumed.
const campaign='sand-pass-dec26';
export function reservePasses(read,store,match){
 const account=read('self');
 if(!account||!/^[0-9a-f]{32}$/.test(account.key))return false;
 const mark=read(campaign);
 if(mark?.owner===account.key)return mark.granted===true;
 if(mark)return false;
 const history=read('life')?.bond?.recent;
 const granted=match(account.name)&&Array.isArray(history)&&history.some(r=>
   r?.id==='watch'&&['2026-12-25','2026-12-26'].includes(r.day)&&r.seconds>=60);
 store(campaign,{owner:account.key,granted});
 return granted
}
