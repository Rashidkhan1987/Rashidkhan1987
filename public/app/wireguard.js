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
  const config=lines.join('\n');
  const link=el('save');
  // Android WireGuard accepts only 1–15 ASCII name characters; browsers add
  // invalid parentheses to duplicate download names. Pick a fresh valid name
  // on every download, without replacing the key registered on the server.
  const slot=[0,1,2].includes(data.slot)?data.slot+1:1;
  function downloadName(){
   const suffix=Array.from(crypto.getRandomValues(new Uint8Array(5)),x=>x.toString(16).padStart(2,'0')).join('');
   const countryLetter=({jp:'J',nl:'N',sg:'S',de:'D'})[data.region]||'N';
   link.download='GF'+countryLetter+slot+'-'+suffix+'.conf';
   const filename=el('filename'),example=el('filename-example');
   if(filename)filename.textContent=link.download;
   if(example)example.textContent=link.download;
  }
  downloadName();
  link.onclick=()=>{downloadName();el('status').textContent='Проверь папку «Загрузки». Если файла нет, используй меню телефона или QR из изображения.'};
  link.href=URL.createObjectURL(new Blob([config],{type:'application/octet-stream'}));
  link.hidden=false;
  el('steps').hidden=false;
  el('title').textContent='Открой профиль в '+clientName;
  el('status').textContent='Профиль готов. Нажми жёлтую кнопку, чтобы сохранить файл. Если загрузка не работает, используй QR из изображения.';
  if(qrMode)el('status').textContent='Сохрани QR или сделай скриншот для импорта из изображения. Можно также скачать файл.';
  // Mobile in-app browsers may block asynchronous automatic downloads. A real
  // tap on the link is required. Web Share is an additional local-file option.
  const share=el('share-file'),nav=globalThis.navigator;
  if(share&&typeof File==='function'&&typeof nav?.share==='function'&&typeof nav.canShare==='function'){
   try{
    const makeFile=()=>new File([config],link.download,{type:'application/octet-stream'});
    if(nav.canShare({files:[makeFile()]})){
     share.hidden=false;
     share.onclick=async()=>{
      downloadName();
      try{await nav.share({files:[makeFile()]});}
      catch(e){if(e?.name!=='AbortError')el('status').textContent='Меню сохранения недоступно. Нажми «Скачать профиль» или используй QR.';}
     };
    }
   }catch{}
  }
  const toggle=el('qr-toggle');
  if(!toggle)return;
  const hint=el('platform-step');
  if(/iPhone|iPad|iPod/i.test(navigator.userAgent))hint.textContent='В окне файла нажми «Поделиться» → «Сохранить в Файлы».';
  else if(/Android/i.test(navigator.userAgent))hint.textContent='Открой папку «Загрузки» и выбери последний файл GF с расширением .conf.';
  if(!qrMode&&/iPhone|iPad|iPod/i.test(navigator.userAgent)){
   el('status').textContent='Нажми «Скачать профиль», затем «Поделиться» → «Сохранить в Файлы». Или используй QR.';
  }
  if(!window.GForceQR)return;
  const area=el('qr-area'),canvas=el('qr'),qrSave=el('qr-save');
  function hide(){
   area.hidden=true;canvas.width=0;toggle.textContent='Показать QR для импорта';
   if(qrSave){qrSave.hidden=true;qrSave.removeAttribute('href')}
  }
  toggle.hidden=false;
  toggle.onclick=()=>{
   if(!area.hidden)return hide();
   const qr=new window.GForceQR(0,0);
   qr.addData(config);qr.make();
   const n=qr.getModuleCount(),size=(n+8)*6;
   canvas.width=canvas.height=size;
   const ctx=canvas.getContext('2d');
   ctx.fillStyle='white';ctx.fillRect(0,0,size,size);ctx.fillStyle='black';
   for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))ctx.fillRect((x+4)*6,(y+4)*6,6,6);
   area.hidden=false;toggle.textContent='Скрыть QR-код';
   if(qrSave){
    try{qrSave.href=canvas.toDataURL('image/png');qrSave.download=link.download.replace(/\.conf$/,'-QR.png');qrSave.hidden=false}catch{}
   }
  };
  if(qrMode)toggle.onclick();
  document.addEventListener('visibilitychange',()=>{if(document.hidden)hide()});
 }catch{fail('Не удалось получить настройки. Вернись в Gsport и обнови раздел GForce VPN.')}
})();


