#pragma once

// The robot's captive portal only prepares Wi-Fi and offers the Android app.
// All other controls stay in the app through the existing /api endpoints.
static const char SETUP_PAGE[] PROGMEM = R"HTML(<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ottobot</title>
<style>
:root{color-scheme:dark;font:16px system-ui,Arial;background:#0a0e17;color:#eaf0fa}*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px}main{width:min(100%,440px);display:grid;gap:18px}
h1{font-size:29px;margin:0;color:#4fe3ff}p{margin:0;color:#aebbd1;line-height:1.5}.card{background:#152035;border:1px solid #2e3a57;border-radius:20px;padding:20px;display:grid;gap:14px}
label{font-weight:600;font-size:14px}input,select,button,.download{width:100%;min-height:48px;border-radius:12px;padding:10px 14px;font:inherit}
input,select{background:#0a0e17;border:1px solid #40506e;color:#fff}button,.download{border:0;background:#4fe3ff;color:#081622;font-weight:700;text-align:center;cursor:pointer;text-decoration:none}
.secondary{background:#26354f;color:#eaf0fa}.status{min-height:24px;color:#aebbd1;font-size:14px;overflow-wrap:anywhere}
</style></head><body><main>
<div><h1>Ottobot</h1><p>Wi-Fi’ı ayarlayın ve uygulamayı kurun. Kontroller ve oyunlar uygulamada.</p></div>
<div class="card"><strong>1. Uygulamayı indirin</strong><a class="download" href="/ottobot.apk" download="ottobot.apk">Android APK’sını indir</a></div>
<form class="card" id="wifi"><strong>2. Robotu ev Wi-Fi’ına bağlayın</strong>
<label for="ssid">Wi-Fi ağı</label><select id="ssid" name="ssid"><option value="">Ağlar aranıyor...</option></select>
<button class="secondary" type="button" id="scan">Tekrar ara</button>
<label for="pass">Wi-Fi şifresi</label><input id="pass" name="pass" type="password" autocomplete="current-password" placeholder="Ağ şifresi">
<button type="submit">Kaydet ve bağlan</button><div class="status" id="status" role="status"></div></form>
<p>İlk ağ: <b>Ottobot-XXXX</b> · şifre: <b>ottobot1</b>. Ev ağına bağlandıktan sonra uygulamada <b>ottobot.local</b> ya da IP adresini kullanın.</p>
</main><script>
const $=x=>document.querySelector(x),status=$('#status');
async function scan(){
  status.textContent='Ağlar aranıyor...';
  try{
    await fetch('/api/scan?start=1');
    for(let n=0;n<18;n++){
      await new Promise(done=>setTimeout(done,600));
      const data=await (await fetch('/api/scan')).json();
      if(data.scanning)continue;
      const list=$('#ssid');list.replaceChildren();
      for(const net of data.nets||[]){const option=document.createElement('option');option.value=net.s;option.textContent=net.s+(net.l?' 🔒':'');list.append(option)}
      status.textContent=list.options.length?'Ağınızı seçin.':'Ağ bulunamadı. Tekrar deneyin.';
      return;
    }
    status.textContent='Arama çok uzun sürdü. Tekrar deneyin.';
  }catch(e){status.textContent='Ağlar aranamadı.'}
}
$('#scan').onclick=scan;
$('#wifi').onsubmit=async event=>{
  event.preventDefault();
  const ssid=$('#ssid').value;if(!ssid){status.textContent='Bir ağ seçin.';return}
  status.textContent='Kaydediliyor...';
  try{
    const result=await fetch('/api/wifi',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({ssid,pass:$('#pass').value})});
    if(!result.ok)throw Error();
    status.textContent='Bağlanıyor. Yaklaşık 20 saniye bekleyin...';
    for(let n=0;n<12;n++){
      await new Promise(done=>setTimeout(done,2000));
      const state=await (await fetch('/api/state')).json();
      if(state.home){status.textContent='Bağlandı! Uygulamada Ottobot’u şu adresle ekleyin:'+state.home+'.';return}
      if(state.homeFail){status.textContent='Bağlanamadı. Şifreyi kontrol edip tekrar deneyin.';return}
    }
    status.textContent='Hâlâ deniyor. Wi-Fi’ı kontrol edin ve robotu uygulamada arayın.';
  }catch(e){status.textContent='Bağlantı kesildi. Kontrol için bu sayfaya geri dönün.'}
};
scan();
</script></body></html>)HTML";
