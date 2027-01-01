'use strict';
(()=>{
 const ticket=location.hash.slice(1);
 // The grant is never in the server request, referrer or browser history.
 history.replaceState(null,'',location.pathname);
 const link=document.getElementById('open-sakhvpn'),note=document.getElementById('connect-note');
 if(ticket.length<=1024&&/^(?:first\.[A-Za-z0-9_-]+|[a-f0-9]{16}\.[a-f0-9-]{36}\.[a-f0-9-]{36}\.[0-9]{13}\.[a-f0-9]{64})$/.test(ticket)){
  link.href='intent://connect#Intent;scheme=sakhvpn;package=com.gsport.sakhvpn;S.enrollment='+encodeURIComponent(ticket)+';end';
  link.hidden=false;link.removeAttribute?.('aria-disabled');
  note.textContent='Нажми «Открыть SakhVPN» и подтверди подключение. Если приложение не открывается, установи обновление, затем снова открой Gsport VPN.';
 }else note.textContent='Ссылка устарела. Открой Gsport VPN и снова нажми «Подключить SakhVPN · все страны».';
})();
