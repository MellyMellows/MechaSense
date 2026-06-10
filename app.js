var logEntries = [];
var detCount = 0;
var peakDb = -100;
var liveBuffer = [];
var liveTimer = 0;
var running = false;
var micStream = null;
var audioCtx = null;
var analyser = null;
var micSource = null;
var animFrame = null;
var startTime = 0;
var durInterval = null;
var canvas = null;
var ctx2 = null;
var RF_CLASSES = ["normal","bearing","valve","belt","air"];
var CLASS_INFO = {
  normal:{label:"Normal",state:"Healthy",status:"normal"},
  bearing:{label:"Bearing Fault",state:"Fault",status:"fault"},
  valve:{label:"Valve Issue",state:"Fault",status:"fault"},
  belt:{label:"Belt Slippage",state:"Fault",status:"fault"},
  air:{label:"Air Intake",state:"Warning",status:"fault"}
};

function initApp() {
  canvas = document.getElementById("wv");
  ctx2 = canvas.getContext("2d");
  resizeCv();
  window.addEventListener("resize", resizeCv);
  window.addEventListener("orientationchange", function(){ setTimeout(resizeCv,200); });

  document.getElementById("startBtn").addEventListener("click", startLive);
  document.getElementById("stopBtn").addEventListener("click", stopLive);
  document.getElementById("resetBtn").addEventListener("click", resetStats);
  document.getElementById("resetBtn2").addEventListener("click", resetStats);
  document.getElementById("exportBtn").addEventListener("click", exportLog);
  document.getElementById("clearBtn").addEventListener("click", clearLog);
  document.getElementById("dropZone").addEventListener("click", function(){ document.getElementById("fileInput").click(); });
  document.getElementById("dropZone").addEventListener("dragover", function(e){ e.preventDefault(); this.classList.add("drag"); });
  document.getElementById("dropZone").addEventListener("dragleave", function(){ this.classList.remove("drag"); });
  document.getElementById("dropZone").addEventListener("drop", handleDrop);
  document.getElementById("fileInput").addEventListener("change", function(){ if(this.files[0]) handleFile(this.files[0]); });

  document.querySelectorAll(".tab").forEach(function(tab){
    tab.addEventListener("click", function(){ setActiveTab(this.dataset.tab); });
  });

  setActiveTab("live");
  renderLog();
}

function setActiveTab(tabName) {
  document.querySelectorAll(".tab").forEach(function(tab){
    tab.classList.toggle("active", tab.dataset.tab===tabName);
  });
  document.querySelectorAll("main[id^='tab-']").forEach(function(panel){
    panel.classList.toggle("hidden", panel.id!=="tab-"+tabName);
  });
}

function ts() {
  var n = new Date();
  return String(n.getHours()).padStart(2,"0")+":"+String(n.getMinutes()).padStart(2,"0")+":"+String(n.getSeconds()).padStart(2,"0");
}

function addLog(msg,type) {
  logEntries.unshift({ts:ts(),msg:msg,type:type||"info"});
  if(logEntries.length>200) logEntries.pop();
  renderLog();
}

function renderLog() {
  var b = document.getElementById("logBody");
  b.innerHTML = logEntries.map(function(e){
    return "<div class=\"log-entry "+e.type+"\">["+e.ts+"] "+e.msg+"</div>";
  }).join("");
  document.getElementById("logCount").textContent = logEntries.length+" events";
}

function clearLog(){ logEntries=[]; renderLog(); addLog("Log cleared.","info"); }

function resetStats(){
  detCount = 0;
  peakDb = -100;
  document.getElementById("stCount").textContent = "0";
  document.getElementById("stPeak").textContent = "--";
  document.getElementById("stDur").textContent = "0";
  addLog("Stats reset.","info");
}

function exportLog(){
  if(!logEntries.length){ addLog("Nothing to export.","info"); return; }
  var rows = ["timestamp,type,message"].concat(logEntries.map(function(e){
    return e.ts+","+e.type+",\""+e.msg+"\"";
  }));
  var csv = rows.join("\n");
  var a = document.createElement("a");
  a.href = "data:text/csv,"+encodeURIComponent(csv);
  a.download = "mechasense-"+Date.now()+".csv";
  a.click();
  addLog("Exported.","info");
}

