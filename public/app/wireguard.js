'use strict';
(async()=>{
 const el=id=>document.getElementById(id);
 const ios=/iPhone|iPad|iPod/i.test(globalThis.navigator?.userAgent||'');
 const clientName=ios?'WireGuard':'SakhVPN или WireGuard';
 if(el('client-name'))el('client-name').textContent=ios?'WireGuard':'SakhVPN';
 const ticket=location.hash.slice(1);
 const opts=location.search?new URLSearchParams(location.search):null;
 const region=opts?.get('region'),qrMode=opts?.get('method')==='qr';
 const cities={nl:'НИДЕРЛАНДЫ · АМСТЕРДАМ',jp:'ЯПОНИЯ · ТОКИО',sg:'СИНГАПУР',de:'ГЕРМАНИЯ · ФРАНКФУРТ'};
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
  const response=await fetch('/api/miniapp',{method:'POST',redirect:'error',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'vpn_claim',ticket,key,...(region?{region}:{}),...(ticket.startsWith('first.')?{consent:true}:{})})});
  const data=await response.json();
  if(!response.ok)return fail(data.error||'Обнови GForce VPN в Gsport и попробуй снова.');
  if(!/^10\.78\.0\.\d{1,3}\/32$/.test(data.ip)||!/^([0-9]{1,3}\.){3}[0-9]{1,3}:51821$/.test(data.endpoint)||!/^[a-zA-Z0-9+/]{43}=$/.test(data.pub))throw Error();
  if(el('region'))el('region').textContent=(cities[data.region]||cities.nl)+' · WIREGUARD';
  const lines=['[Interface]','PrivateKey = '+priv,'Address = '+data.ip,'DNS = 1.1.1.1, 8.8.8.8','MTU = 1280','','[Peer]','PublicKey = '+data.pub,'Endpoint = '+data.endpoint,'AllowedIPs = 0.0.0.0/0, ::/0','PersistentKeepalive = 25',''];
  const link=el('save');
  // Android WireGuard accepts only 1–15 ASCII name characters; browsers add
  // invalid parentheses to duplicate download names. Pick a fresh valid name
  // on every download, without replacing the key registered on the server.
  const slot=[0,1,2].includes(data.slot)?data.slot+1:1;
  function downloadName(){
   const suffix=Array.from(crypto.getRandomValues(new Uint8Array(5)),x=>x.toString(16).padStart(2,'0')).join('');
   link.download='GF'+slot+'-'+suffix+'.conf';
   const filename=el('filename'),example=el('filename-example');
   if(filename)filename.textContent=link.download;
   if(example)example.textContent=link.download;
  }
  downloadName();
  link.onclick=downloadName;
  link.href=URL.createObjectURL(new Blob([lines.join('\n')],{type:'application/octet-stream'}));
  link.hidden=false;
  el('steps').hidden=false;
  el('title').textContent='Открой профиль в '+clientName;
  el('status').textContent='Файл скачивается. В '+clientName+' нажми «+», выбери импорт из файла и подключи профиль.';
  if(!qrMode)link.click();
  else el('status').textContent='Отсканируй личный QR в '+clientName+' с другого устройства или скачай файл на этом.';
  const toggle=el('qr-toggle');
  if(!toggle)return;
  const hint=el('platform-step');
  if(/iPhone|iPad|iPod/i.test(navigator.userAgent))hint.textContent='В окне файла нажми «Поделиться» → «Сохранить в Файлы».';
  else if(/Android/i.test(navigator.userAgent))hint.textContent='Открой папку «Загрузки» и выбери последний файл GF с расширением .conf.';
  if(!qrMode&&/iPhone|iPad|iPod/i.test(navigator.userAgent)){
   el('status').textContent='Нажми «Поделиться» → «Сохранить в Файлы». В WireGuard нажми «+» → импорт из файла и включи профиль.';
  }
  if(!window.GForceQR)return;
  const area=el('qr-area'),canvas=el('qr');
  function hide(){
   area.hidden=true;canvas.width=0;toggle.textContent='Показать QR-код';
  }
  toggle.hidden=false;
  toggle.onclick=()=>{
   if(!area.hidden)return hide();
   const qr=new window.GForceQR(0,0);
   qr.addData(lines.join('\n'));qr.make();
   const n=qr.getModuleCount(),size=(n+8)*6;
   canvas.width=canvas.height=size;
   const ctx=canvas.getContext('2d');
   ctx.fillStyle='white';ctx.fillRect(0,0,size,size);ctx.fillStyle='black';
   for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))ctx.fillRect((x+4)*6,(y+4)*6,6,6);
   area.hidden=false;toggle.textContent='Скрыть QR-код';
  };
  if(qrMode)toggle.onclick();
  document.addEventListener('visibilitychange',()=>{if(document.hidden)hide()});
 }catch{fail('Не удалось получить настройки. Вернись в Gsport и обнови раздел GForce VPN.')}
})();


