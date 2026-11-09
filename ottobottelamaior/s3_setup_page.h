#pragma once

// The robot's captive portal only prepares Wi-Fi and offers the Android app.
// All other controls stay in the app through the existing /api endpoints.
static const char S3_SETUP_PAGE[] PROGMEM = R"HTML(<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ottobot 480</title>
<style>
:root{color-scheme:dark;font:16px system-ui,Arial;background:#0a0e17;color:#eaf0fa}*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px}main{width:min(100%,440px);display:grid;gap:18px}
h1{font-size:29px;margin:0;color:#4fe3ff}p{margin:0;color:#aebbd1;line-height:1.5}.card{background:#152035;border:1px solid #2e3a57;border-radius:20px;padding:20px;display:grid;gap:14px}
label{font-weight:600;font-size:14px}input,select,button,.download{width:100%;min-height:48px;border-radius:12px;padding:10px 14px;font:inherit}
input,select{background:#0a0e17;border:1px solid #40506e;color:#fff}button,.download{border:0;background:#4fe3ff;color:#081622;font-weight:700;text-align:center;cursor:pointer;text-decoration:none}
.secondary{background:#26354f;color:#eaf0fa}.status{min-height:24px;color:#aebbd1;font-size:14px;overflow-wrap:anywhere}
</style></head><body><main>
<div><h1>Ottobot 480</h1><p>Configure o Wi-Fi e instale o app. Os controles e jogos ficam no app.</p></div>
<div class="card"><strong>1. Baixe o app</strong><a class="download" href="/ottobot.apk" download="ottobot.apk">Baixar APK para Android</a></div>
<form class="card" id="wifi"><strong>2. Conecte o robô ao Wi-Fi da casa</strong>
<label for="ssid">Rede Wi-Fi</label><select id="ssid" name="ssid"><option value="">Procurando redes...</option></select>
<button class="secondary" type="button" id="scan">Procurar redes de novo</button>
<label for="pass">Senha do Wi-Fi</label><input id="pass" name="pass" type="password" autocomplete="current-password" placeholder="Senha da rede">
<button type="submit">Salvar e conectar</button><div class="status" id="status" role="status"></div></form>
<p>Rede inicial: <b>Ottobot-480</b> · senha: <b>ottobot1</b>. Depois de conectar à rede da casa, use <b>ottobot-480.local</b> ou o endereço IP no app.</p>
</main><script>
const $=x=>document.querySelector(x),status=$('#status');
async function scan(){
  status.textContent='Procurando redes...';
  try{
    await fetch('/api/scan?start=1');
    for(let n=0;n<18;n++){
      await new Promise(done=>setTimeout(done,600));
      const data=await (await fetch('/api/scan')).json();
      if(data.scanning)continue;
      const list=$('#ssid');list.replaceChildren();
      for(const net of data.nets||[]){const option=document.createElement('option');option.value=net.s;option.textContent=net.s+(net.l?' 🔒':'');list.append(option)}
      status.textContent=list.options.length?'Selecione sua rede.':'Nenhuma rede encontrada. Tente novamente.';
      return;
    }
    status.textContent='A busca demorou. Tente novamente.';
  }catch(e){status.textContent='Não foi possível buscar redes.'}
}
$('#scan').onclick=scan;
$('#wifi').onsubmit=async event=>{
  event.preventDefault();
  const ssid=$('#ssid').value;if(!ssid){status.textContent='Selecione uma rede.';return}
  status.textContent='Salvando...';
  try{
    const result=await fetch('/api/wifi',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({ssid,pass:$('#pass').value})});
    if(!result.ok)throw Error();
    status.textContent='Conectando. Aguarde cerca de 20 segundos...';
    for(let n=0;n<12;n++){
      await new Promise(done=>setTimeout(done,2000));
      const state=await (await fetch('/api/state')).json();
      if(state.home){status.textContent='Conectado! No app, adicione Ottobot 480 em '+state.home+'.';return}
      if(state.homeFail){status.textContent='Não conectou. Confira a senha e tente de novo.';return}
    }
    status.textContent='Ainda tentando. Confira o Wi-Fi e procure a placa no app.';
  }catch(e){status.textContent='Conexão interrompida. Volte a esta página para conferir.'}
};
scan();
</script></body></html>)HTML";
