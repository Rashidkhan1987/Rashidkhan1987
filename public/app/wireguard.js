'use strict';
(async()=>{
 const el=id=>document.getElementById(id);
 const ticket=location.hash.slice(1);
 history.replaceState(null,'',location.pathname);
 const fail=msg=>{el('title').textContent='Профиль не создан';el('status').textContent=msg};
 if(!ticket||window.top!==window.self)return fail('Открой раздел GForce VPN в приложении Gsport и нажми «Обновить».');
 let pair,priv,key;
 try{
  pair=await crypto.subtle.generateKey({name:'X25519'},true,['deriveBits']);
  const jwk=await crypto.subtle.exportKey('jwk',pair.privateKey);
  priv=jwk.d.replaceAll('-','+').replaceAll('_','/')+'=';
  key=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey))));
  if(atob(priv).length!==32||atob(key).length!==32)throw Error();
 }catch{return fail('Для создания профиля нужен современный браузер. Обнови браузер и заново открой профиль из Gsport.')}
 try{
  const response=await fetch('/api/miniapp',{method:'POST',redirect:'error',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'vpn_claim',ticket,key})});
  const data=await response.json();
  if(!response.ok)return fail(data.error||'Обнови GForce VPN в Gsport и попробуй снова.');
  if(!/^10\.78\.0\.\d{1,3}\/32$/.test(data.ip)||!/^([0-9]{1,3}\.){3}[0-9]{1,3}:51821$/.test(data.endpoint)||!/^[a-zA-Z0-9+/]{43}=$/.test(data.pub))throw Error();
  const lines=['[Interface]','PrivateKey = '+priv,'Address = '+data.ip,'DNS = 1.1.1.1, 8.8.8.8','MTU = 1280','','[Peer]','PublicKey = '+data.pub,'Endpoint = '+data.endpoint,'AllowedIPs = 0.0.0.0/0, ::/0','PersistentKeepalive = 25',''];
  const link=el('save');
  link.href=URL.createObjectURL(new Blob([lines.join('\n')],{type:'application/octet-stream'}));
  link.hidden=false;
  el('steps').hidden=false;
  el('title').textContent='Профиль готов';
  el('status').textContent='Если загрузка не началась, нажми кнопку ниже. Она сохранит тот же файл.';
  link.click();
 }catch{fail('Не удалось получить настройки. Вернись в Gsport и обнови раздел GForce VPN.')}
})();