function resizeCv(){
  if(!canvas) return;
  canvas.width = canvas.offsetWidth * devicePixelRatio;
  canvas.height = canvas.offsetHeight * devicePixelRatio;
}

async function startLive() {
  try {
    micStream = await navigator.mediaDevices.getUserMedia({audio:true,video:false});
  } catch(e) {
    addLog("Mic denied: "+e.message,"info");
    alert("Microphone permission required.");
    return;
  }
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if(audioCtx.state === "suspended") await audioCtx.resume();
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.6;
  micSource = audioCtx.createMediaStreamSource(micStream);
  micSource.connect(analyser);
  document.getElementById("srLabel").textContent = audioCtx.sampleRate+" Hz";
  document.getElementById("startBtn").disabled = true;
  document.getElementById("stopBtn").disabled = false;
  document.getElementById("liveDot").classList.add("live");
  document.getElementById("liveLabel").textContent = "LIVE";
  running = true;
  startTime = Date.now();
  liveBuffer = [];
  liveTimer = 0;
  durInterval = setInterval(function(){
    document.getElementById("stDur").textContent = Math.floor((Date.now()-startTime)/1000);
  },1000);
  addLog("Microphone started.","info");
  liveLoop();
}

function stopLive() {
  running = false;
  if(animFrame) cancelAnimationFrame(animFrame);
  if(micStream) micStream.getTracks().forEach(function(t){ t.stop(); });
  if(audioCtx) audioCtx.close();
  if(durInterval) clearInterval(durInterval);
  micStream = null;
  audioCtx = null;
  analyser = null;
  micSource = null;
  document.getElementById("startBtn").disabled = false;
  document.getElementById("stopBtn").disabled = true;
  document.getElementById("liveDot").classList.remove("live");
  document.getElementById("liveLabel").textContent = "STOPPED";
  document.getElementById("resMain").textContent = "STOPPED";
  document.getElementById("resMain").className = "result-main";
  document.getElementById("dbVal").textContent = "-- dB";
  document.getElementById("dbFill").style.width = "0%";
  if(ctx2 && canvas) ctx2.clearRect(0,0,canvas.width,canvas.height);
  addLog("Stopped.","info");
}

function liveLoop() {
  if(!running || !analyser) return;
  animFrame = requestAnimationFrame(liveLoop);
  var bLen = analyser.frequencyBinCount;
  var fd = new Uint8Array(bLen);
  var td = new Float32Array(analyser.fftSize);
  analyser.getByteFrequencyData(fd);
  analyser.getFloatTimeDomainData(td);
  var W = canvas.width, H = canvas.height;
  ctx2.clearRect(0,0,W,H);
  ctx2.lineWidth = 1.5 * devicePixelRatio;
  ctx2.strokeStyle = "#4a8ce8";
  ctx2.beginPath();
  var sw = W / td.length;
  var rmsSum = 0;
  for(var i=0;i<td.length;i++){
    var v = td[i];
    rmsSum += v * v;
    var y = H/2 + v * (H/2);
    if(i===0) ctx2.moveTo(0,y);
    else ctx2.lineTo(i*sw,y);
  }
  ctx2.stroke();
  var rms = Math.sqrt(rmsSum / td.length);
  var db = rms > 0 ? 20 * Math.log10(rms) : -80;
  var pct = Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
  document.getElementById("dbFill").style.width = pct+"%";
  document.getElementById("dbVal").textContent = db.toFixed(1)+" dB";
  if(db > peakDb){ peakDb = db; document.getElementById("stPeak").textContent = db.toFixed(1); }
  var sr = audioCtx.sampleRate;
  var bands = computeBandPower(fd, sr);
  for(var i=0;i<5;i++){
    var el = document.getElementById("f"+i);
    var height = Math.min(100, Math.max(0, bands[i] * 100));
    el.style.height = height+"%";
    el.style.background = bands[i] > 0.6 ? "#e8c84a" : bands[i] > 0.3 ? "#4a8ce8" : "#252a35";
  }
  for(var i=0;i<td.length;i++) liveBuffer.push(td[i]);
  if(liveBuffer.length > sr*3) liveBuffer = liveBuffer.slice(-sr*3);
  liveTimer++;
  if(liveTimer >= 40 && liveBuffer.length >= sr){
    liveTimer = 0;
    var feats = extractFeatures(new Float32Array(liveBuffer), sr);
    if(feats){
      feats.bandPower = bands;
      var result = rfPredict(feats);
      var info = CLASS_INFO[result.className];
      var conf = Math.round(result.probs[result.classIndex]*100);
      document.getElementById("resState").textContent = info.state+" State";
      document.getElementById("resMain").textContent = info.label.toUpperCase();
      document.getElementById("resMain").className = "result-main "+info.status;
      document.getElementById("resConf").textContent = conf+"%";
      document.getElementById("diagTime").textContent = new Date().toLocaleTimeString();
      document.getElementById("resBadge").textContent = info.status==="normal"?"NORMAL":"FAULT DETECTED";
      document.getElementById("resBadge").className = "result-badge "+info.status;
      if(info.status==="fault"){ detCount++; document.getElementById("stCount").textContent = detCount; addLog(info.label+" - "+conf+"%","fault"); }
      else addLog(info.label+" - "+conf+"%","normal");
    }
  }
}

