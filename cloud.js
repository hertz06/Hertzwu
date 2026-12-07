const db = supabase.createClient('https://mhpyrkvsfkshskqrpsrd.supabase.co','sb_publishable_VdsjkwRNfocw81GIMiQkZg_-5LDLx4l');
let owner='', state, syncing=false;
const report = message => $('status').textContent=message;
const disk = ()=>'daily-cloud-v2:'+owner;
const persist = ()=>localStorage.setItem(disk(),JSON.stringify(state));
function display(){
  tasks=Object.values(state.rows).filter(r=>r.body).map(r=>structuredClone(r.body));
  render();
}
window.cloudSave = list=>{
  if(!owner){localStorage.setItem(key,JSON.stringify(list));return}
  const ids=new Set(list.map(t=>t.id));
  function queue(id,body){
    const old=state.rows[id];
    state.rows[id]={rev:old?.rev||0,body,op:crypto.randomUUID()};
  }
  for(const t of list) if(JSON.stringify(t)!==JSON.stringify(state.rows[t.id]?.body))queue(t.id,structuredClone(t));
  for(const [id,row] of Object.entries(state.rows))if(row.body&&!ids.has(id))queue(id,null);
  persist();setTimeout(synchronize,0);
};
async function synchronize(){
  if(!owner||syncing)return;
  const account=owner, snapshot=state;
  const active=()=>state===snapshot&&owner===account;
  syncing=true;
  try{
    for(const [id,row] of Object.entries(snapshot.rows)){
      if(!active()||!row.op)continue;
      const {data,error}=await db.rpc('planner_write',{task_id:id,expected:row.rev,payload:row.body,operation:row.op,account});
      if(error)throw error;
      if(!active())return;
      const current=state.rows[id];
      if(data.op!==row.op){
        // Keep the remote version at its original ID and preserve a competing edit locally.
        if(current.body){const copy=crypto.randomUUID();state.rows[copy]={rev:0,op:crypto.randomUUID(),body:{...current.body,id:copy,title:current.body.title+'（冲突副本）'}}}
        state.rows[id]=data;
        delete state.rows[id].op;
      }else if(current.op===row.op){state.rows[id]={rev:data.rev,body:data.body}}
      else current.rev=data.rev;
      persist();
    }
    for(let start=0;;start+=500){
      const {data,error}=await db.from('planner_records').select('id,rev,body').eq('user_id',account).order('id').range(start,start+499);
      if(error)throw error;
      if(!active())return;
      for(const r of data)if(!state.rows[r.id]?.op)state.rows[r.id]={rev:r.rev,body:r.body};
      if(data.length<500)break;
    }
    persist();display();report(ownerEmail+' · '+(Object.values(state.rows).some(r=>r.op)?'有更改待同步':'已同步'));
  }catch(e){if(active())report('同步待重试 · '+e.message)}
  finally{syncing=false}
}
let ownerEmail='';
db.auth.onAuthStateChange((event,session)=>setTimeout(()=>{
  if(event==='PASSWORD_RECOVERY'){const pw=prompt('输入新密码（至少 6 位）');if(pw)db.auth.updateUser({password:pw}).then(({error})=>alert(error?.message||'密码已更新'))}
  const next=session?.user.id||'';
  if(next===owner)return;
  $('editor').close();edit=null;owner=next;ownerEmail=session?.user.email||'';
  $('guest').hidden=!!owner;$('member').hidden=!owner;
  $('password').value='';$('morning').value='';$('evening').value='';
  if(!owner){state=null;tasks=JSON.parse(localStorage.getItem(key)||'[]');render();report('本机模式');return}
  state=JSON.parse(localStorage.getItem(disk())||'{"rows":{}}');
  const legacy=JSON.parse(localStorage.getItem(key)||'[]');
  const mark=key+':migration-owner';
  if(legacy.length&&!localStorage.getItem(mark)&&confirm('将本机 '+legacy.length+' 条待办复制到 '+ownerEmail+'？本机原始记录会保留。')){
    for(const t of legacy)if(!Object.hasOwn(state.rows,t.id))state.rows[t.id]={body:t,rev:0,op:crypto.randomUUID()};
    persist();localStorage.setItem(mark,owner);
  }
  display();report(ownerEmail+' · 等待同步');synchronize();
},0));
for(const action of ['login','signup','reset','logout'])$(action).onclick=async()=>{
  const email=$('email').value.trim(),password=$('password').value,redirectTo=location.origin+location.pathname;
  if(action==='logout'&&Object.values(state.rows).some(r=>r.op)&&!confirm('仍有本机待同步修改。下次登录同一账户将继续同步，确定退出？'))return;
  if(action==='logout' && 'serviceWorker' in navigator){
    try{
      const reg=await navigator.serviceWorker.getRegistration();
      const sub=await reg?.pushManager?.getSubscription();
      if(sub && !await sub.unsubscribe())throw Error('请联网关闭本机提醒后退出');
      localStorage.removeItem('planner-device');
    }catch(e){report(e.message);return}
  }
  const {error}=await ({login:()=>db.auth.signInWithPassword({email,password}),signup:()=>db.auth.signUp({email,password,options:{emailRedirectTo:redirectTo}}),reset:()=>db.auth.resetPasswordForEmail(email,{redirectTo}),logout:()=>db.auth.signOut({scope:'local'})})[action]();
  if(error)report(error.message);else if(action==='signup'||action==='reset')report('请检查邮箱并按邮件提示操作');
};
$('sync').onclick=synchronize;window.addEventListener('online',synchronize);setInterval(synchronize,30000);
async function configurePush(enable){
  const account=owner;
  try{
    if(!('PushManager' in window))throw Error('请从支持通知的主屏幕 Web App 打开');
    if(enable && await Notification.requestPermission()!=='granted')throw Error('需要允许通知');
    const reg=await navigator.serviceWorker.ready;
    let sub=await reg.pushManager.getSubscription();
    if(!enable){
      if(sub)await sub.unsubscribe();
      const {error}=await db.from('planner_devices').delete().eq('id',localStorage.getItem('planner-device')||crypto.randomUUID()).eq('user_id',account);
      if(error)throw error;
    }else{
      const {data,error}=await db.functions.invoke('reminders',{body:{action:'publicKey'}});
      if(error)throw error;
      sub ||= await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:data.key});
      let id=localStorage.getItem('planner-device');
      if(!id){id=crypto.randomUUID();localStorage.setItem('planner-device',id)}
      if(owner!==account)throw Error('账户已切换');
      const result=await db.from('planner_devices').upsert({id,user_id:account,subscription:sub.toJSON(),zone:Intl.DateTimeFormat().resolvedOptions().timeZone,morning:$('morning').value||null,evening:$('evening').value||null});
      if(result.error)throw result.error;
    }
    report(enable?'本机提醒已保存':'本机提醒已关闭');
  }catch(e){report(e.message)}
}
$('push').onclick=()=>configurePush(true);
$('unpush').onclick=()=>configurePush(false);
