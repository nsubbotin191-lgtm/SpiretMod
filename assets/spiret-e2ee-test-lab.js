(function(root){
'use strict';
function esc(v){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
let alice=null,bob=null,last=null;
function panel(body){
 root.showModal('<h3>🧪 E2EE — тестовая лаборатория</h3><p class="chat-preview">Два виртуальных участника на одном телефоне. Ключи существуют только в памяти этой вкладки и удаляются при закрытии.</p>'+body+'<div class="modal-actions"><button class="secondary-btn" onclick="closeModal()">Закрыть</button></div>');
}
async function keyPair(){
 return crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveKey']);
}
async function derive(privateKey,publicKey){
 return crypto.subtle.deriveKey({name:'ECDH',public:publicKey},privateKey,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function generate(){
 if(!crypto||!crypto.subtle)throw new Error('Web Crypto недоступен. Открой SpiretMod через HTTPS.');
 alice=await keyPair();bob=await keyPair();last=null;
 panel('<div class="chat-preview" style="padding:12px">✓ Alice: ключевая пара создана<br>✓ Bob: отдельная ключевая пара создана<br>✓ Закрытые ключи не экспортируются и не отправляются на сервер.</div><div class="modal-actions"><button class="primary-btn" onclick="spiretE2EELabSend()">Отправить тестовое сообщение</button></div>');
}
async function send(){
 if(!alice||!bob)return toast('Сначала создай виртуальные устройства.');
 try{
  const a=await derive(alice.privateKey,(await crypto.subtle.exportKey('jwk',bob.publicKey)).kty?bob.publicKey:bob.publicKey);
  const b=await derive(bob.privateKey,alice.publicKey);
  const text='Привет, Bob! Это тест E2EE от Alice.';
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},a,new TextEncoder().encode(text));
  const plain=new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},b,cipher));
  last={iv,cipher};
  panel('<div class="chat-preview" style="padding:12px"><b>Результат обмена</b><br>✓ Alice зашифровала сообщение AES-GCM<br>✓ Bob расшифровал сообщение своим ключом ECDH<br><br><b>Bob получил:</b><br>'+esc(plain)+'</div><div class="modal-actions"><button class="secondary-btn" onclick="spiretE2EELabWrongKey()">Проверить чужой ключ</button><button class="primary-btn" onclick="spiretE2EELabTamper()">Проверить изменение сообщения</button></div>');
 }catch(e){toast('Тест не пройден: '+(e.message||e));}
}
async function negative(mode){
 if(!last||!alice||!bob)return toast('Сначала отправь тестовое сообщение.');
 try{
  let key;
  if(mode==='wrong'){
   const stranger=await keyPair();key=await derive(stranger.privateKey,alice.publicKey);
  }else{
   key=await derive(bob.privateKey,alice.publicKey);
  }
  const bytes=last.cipher.slice(0);if(mode==='tamper')new Uint8Array(bytes)[0]^=1;
  await crypto.subtle.decrypt({name:'AES-GCM',iv:last.iv},key,bytes);
  panel('<div class="chat-preview" style="padding:12px">⚠️ Неожиданно: проверка не обнаружила ошибку. Нужно изучить реализацию.</div>');
 }catch(e){
  panel('<div class="chat-preview" style="padding:12px">✓ Ожидаемый отказ: '+(mode==='wrong'?'чужой ключ не расшифровал сообщение.':'изменённый шифротекст не прошёл проверку целостности.')+'<br><br>Это демонстрационный тест Web Crypto, не сертификация E2EE-протокола.</div><div class="modal-actions"><button class="primary-btn" onclick="spiretE2EELabReset()">Начать заново</button></div>');
 }
}
function reset(){alice=null;bob=null;last=null;open();}
function open(){
 panel('<p class="chat-preview">Тест использует Web Crypto (ECDH P-256 + AES-256-GCM) только для демонстрации обмена между двумя независимыми виртуальными участниками. Он не подключается к реальным чатам, Supabase или резервным копиям.</p><div class="chat-preview" style="padding:12px">Статус: '+(alice&&bob?'Устройства созданы':'Устройства ещё не созданы')+'</div><div class="modal-actions"><button class="primary-btn" onclick="spiretE2EELabGenerate()">Создать Alice и Bob</button></div>');
}
root.showE2EETestLab=open;
root.spiretE2EELabGenerate=()=>generate().catch(e=>toast(e.message||String(e)));
root.spiretE2EELabSend=send;
root.spiretE2EELabWrongKey=()=>negative('wrong');
root.spiretE2EELabTamper=()=>negative('tamper');
root.spiretE2EELabReset=reset;
})(window);