function computeBandPower(fd, sr) {
  var bands = [40,100,300,1200,4000,8000];
  var n = fd.length;
  var binHz = sr / (n * 2);
  var result = [];
  for(var bi=0; bi<5; bi++){
    var lo = bands[bi];
    var hi = bands[bi+1];
    var start = Math.floor(lo / binHz);
    var end = Math.min(n - 1, Math.ceil(hi / binHz));
    var sum = 0;
    for(var k=start; k<=end; k++) sum += fd[k];
    var avg = sum / Math.max(1, end - start + 1);
    result.push(avg / 255);
  }
  return result;
}

function handleDrop(e) {
  e.preventDefault();
  document.getElementById("dropZone").classList.remove("drag");
  if(e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
}

async function handleFile(file) {
  if(!file) return;
  var urMain = document.getElementById("urMain");
  urMain.textContent = "ANALYZING...";
  urMain.className = "ur-val processing";
  document.getElementById("urConf").textContent = "--";
  document.getElementById("urBars").innerHTML = "";
  document.getElementById("upTime").textContent = new Date().toLocaleTimeString();
  addLog("File: "+file.name,"info");
  try {
    var buf = await file.arrayBuffer();
    var ctx = new (window.AudioContext || window.webkitAudioContext)();
    var decoded = await ctx.decodeAudioData(buf);
    ctx.close();
    var sr = decoded.sampleRate;
    var mono = new Float32Array(decoded.length);
    for(var ch=0; ch<decoded.numberOfChannels; ch++){
      var d = decoded.getChannelData(ch);
      for(var i=0;i<decoded.length;i++) mono[i] += d[i];
    }
    for(var i=0;i<mono.length;i++) mono[i] /= decoded.numberOfChannels;
    var clip = mono.slice(0, Math.min(mono.length, sr*3));
    var mean = clip.reduce(function(acc, val){ return acc + val; }, 0) / Math.max(1, clip.length);
    for(var i=0;i<clip.length;i++) clip[i] -= mean;
    var feats = extractFeatures(clip, sr);
    if(!feats){ urMain.textContent = "FAILED"; urMain.className = "ur-val fault"; return; }
    var result = rfPredict(feats);
    var info = CLASS_INFO[result.className];
    var conf = Math.round(result.probs[result.classIndex]*100);
    urMain.textContent = info.label.toUpperCase();
    urMain.className = "ur-val "+info.status;
    document.getElementById("urConf").textContent = conf+"%";
    var sorted = RF_CLASSES.map(function(c,i){ return {c:c,p:result.probs[i]}; }).sort(function(a,b){ return b.p-a.p; });
    var barsEl = document.getElementById("urBars");
    barsEl.innerHTML = sorted.map(function(item){
      var ci = CLASS_INFO[item.c];
      var pct = Math.round(item.p*100);
      var col = ci.status==="normal"?"var(--safe)":pct>20?"var(--danger)":"var(--accent2)";
      return "<div class=\"ur-bar-row\"><span class=\"ur-bar-label\">"+ci.label+"</span><div class=\"ur-bar-track\"><div class=\"ur-bar-fill\" style=\"width:"+pct+"%;background:"+col+"\"></div></div><span class=\"ur-bar-pct\">"+pct+"%</span></div>";
    }).join("");
    addLog("Result: "+info.label+" ("+conf+"%)",info.status==="normal"?"normal":"fault");
  } catch(e) {
    urMain.textContent = "ERROR";
    urMain.className = "ur-val fault";
    addLog("Error: "+e.message,"info");
  }
}

function extractFeatures(buffer,sr) {
  if(!buffer || !buffer.length) return null;
  var sum = 0, sumSq = 0, max = 0, zc = 0;
  var prev = buffer[0];
  for(var i=0;i<buffer.length;i++){
    var v = buffer[i];
    sum += v;
    sumSq += v * v;
    if(Math.abs(v) > max) max = Math.abs(v);
    if((v >= 0) !== (prev >= 0)) zc++;
    prev = v;
  }
  var n = buffer.length;
  var mean = sum / n;
  var rms = Math.sqrt(sumSq / n);
  var zcr = zc / Math.max(1, n - 1);
  var crest = max / Math.max(1e-9, rms);
  var dynamicRange = max - mean;
  return {
    rms: rms,
    peak: max,
    mean: mean,
    zcr: zcr,
    crest: crest,
    dynamicRange: dynamicRange,
    length: n,
    sampleRate: sr
  };
}

function rfPredict(feats) {
  var scores = {
    normal: 1,
    bearing: 1,
    valve: 1,
    belt: 1,
    air: 1
  };

  // Normal / healthy machinery tends to be quiet with low zero-crossing rate.
  if(feats.rms < 0.03 && feats.zcr < 0.06 && feats.crest < 8) {
    scores.normal += 4;
  }
  if(feats.rms < 0.05 && feats.zcr < 0.1 && feats.bandPower && feats.bandPower[0] < 0.15) {
    scores.normal += 1;
  }

  // Valve issues often show high transient spikes and moderate activity.
  if(feats.crest > 12 && feats.zcr > 0.18 && feats.rms < 0.1) {
    scores.valve += 3;
  }
  if(feats.crest > 10 && feats.zcr > 0.16 && feats.bandPower && feats.bandPower[1] > 0.35) {
    scores.valve += 2;
  }

  // Belt slippage is usually high energy with strong low-frequency content.
  if(feats.rms > 0.12 && feats.peak > 0.35 && feats.crest < 8) {
    scores.belt += 4;
  }
  if(feats.bandPower && feats.bandPower[0] > 0.45 && feats.rms > 0.1) {
    scores.belt += 2;
  }
  if(feats.rms > 0.18 && feats.crest < 6) {
    scores.belt += 1;
  }

  // Bearing faults tend to show higher mid/high-frequency energy and elevated zcr.
  if(feats.bandPower && (feats.bandPower[3] > 0.4 || feats.bandPower[4] > 0.35)) {
    scores.bearing += 3;
  }
  if(feats.bandPower && feats.bandPower[2] > 0.35 && feats.zcr > 0.12) {
    scores.bearing += 2;
  }
  if(feats.rms > 0.06 && feats.zcr > 0.12 && feats.crest > 8) {
    scores.bearing += 1;
  }

  // Air intake issues may have high high-frequency energy but low low-frequency power.
  if(feats.bandPower && feats.bandPower[4] > 0.45 && feats.bandPower[0] < 0.2) {
    scores.air += 3;
  }
  if(feats.bandPower && feats.bandPower[3] > 0.35 && feats.bandPower[0] < 0.25 && feats.rms > 0.08) {
    scores.air += 1;
  }
  if(feats.rms > 0.07 && feats.zcr < 0.12 && feats.crest > 11) {
    scores.air += 1;
  }

  var items = RF_CLASSES.map(function(c){ return {c:c,score:scores[c]}; });
  var total = items.reduce(function(acc,item){ return acc + item.score; },0);
  var probs = items.map(function(item){ return item.score / total; });
  var bestIndex = 0;
  for(var i=1;i<items.length;i++){
    if(items[i].score > items[bestIndex].score) bestIndex = i;
  }
  return {className:items[bestIndex].c, classIndex:bestIndex, probs:probs};
}

document.addEventListener("DOMContentLoaded", initApp);
