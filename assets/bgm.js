/* ============================================================
 * 香香果园 · 背景音乐开关（无第三方依赖）
 * 1) 若存在 assets/bgm.mp3，则循环播放该文件（推荐放真实下载的免版税曲）。
 * 2) 否则使用 WebAudio 实时合成一段柔和的八音盒循环，零版权风险。
 * 偏好保存在 localStorage；浏览器自动播放限制下，首次点击/按键后响起。
 * ============================================================ */
(function () {
  "use strict";

  var KEY = "passion_bgm_on";
  var MP3_URL = "assets/bgm.mp3"; // 想用自己的音乐：把文件命名为 bgm.mp3 放进 assets/ 即可

  var enabled = true;
  try { enabled = localStorage.getItem(KEY) !== "0"; } catch (e) {}

  var btn = null;
  var started = false;
  var mode = null;           // "file" | "synth"
  var fileAudio = null;

  /* ---------- 内置合成：C-G-Am-F 温暖八音盒循环 ---------- */
  var audioCtx = null, master = null, timer = null;
  var step = 0, nextTime = 0;
  var BPM = 66;
  var STEP_DUR = 60 / BPM / 2; // 八分音符

  var FREQ = {
    F2:87.31, G2:98.00, A2:110.00, C3:130.81,
    C4:261.63, D4:293.66, E4:329.63, F4:349.23, G4:392.00, A4:440.00,
    C5:523.25, D5:587.33, E5:659.25, G5:783.99, A5:880.00
  };
  // 32 个八分音符，null 为留白
  var MELODY = [
    "E4","G4","A4","G4","E4","D4","C4",null,
    "D4","E4","G4","E4","D4","C4","D4",null,
    "A4","C5","A4","G4","E4","G4","A4",null,
    "G4","A4","G4","E4","D4","E4","C4",null
  ];
  var BASS = ["C3", "A2", "F2", "G2"]; // 每 8 步一个根音

  function tone(freq, t, dur, peak, type) {
    var osc = audioCtx.createOscillator();
    var gain = audioCtx.createGain();
    osc.type = type || "triangle";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.08);
  }

  function scheduleStep(i, t) {
    var n = MELODY[i];
    if (n && FREQ[n]) tone(FREQ[n], t, 1.05, 0.15, "triangle");
    if (i % 8 === 0) {
      var b = BASS[Math.floor(i / 8) % BASS.length];
      if (b && FREQ[b]) tone(FREQ[b], t, STEP_DUR * 7, 0.10, "sine");
    }
    // 每段中点轻轻补一个低音，让节奏更稳
    if (i % 8 === 4) {
      var b2 = BASS[Math.floor(i / 8) % BASS.length];
      if (b2 && FREQ[b2]) tone(FREQ[b2], t, STEP_DUR * 3, 0.06, "sine");
    }
  }

  function scheduler() {
    if (!audioCtx) return;
    while (nextTime < audioCtx.currentTime + 0.18) {
      scheduleStep(step, nextTime);
      nextTime += STEP_DUR;
      step = (step + 1) % MELODY.length;
    }
  }

  function startSynth() {
    if (mode === "synth") {
      if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
      return;
    }
    stopFile();
    mode = "synth";
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) {
      audioCtx = new AC();
      var filter = audioCtx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 2600;
      master = audioCtx.createGain();
      master.gain.value = 0.0001;
      master.connect(filter);
      filter.connect(audioCtx.destination);
    }
    audioCtx.resume();
    var t0 = audioCtx.currentTime;
    master.gain.cancelScheduledValues(t0);
    master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), t0);
    master.gain.exponentialRampToValueAtTime(0.5, t0 + 1.4);
    step = 0;
    nextTime = t0 + 0.12;
    if (timer) clearInterval(timer);
    timer = setInterval(scheduler, 45);
  }

  function stopSynth() {
    if (timer) { clearInterval(timer); timer = null; }
    if (master && audioCtx) {
      var t = audioCtx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), t);
      master.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    }
  }

  /* ---------- 文件播放 ---------- */
  function startFile() {
    if (mode === "file" && fileAudio) {
      if (fileAudio.paused) fileAudio.play().catch(function () {});
      return;
    }
    stopSynth();
    mode = "file";
    try {
      fileAudio = new Audio(MP3_URL);
      fileAudio.loop = true;
      fileAudio.volume = 0.38;
      var fellBack = false;
      fileAudio.addEventListener("error", function () {
        if (fellBack) return;
        fellBack = true;
        fileAudio = null;
        startSynth(); // 没有 mp3 时回退到合成
      });
      var p = fileAudio.play();
      if (p && typeof p.catch === "function") {
        p.catch(function () {
          if (fellBack) return;
          // 可能是自动播放限制：保留文件模式，等下一次手势再播；
          // 若确实是文件不存在，error 事件会先/后触发并回退。
        });
      }
    } catch (e) {
      startSynth();
    }
  }

  function stopFile() {
    if (fileAudio) {
      try { fileAudio.pause(); } catch (e) {}
      fileAudio = null;
    }
  }

  function startAll() {
    if (!enabled) return;
    started = true;
    startFile();
  }

  function stopAll() {
    stopFile();
    stopSynth();
    mode = null;
    started = false;
  }

  /* ---------- 悬浮开关 ---------- */
  function renderBtn() {
    if (!btn) return;
    btn.textContent = enabled ? "🎵" : "🔇";
    btn.classList.toggle("off", !enabled);
    btn.title = enabled ? "关闭背景音乐" : "播放背景音乐";
    btn.setAttribute("aria-label", btn.title);
  }

  function injectStyle() {
    var css =
      ".bgm-fab{position:fixed;right:18px;top:16px;z-index:90;width:42px;height:42px;" +
      "border-radius:50%;border:1.5px solid rgba(255,224,160,.55);" +
      "background:rgba(74,48,16,.52);color:#ffe9bd;font-size:18px;line-height:1;" +
      "cursor:pointer;backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);" +
      "box-shadow:0 6px 16px rgba(0,0,0,.32);transition:transform .15s,background .15s,opacity .15s;}" +
      ".bgm-fab:hover{transform:translateY(-2px);background:rgba(120,78,22,.7);}" +
      ".bgm-fab:active{transform:translateY(0);}" +
      ".bgm-fab.off{opacity:.6;}";
    var st = document.createElement("style");
    st.textContent = css;
    document.head.appendChild(st);
  }

  function init() {
    injectStyle();
    btn = document.createElement("button");
    btn.type = "button";
    btn.className = "bgm-fab";
    // 阻止按钮上的首次按下冒泡成“开始播放”手势，避免与关闭动作打架
    btn.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      enabled = !enabled;
      try { localStorage.setItem(KEY, enabled ? "1" : "0"); } catch (err) {}
      renderBtn();
      if (enabled) {
        startAll();
      } else {
        stopAll();
      }
    });
    document.body.appendChild(btn);
    renderBtn();

    // 浏览器自动播放策略：首次交互后启动（仅当偏好为开）
    function gesture() {
      if (enabled && !started) startAll();
      else if (enabled && mode === "file" && fileAudio && fileAudio.paused) {
        fileAudio.play().catch(function () {});
      }
    }
    window.addEventListener("pointerdown", gesture);
    window.addEventListener("keydown", gesture);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
