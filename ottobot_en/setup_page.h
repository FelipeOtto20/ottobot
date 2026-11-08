#pragma once

// The robot's captive portal only prepares Wi-Fi and offers the Android app.
// All other controls stay in the app through the existing /api endpoints.
static const char SETUP_PAGE[] PROGMEM = R"HTML(<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ottobot</title>
<style>
:root{color-scheme:dark;font:16px system-ui,Arial;background:#0a0e17;color:#eaf0fa}*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px}main{width:min(100%,440px);display:grid;gap:18px}
h1{font-size:29px;margin:0;color:#4fe3ff}p{margin:0;color:#aebbd1;line-height:1.5}.card{background:#152035;border:1px solid #2e3a57;border-radius:20px;padding:20px;display:grid;gap:14px}
label{font-weight:600;font-size:14px}input,select,button,.download{width:100%;min-height:48px;border-radius:12px;padding:10px 14px;font:inherit}
input,select{background:#0a0e17;border:1px solid #40506e;color:#fff}button,.download{border:0;background:#4fe3ff;color:#081622;font-weight:700;text-align:center;cursor:pointer;text-decoration:none}
.secondary{background:#26354f;color:#eaf0fa}.status{min-height:24px;color:#aebbd1;font-size:14px;overflow-wrap:anywhere}
</style></head><body><main>
<div><h1>Ottobot</h1><p>Set up the Wi-Fi and install the app. The controls and games are in the app.</p></div>
<div class="card"><strong>1. Get the app</strong><a class="download" href="/ottobot.apk" download="ottobot.apk">Download the Android APK</a></div>
<form class="card" id="wifi"><strong>2. Connect the robot to your home Wi-Fi</strong>
<label for="ssid">Wi-Fi network</label><select id="ssid" name="ssid"><option value="">Searching for networks...</option></select>
<button class="secondary" type="button" id="scan">Search again</button>
<label for="pass">Wi-Fi password</label><input id="pass" name="pass" type="password" autocomplete="current-password" placeholder="Network password">
<button type="submit">Save and connect</button><div class="status" id="status" role="status"></div></form>
<p>First network: <b>Ottobot-XXXX</b> · password: <b>ottobot1</b>. Once he is on your home network, use <b>ottobot.local</b> or his IP address in the app.</p>
</main><script>
const $=x=>document.querySelector(x),status=$('#status');
async function scan(){
  status.textContent='Searching for networks...';
  try{
    await fetch('/api/scan?start=1');
    for(let n=0;n<18;n++){
      await new Promise(done=>setTimeout(done,600));
      const data=await (await fetch('/api/scan')).json();
      if(data.scanning)continue;
      const list=$('#ssid');list.replaceChildren();
      for(const net of data.nets||[]){const option=document.createElement('option');option.value=net.s;option.textContent=net.s+(net.l?' 🔒':'');list.append(option)}
      status.textContent=list.options.length?'Pick your network.':'No network found. Try again.';
      return;
    }
    status.textContent='The search took too long. Try again.';
  }catch(e){status.textContent='Could not search for networks.'}
}
$('#scan').onclick=scan;
$('#wifi').onsubmit=async event=>{
  event.preventDefault();
  const ssid=$('#ssid').value;if(!ssid){status.textContent='Pick a network.';return}
  status.textContent='Saving...';
  try{
    const result=await fetch('/api/wifi',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({ssid,pass:$('#pass').value})});
    if(!result.ok)throw Error();
    status.textContent='Connecting. Wait about 20 seconds...';
    for(let n=0;n<12;n++){
      await new Promise(done=>setTimeout(done,2000));
      const state=await (await fetch('/api/state')).json();
      if(state.home){status.textContent='Connected! In the app, add the Ottobot at '+state.home+'.';return}
      if(state.homeFail){status.textContent='Could not connect. Check the password and try again.';return}
    }
    status.textContent='Still trying. Check the Wi-Fi and look for the robot in the app.';
  }catch(e){status.textContent='Connection lost. Come back to this page to check.'}
};
scan();
</script></body></html>)HTML";
