(function(root){
'use strict';
function esc(v){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
let alice=null,bob=null,last=null;
function panel(body){
 root.showModal('<h3>🧪 E2EE — тестовая лаборатория</h3><p class="chat-preview">Два виртуальных участника на одном телефоне. Ключи существуют только в памяти этой вкладки и удаляются при закрытии.</p>'+body+'<div class="modal-actions"><button class="secondary-btn" onclick="closeModal()">Закрыть</button></div>');
}
async function keyPair(){
 return crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveKey']);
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
  const a=await derive(alice.privateKey,bob.publicKey);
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
async function storageTest(){
 if(!root.indexedDB)return panel('<div class="chat-preview" style="padding:12px">✕ IndexedDB недоступна в этом браузере.</div>');
 const dbName='spiretmod-e2ee-lab-temp-'+Date.now();
 try{
  const db=await new Promise((resolve,reject)=>{
   const req=indexedDB.open(dbName,1);
   req.onupgradeneeded=()=>req.result.createObjectStore('probe',{keyPath:'id'});
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
  const marker='local-storage-test-'+crypto.getRandomValues(new Uint32Array(1))[0];
  await new Promise((resolve,reject)=>{const tx=db.transaction('probe','readwrite');tx.objectStore('probe').put({id:'probe',value:marker});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
  const read=await new Promise((resolve,reject)=>{const tx=db.transaction('probe','readonly');const req=tx.objectStore('probe').get('probe');req.onsuccess=()=>resolve(req.result&&req.result.value);req.onerror=()=>reject(req.error);});
  db.close();
  await new Promise((resolve,reject)=>{const req=indexedDB.deleteDatabase(dbName);req.onsuccess=resolve;req.onerror=()=>reject(req.error);req.onblocked=()=>reject(new Error('Удаление временной базы заблокировано другой вкладкой.'));});
  if(read!==marker)throw new Error('Проверка чтения вернула другое значение.');
  panel('<div class="chat-preview" style="padding:12px">✓ IndexedDB: временная запись сохранена и прочитана.<br>✓ Временная база удалена после проверки.<br><br>Это проверяет обычное хранилище браузера. Шифрование базы (SQLCipher) и Android Keystore этим тестом не подтверждаются.</div>');
 }catch(e){try{indexedDB.deleteDatabase(dbName);}catch(_){}panel('<div class="chat-preview" style="padding:12px">✕ Проверка IndexedDB не пройдена: '+esc(e.message||e)+'</div>');}
}
function reset(){alice=null;bob=null;last=null;open();}
function open(){
 panel('<p class="chat-preview">Два виртуальных участника на одном телефоне. Криптотест использует Web Crypto (ECDH P-256 + AES-256-GCM). Отдельно можно проверить обычное локальное хранилище браузера. Никаких реальных чатов, Supabase или резервных копий.</p><div class="chat-preview" style="padding:12px">Статус: '+(alice&&bob?'Устройства созданы':'Устройства ещё не созданы')+'</div><div class="modal-actions"><button class="primary-btn" onclick="spiretE2EELabGenerate()">Создать Alice и Bob</button><button class="secondary-btn" onclick="spiretE2EELabStorage()">Проверить хранилище</button></div>');
}
root.showE2EETestLab=open;
root.spiretE2EELabGenerate=()=>generate().catch(e=>toast(e.message||String(e)));
root.spiretE2EELabStorage=storageTest;
root.spiretE2EELabSend=send;
root.spiretE2EELabWrongKey=()=>negative('wrong');
root.spiretE2EELabTamper=()=>negative('tamper');
root.spiretE2EELabReset=reset;
})(window);
