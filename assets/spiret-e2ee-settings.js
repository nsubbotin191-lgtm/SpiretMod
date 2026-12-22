(function(){
'use strict';
function e2eeEsc(s){return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
async function showE2EESettings(){
 if(!currentUser)return toast('Сначала войди в аккаунт.');
 showModal('<h3>🔐 Защита переписок</h3><p class="chat-preview">Здесь можно создать или восстановить зашифрованную резервную копию ключа. Пароль восстановления не отправляется на сервер.</p><div id="e2eeVaultStatus" class="chat-preview" style="padding:12px">Проверяем состояние…</div><div class="modal-actions"><button class="secondary-btn" onclick="closeModal()">Закрыть</button><button class="secondary-btn" onclick="openSpiretE2EELab()">Тестовая лаборатория</button><button class="primary-btn" onclick="showE2EESetup()">Настроить</button></div>');
 try{
  const {data,error}=await supabaseClient.from('spiret_e2ee_key_backups').select('user_id,updated_at').eq('user_id',currentUser.id).maybeSingle();
  if(error)throw error;
  const box=$('e2eeVaultStatus');if(box)box.innerHTML=data?'Резервная копия ключей уже создана. Обновлена: '+e2eeEsc(new Date(data.updated_at).toLocaleString())+'. <button class="secondary-btn" style="margin-top:10px" onclick="showE2EERestore()">Восстановить ключ на этом устройстве</button>':'Резервная копия ещё не создана.';
 }catch(error){const box=$('e2eeVaultStatus');if(box)box.textContent='Не удалось проверить резервную копию. '+(error.message||'');}
}
function showE2EESetup(){
 showModal('<h3>Создать резервную копию</h3><p class="chat-preview">Придумай отдельную секретную фразу длиной не менее 16 символов. Не используй пароль от SpiretMod и не отправляй эту фразу никому.</p><label for="e2eeRecoveryPass">Пароль восстановления</label><input id="e2eeRecoveryPass" type="password" minlength="16" maxlength="256" autocomplete="new-password" placeholder="Не менее 16 символов"><label for="e2eeRecoveryConfirm">Повтори пароль</label><input id="e2eeRecoveryConfirm" type="password" minlength="16" maxlength="256" autocomplete="new-password" placeholder="Повтори секретную фразу"><p class="chat-preview" style="font-size:12px">Если забудешь эту фразу, восстановить резервную копию будет невозможно. Сохрани её в надёжном месте.</p><div class="modal-actions"><button class="secondary-btn" onclick="showE2EESettings()">Назад</button><button class="primary-btn" id="e2eeCreateBtn" onclick="createE2EERecovery()">Создать копию</button></div>');
}
async function createE2EERecovery(){
 const pass=$('e2eeRecoveryPass')?.value||'',confirm=$('e2eeRecoveryConfirm')?.value||'';
 if(pass.length<16)return toast('Нужно не менее 16 символов.');
 if(pass!==confirm)return toast('Пароли не совпадают.');
 const btn=$('e2eeCreateBtn');if(btn){btn.disabled=true;btn.textContent='Создаём…';}
 try{
  await SpiretE2EEVault.createBackup(pass);
  $('e2eeRecoveryPass').value='';$('e2eeRecoveryConfirm').value='';
  showModal('<h3>✓ Резервная копия создана</h3><p class="chat-preview">Зашифрованная копия ключа сохранена. Пароль восстановления не сохранялся и не отправлялся на сервер. Запомни его или сохрани в менеджере паролей.</p><div class="modal-actions"><button class="primary-btn" onclick="closeModal()">Готово</button></div>');
 }catch(error){if(btn){btn.disabled=false;btn.textContent='Создать копию';}toast(error.message||'Не удалось создать резервную копию.');}
}
function showE2EERestore(){
 showModal('<h3>Восстановить ключ</h3><p class="chat-preview">Введи секретную фразу, которую использовал при создании резервной копии. Она останется только на этом устройстве.</p><label for="e2eeRestorePass">Пароль восстановления</label><input id="e2eeRestorePass" type="password" autocomplete="off" placeholder="Секретная фраза"><div class="modal-actions"><button class="secondary-btn" onclick="closeModal()">Отмена</button><button class="primary-btn" id="e2eeRestoreBtn" onclick="restoreE2EERecovery()">Восстановить</button></div>');
}
async function restoreE2EERecovery(){
 const pass=$('e2eeRestorePass')?.value||'';
 if(pass.length<16)return toast('Проверь пароль восстановления.');
 const btn=$('e2eeRestoreBtn');if(btn){btn.disabled=true;btn.textContent='Восстанавливаем…';}
 try{
  await SpiretE2EEVault.restoreBackup(pass);
  $('e2eeRestorePass').value='';
  showModal('<h3>✓ Ключ восстановлен</h3><p class="chat-preview">Ключ расшифрован на этом устройстве и находится в памяти текущей вкладки. После закрытия вкладки потребуется снова восстановить его.</p><div class="modal-actions"><button class="primary-btn" onclick="closeModal()">Готово</button></div>');
 }catch(error){if(btn){btn.disabled=false;btn.textContent='Восстановить';}toast(error.message||'Не удалось восстановить ключ.');}
}

async function openSpiretE2EELab(){
 if(typeof window.showE2EETestLab==='function')return window.showE2EETestLab();
 try{
  let script=document.getElementById('spiret-e2ee-test-lab-script');
  if(!script){script=document.createElement('script');script.id='spiret-e2ee-test-lab-script';script.src='./assets/spiret-e2ee-test-lab.js';document.head.appendChild(script);}
  if(script.dataset.loaded==='1')return window.showE2EETestLab();
  await new Promise((resolve,reject)=>{script.addEventListener('load',resolve,{once:true});script.addEventListener('error',()=>reject(new Error('Не удалось загрузить тестовую лабораторию.')),{once:true});});
  script.dataset.loaded='1';
  if(typeof window.showE2EETestLab!=='function')throw new Error('Лаборатория загружена, но не инициализировалась.');
  window.showE2EETestLab();
 }catch(error){toast(error.message||'Не удалось открыть лабораторию.');}
}
window.showE2EESettings=showE2EESettings;
window.openSpiretE2EELab=openSpiretE2EELab;
window.showE2EESetup=showE2EESetup;
window.createE2EERecovery=createE2EERecovery;
window.showE2EERestore=showE2EERestore;
window.restoreE2EERecovery=restoreE2EERecovery;
})();