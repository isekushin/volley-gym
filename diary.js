// Дневник тренировок: записи привязаны к дате и событию (зал, тренировка команды, игра).
// Данные хранятся в localStorage этого браузера; есть копия в JSON-файл. Голос: Web Speech API (ru-RU).
var Diary = (function () {
  "use strict";
  var KEY = "ddx-vb-diary-v1", META = "ddx-vb-diary-meta-v1";
  var MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
  var MON = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
  var DOW = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
  var KINDS = { gym: "Зал", team: "Тренировка команды", game: "Игра", other: "Другое" };
  var KCOL = { gym: "#14B87A", team: "#12D8D8", game: "#FF7D20", other: "#A3BABE" };
  var FEEL = [
    { k: "mood", n: "Самочувствие", min: 1, max: 10, hint: "1 плохо · 10 отлично" },
    { k: "energy", n: "Энергия", min: 1, max: 10, hint: "1 нет сил · 10 полон сил" },
    { k: "sleep", n: "Сон перед тренировкой", min: 1, max: 10, hint: "1 не спал · 10 выспался" },
    { k: "pain", n: "Боль или дискомфорт", min: 0, max: 10, hint: "0 нет · 10 сильная" },
    { k: "rpe", n: "Тяжесть тренировки", min: 1, max: 10, hint: "1 легко · 10 на пределе" }
  ];
  var FCOL = { mood: "#14B87A", energy: "#12D8D8", sleep: "#A3BABE", pain: "#FF7D20", rpe: "#E8D44D" };

  var hooks = { rerender: function () {}, goTab: function () {} };
  var db = load(), meta = loadMeta();
  var S = {
    view: "cal", month: "", sel: "", draft: null, showEx: false, parsed: null, delAsk: false, clrAsk: false,
    progEx: "", progMet: "", well: { mood: 1, energy: 1 }, imp: null, msg: ""
  };

  // ---------- хранилище ----------
  function load() {
    try { var o = JSON.parse(localStorage.getItem(KEY)); if (o && o.entries) return o; } catch (e) {}
    return { entries: {} };
  }
  function loadMeta() {
    try { var o = JSON.parse(localStorage.getItem(META)); if (o) return o; } catch (e) {}
    return { changed: 0, lastExport: 0 };
  }
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); localStorage.setItem(META, JSON.stringify(meta)); } catch (e) { S.msg = "Не удалось сохранить: память браузера недоступна или заполнена."; }
  }
  function touch() { meta.changed = Date.now(); persist(); }
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}

  // ---------- утилиты ----------
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function uid() { return "e" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function nowMsk() { return new Date(Date.now() + 3 * 3600000); }
  function today() { return nowMsk().toISOString().slice(0, 10); }
  function dayMs(d) { var p = d.split("-").map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); }
  function dowOf(d) { return new Date(dayMs(d)).getUTCDay(); }
  function dayLabel(d) { var dt = new Date(dayMs(d)); return DOW[dt.getUTCDay()] + " " + dt.getUTCDate() + " " + MON[dt.getUTCMonth()]; }
  function shortDate(d) { var dt = new Date(dayMs(d)); return dt.getUTCDate() + " " + MON[dt.getUTCMonth()]; }
  function num(x) { var n = parseFloat(String(x == null ? "" : x).replace(",", ".")); return isFinite(n) ? n : 0; }
  function fnum(n) { return (Math.round(n * 100) / 100).toString().replace(".", ","); }
  function findW(id) { for (var i = 0; i < WORKOUTS.length; i++) if (WORKOUTS[i].id === id) return WORKOUTS[i]; return null; }
  function entries() { return Object.keys(db.entries).map(function (k) { return db.entries[k]; }); }
  function byDate() { return entries().sort(function (a, b) { return a.date === b.date ? a.created - b.created : (a.date < b.date ? -1 : 1); }); }
  function supportsVoice() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); }

  // ---------- события дня ----------
  function eventsFor(d) {
    // события берутся из закрытого Google-календаря (cal.js); в файлах сайта расписания нет
    return Cal.forDate(d).map(function (x) {
      var time = x.start ? x.start + (x.end ? "–" + x.end : "") : "весь день";
      return { kind: x.kind, ref: x.ref || "", evId: x.id, title: x.kind === "gym" ? "Зал: " + x.title : x.title, time: time, place: (x.tour ? x.tour + " · " : "") + x.place, snap: { title: x.title, place: x.place, tour: x.tour || "" } };
    });
  }
  // Новые записи привязаны к id события Google (evId). Старые (без evId) ищутся по дате, типу и ref, как раньше.
  function entriesAt(d, kind, ref, evId) {
    return entries().filter(function (e) {
      if (e.date !== d || e.kind !== kind) return false;
      if (e.evId) return !!evId && e.evId === evId;
      return (e.ref || "") === (ref || "");
    }).sort(function (a, b) { return a.created - b.created; });
  }
  function hasEntry(d, kind, ref, evId) { return entriesAt(d, kind, ref, evId).length > 0; }
  function entryTitle(e) {
    if (e.kind === "gym") { var w = findW(e.ref); return "Зал" + (w ? ": " + w.title : (e.title ? ": " + e.title : "")); }
    if (e.kind === "team") return "Тренировка команды";
    if (e.kind === "game") { var g = gameOf(e); return g ? g.title : (e.title || "Игра"); }
    return e.title || "Запись";
  }
  function gameOf(e) {
    var x = e.evId ? Cal.byId(e.evId) : null;
    if (!x) Cal.forDate(e.date).forEach(function (c) { if (!x && c.kind === "game" && c.ref === e.ref) x = c; });
    if (x) return { title: x.title, tour: x.tour };
    return e.snap && e.snap.title ? { title: e.snap.title, tour: e.snap.tour } : null;
  }

  // ---------- модель записи ----------
  function blank(date, kind, ref, evId, snap) {
    var e = { id: uid(), date: date, kind: kind, ref: ref || "", title: "", feel: { mood: null, energy: null, sleep: null, pain: null, rpe: null }, bw: "", process: "", notes: "", ex: [], created: Date.now(), updated: Date.now() };
    if (evId) { e.evId = evId; e.snap = snap || null; }
    if (kind === "gym" && ref) e.ex = prefill(ref);
    return e;
  }
  function lead(s) { var m = /^\s*(\d+)/.exec(String(s || "")); return m ? m[1] : ""; }
  function prefill(wid) {
    var w = findW(wid), out = [];
    if (!w) return out;
    w.blocks.forEach(function (b) {
      if (b.kind !== "main") return;
      b.items.forEach(function (item) {
        var sets = []; for (var i = 0; i < item.sets; i++) sets.push({ r: "", w: "" });
        out.push({ k: item.id, name: LIB[item.id].n, plan: item.sets + " × " + item.rep, pr: lead(item.rep), sets: sets });
      });
    });
    return out;
  }
  function hasContent(e) {
    if ((e.process || "").trim() || (e.notes || "").trim() || String(e.bw || "").trim()) return true;
    for (var k in e.feel) if (e.feel[k] !== null && e.feel[k] !== undefined) return true;
    return e.ex.some(function (x) { return x.sets.some(function (s) { return String(s.r).trim() || String(s.w).trim(); }); });
  }
  function commit() {
    var e = S.draft; if (!e) return;
    e.updated = Date.now();
    if (hasContent(e) || db.entries[e.id]) db.entries[e.id] = e;
    touch();
  }
  function leaveEditor() {
    var e = S.draft;
    if (e && !hasContent(e) && db.entries[e.id]) { delete db.entries[e.id]; touch(); }
    S.draft = null; S.view = "cal"; S.delAsk = false; S.parsed = null; S.showEx = false; stopVoice();
    if (e) { S.sel = e.date; S.month = e.date.slice(0, 7); }
  }
  function openEvent(d, kind, ref, evId) {
    var ex = entriesAt(d, kind, ref, evId), cx = evId ? Cal.byId(evId) : null;
    S.draft = ex.length ? ex[0] : blank(d, kind, ref, evId, cx ? { title: cx.title, place: cx.place, tour: cx.tour || "" } : null);
    S.view = "edit"; S.parsed = null; S.delAsk = false; S.showEx = false;
    S.month = d.slice(0, 7); S.sel = d;
  }

  // ---------- упражнения: ключи, формат, история ----------
  function normName(s) { return String(s || "").toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim(); }
  function keyForName(name) {
    var n = normName(name);
    for (var id in LIB) if (normName(LIB[id].n) === n) return id;
    return "c:" + n;
  }
  function fmtSets(sets) {
    var g = [], last = null;
    sets.forEach(function (s) {
      var r = String(s.r).trim(), w = String(s.w).trim();
      if (!r && !w) return;
      var t = (r || "?") + (num(w) > 0 ? " × " + fnum(num(w)) : "");
      if (last && last.t === t) last.n++; else { last = { t: t, n: 1 }; g.push(last); }
    });
    return g.map(function (x) { return x.n + " по " + x.t; }).join(", ");
  }
  function fmtSetsKg(sets) {
    var t = fmtSets(sets), any = sets.some(function (s) { return num(s.w) > 0; });
    return t + (any ? " кг" : "");
  }
  function exStats(sets) {
    var maxW = 0, vol = 0, reps = 0, maxR = 0;
    sets.forEach(function (s) {
      var r = num(s.r), w = num(s.w);
      if (r <= 0 && w <= 0) return;
      reps += r; if (r > maxR) maxR = r; if (w > maxW) maxW = w;
      vol += w > 0 ? r * w : 0;
    });
    return { w: maxW, v: vol, r: reps, maxR: maxR };
  }
  function lastFor(k, date, selfId) {
    var list = byDate().filter(function (e) { return e.id !== selfId && e.date <= date; }).reverse();
    for (var i = 0; i < list.length; i++) {
      for (var j = 0; j < list[i].ex.length; j++) {
        var x = list[i].ex[j];
        if (x.k === k && x.sets.some(function (s) { return String(s.r).trim() || String(s.w).trim(); })) return { date: list[i].date, ex: x };
      }
    }
    return null;
  }
  function allExercises() {
    var map = {};
    byDate().forEach(function (e) {
      e.ex.forEach(function (x) {
        if (!x.sets.some(function (s) { return String(s.r).trim() || String(s.w).trim(); })) return;
        var m = map[x.k] || (map[x.k] = { k: x.k, name: x.name, rows: [] });
        m.rows.push({ id: e.id, date: e.date, sets: x.sets, st: exStats(x.sets) });
      });
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.rows.length - a.rows.length || (a.name < b.name ? -1 : 1); });
  }

  // ---------- разбор надиктованного: «присед 3 по 8 по 60» ----------
  var NW = { ноль: 0, один: 1, одна: 1, одну: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9, десять: 10, одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14, пятнадцать: 15, шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19, двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60, семьдесят: 70, восемьдесят: 80, девяносто: 90, сто: 100, двести: 200, триста: 300, четыреста: 400, пятьсот: 500 };
  function wordsToDigits(s) {
    var t = s.split(/\s+/), out = [], i = 0;
    while (i < t.length) {
      if (NW.hasOwnProperty(t[i])) {
        var sum = NW[t[i]], prev = NW[t[i]]; i++;
        while (i < t.length && NW.hasOwnProperty(t[i])) {
          var v = NW[t[i]];
          if ((prev >= 100 && v < 100 && v > 0) || (prev >= 20 && prev < 100 && prev % 10 === 0 && v > 0 && v < 10)) { sum += v; prev = v; i++; } else break;
        }
        out.push(String(sum));
      } else { out.push(t[i]); i++; }
    }
    return out.join(" ");
  }
  var STOP = { со: 1, с: 1, на: 1, в: 1, и: 1, по: 1, потом: 1, затем: 1, дальше: 1, далее: 1, еще: 1, следующее: 1, упражнение: 1, упражнения: 1, подход: 1, подхода: 1, подходов: 1, раза: 1, раз: 1, повторов: 1 };
  function matchName(q, draftEx) {
    var qw = q.split(/\s+/).filter(function (w) { return w && !STOP[w]; });
    if (!qw.length) return null;
    function score(name) {
      var cw = normName(name).split(/[\s\-]+/), hit = 0;
      qw.forEach(function (w) {
        var st = w.slice(0, Math.min(w.length, 6));
        for (var i = 0; i < cw.length; i++) {
          if (w.length < 4 ? cw[i] === w : (cw[i].indexOf(st) === 0 || (w.length >= 6 && w.indexOf(cw[i].slice(0, 6)) === 0 && cw[i].length >= 5))) { hit++; break; }
        }
      });
      return hit === qw.length ? hit : 0;
    }
    var best = null;
    draftEx.forEach(function (x) { if (!best && score(x.name)) best = { k: x.k, name: x.name }; });
    if (best) return best;
    var bestLen = 1e9;
    for (var id in LIB) {
      if (id.indexOf("w_") === 0 || id.indexOf("c_") === 0) continue;
      var sc = score(LIB[id].n);
      if (sc && LIB[id].n.length < bestLen) { bestLen = LIB[id].n.length; best = { k: id, name: LIB[id].n }; }
    }
    return best;
  }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function parseSpeech(text, draftEx) {
    var s = normName(text);
    s = s.replace(/(\d)[.,](\d)/g, "$1§$2");
    s = s.replace(/[^а-яa-z0-9§\-×*]+/g, " ");
    s = s.replace(/§/g, ".").replace(/(\d)\s*(?:x|х|×|\*)\s*(?=\d)/g, "$1 по ");
    s = wordsToDigits(s).replace(/\s+/g, " ");
    var re = /([а-яa-z][а-яa-z\- ]*?)\s*(\d+)\s*(?:по|на|x|х|×|\*)\s*(\d+)(?:\s*(?:по|на|с|весом)\s*(\d+(?:\.\d+)?)|\s+(\d+(?:\.\d+)?)(?=\s*(?:кг|килограмм|кило)))?(?:\s*(?:кг|килограмма|килограммов|килограмм|кило))?/g;
    var res = [], m, used = 0;
    while ((m = re.exec(s))) {
      var name = m[1].trim(), n = Math.min(parseInt(m[2], 10), 20), r = m[3], w = m[4] || m[5] || "";
      if (!name || !n) continue;
      var mt = matchName(name, draftEx), nm = mt ? mt.name : cap(name.replace(/^(?:потом|затем|дальше|далее|и|еще)\s+/, ""));
      var sets = []; for (var i = 0; i < n; i++) sets.push({ r: r, w: w.replace(".", ",") });
      res.push({ k: mt ? mt.k : keyForName(nm), name: nm, sets: sets, known: !!mt });
      used++;
    }
    return res;
  }

  // ---------- голос ----------
  var V = { rec: null, id: "", active: false, noSpeech: 0, interim: "" };
  var isAndroid = /android/i.test(navigator.userAgent || "");
  function voiceBar(text, show) {
    var b = document.getElementById("voicebar"); if (!b) return;
    if (!show) { b.innerHTML = ""; b.className = ""; return; }
    b.className = "on";
    b.innerHTML = '<div class="wrap"><div class="vrow"><span class="rec"></span><div class="vtxt">' + (text ? esc(text) : "Слушаю… говори") + '</div><button class="tbtn fill" data-dact="mic" data-t="' + esc(V.id) + '">Стоп</button></div></div>';
  }
  function setMicButtons() {
    var list = document.querySelectorAll("[data-dact=mic]");
    for (var i = 0; i < list.length; i++) {
      if (list[i].closest && list[i].closest("#voicebar")) continue;
      list[i].classList.toggle("on", V.active && list[i].getAttribute("data-t") === V.id);
    }
  }
  function appendTo(el, txt) {
    txt = txt.trim(); if (!txt) return;
    var v = el.value;
    if (v && !/\s$/.test(v)) v += " ";
    if (!v || /[.!?]\s$/.test(v)) txt = cap(txt);
    el.value = v + txt;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    if (el.scrollTop !== undefined && el.tagName === "TEXTAREA") el.scrollTop = el.scrollHeight;
  }
  function startVoice(id) {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    stopVoice();
    var rec = new SR();
    rec.lang = "ru-RU"; rec.interimResults = true; rec.maxAlternatives = 1;
    rec.continuous = !isAndroid; // на Android Chrome непрерывный режим дублирует текст: там перезапускаем сессию сами
    V.rec = rec; V.id = id; V.active = true; V.noSpeech = 0; V.interim = "";
    rec.onresult = function (ev) {
      var el = document.getElementById(V.id);
      if (!el) { stopVoice(); return; }
      var interim = "";
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var r = ev.results[i];
        if (r.isFinal) { appendTo(el, r[0].transcript); V.noSpeech = 0; } else interim += r[0].transcript;
      }
      V.interim = interim; voiceBar(interim, true);
    };
    rec.onerror = function (ev) {
      var er = ev.error;
      if (er === "not-allowed" || er === "service-not-allowed") { S.msg = "Нет доступа к микрофону. Разреши его для сайта в настройках браузера (значок замка у адреса)."; stopVoice(true); }
      else if (er === "audio-capture") { S.msg = "Микрофон не найден или занят другим приложением."; stopVoice(true); }
      else if (er === "network") { S.msg = "Распознавание речи не работает без интернета (его делает браузер через сервер). Можно диктовать значком микрофона на клавиатуре."; stopVoice(true); }
      else if (er === "language-not-supported") { S.msg = "Браузер не поддерживает русский для распознавания."; stopVoice(true); }
      else if (er === "no-speech") { V.noSpeech++; }
    };
    rec.onend = function () {
      if (V.rec !== rec) return;
      if (V.active && V.noSpeech < 3) { setTimeout(function () { if (V.rec === rec && V.active) { try { rec.start(); } catch (e) { stopVoice(); } } }, 150); }
      else { if (V.active) S.msg = "Тишина — выключил микрофон."; stopVoice(true); }
    };
    try { rec.start(); } catch (e) { stopVoice(); return; }
    voiceBar("", true); setMicButtons();
  }
  function stopVoice(notify) {
    var rec = V.rec; V.rec = null; V.active = false; V.interim = "";
    if (rec) { try { rec.onend = null; rec.stop(); } catch (e) {} }
    voiceBar("", false); setMicButtons();
    if (notify) showMsg();
  }
  function showMsg() {
    var m = document.getElementById("dmsg");
    if (m) { m.textContent = S.msg; m.style.display = S.msg ? "block" : "none"; }
  }

  // ---------- графики (SVG без библиотек) ----------
  function chart(series, o) {
    o = o || {};
    var W = 340, H = o.h || 190, pl = 30, pr = 14, pt = 16, pb = 26;
    var pts = []; series.forEach(function (s) { s.pts.forEach(function (p) { pts.push(p); }); });
    if (!pts.length) return '<div class="dim small">Пока нет данных для графика.</div>';
    var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    pts.forEach(function (p) { var x = dayMs(p.d); if (x < x0) x0 = x; if (x > x1) x1 = x; if (p.v < y0) y0 = p.v; if (p.v > y1) y1 = p.v; });
    if (o.ymin !== undefined) { y0 = o.ymin; y1 = o.ymax; }
    else { var pad = (y1 - y0) * 0.15 || Math.max(1, y1 * 0.1); y0 = Math.max(0, y0 - pad); y1 = y1 + pad; if (y0 === y1) y1 = y0 + 1; }
    function X(d) { return x1 === x0 ? (pl + (W - pl - pr) / 2) : pl + (dayMs(d) - x0) / (x1 - x0) * (W - pl - pr); }
    function Y(v) { return pt + (1 - (v - y0) / (y1 - y0)) * (H - pt - pb); }
    var g = '<svg class="chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(o.label || "График") + '">';
    for (var i = 0; i <= 4; i++) {
      var v = y0 + (y1 - y0) * i / 4, y = Y(v);
      g += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y + '" y2="' + y + '" class="gl"/><text x="' + (pl - 4) + '" y="' + (y + 4) + '" class="ax" text-anchor="end">' + (y1 - y0 >= 5 ? Math.round(v) : fnum(Math.round(v * 10) / 10)) + "</text>";
    }
    var ds = []; pts.forEach(function (p) { if (ds.indexOf(p.d) < 0) ds.push(p.d); }); ds.sort();
    var lab = ds.length <= 4 ? ds : [ds[0], ds[Math.floor(ds.length / 2)], ds[ds.length - 1]];
    lab.forEach(function (d, i) { var a = lab.length === 1 ? "middle" : (i === 0 ? "start" : (i === lab.length - 1 ? "end" : "middle")); g += '<text x="' + X(d) + '" y="' + (H - 8) + '" class="ax" text-anchor="' + a + '">' + shortDate(d) + "</text>"; });
    var showVal = pts.length <= 14;
    series.forEach(function (s) {
      if (!s.pts.length) return;
      var d = s.pts.map(function (p, i) { return (i ? "L" : "M") + X(p.d).toFixed(1) + "," + Y(p.v).toFixed(1); }).join(" ");
      if (s.pts.length > 1) g += '<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="2.5" stroke-linejoin="round"/>';
      s.pts.forEach(function (p) {
        var cx = X(p.d).toFixed(1), cy = Y(p.v).toFixed(1);
        g += '<g data-dact="open" data-id="' + p.id + '" class="pt"><circle cx="' + cx + '" cy="' + cy + '" r="16" fill="transparent"/><circle cx="' + cx + '" cy="' + cy + '" r="4" fill="' + s.color + '"/>';
        if (showVal && series.length === 1) g += '<text x="' + cx + '" y="' + (cy - 8) + '" class="vl" text-anchor="middle">' + fnum(Math.round(p.v * 10) / 10) + "</text>";
        g += "</g>";
      });
    });
    return g + "</svg>";
  }

  // ---------- экран: календарь ----------
  function backupBanner() {
    var n = entries().length;
    if (!n) return "";
    var dirty = !meta.lastExport || meta.changed > meta.lastExport;
    if (!dirty) return '<div class="dbk ok"><span>✓ Копия сохранена ' + new Date(meta.lastExport + 3 * 3600000).toISOString().slice(0, 10).split("-").reverse().join(".") + '</span><button class="ghost" data-dact="view" data-v="copy">Копия</button></div>';
    return '<div class="dbk"><span><b>Данные только на этом устройстве.</b> ' + (meta.lastExport ? "После последней копии есть изменения." : "Копия ещё не сохранялась.") + '</span><button class="ghost pri" data-dact="export">Скачать копию</button></div>';
  }
  function subnav() {
    function b(v, t) { return '<button class="chipb' + (S.view === v ? " on" : "") + '" data-dact="view" data-v="' + v + '">' + t + "</button>"; }
    return '<div class="subnav">' + b("cal", "Записи") + b("prog", "Прогресс") + b("copy", "Копия") + "</div>";
  }
  function summary(e) {
    var p = [], f = e.feel || {};
    if (f.mood != null) p.push("самочувствие " + f.mood + "/10");
    var n = e.ex.filter(function (x) { return x.sets.some(function (s) { return String(s.r).trim() || String(s.w).trim(); }); }).length;
    if (n) p.push(n + " упр.");
    if ((e.process || "").trim() || (e.notes || "").trim()) p.push("есть заметки");
    return p.join(" · ") || "пустая запись";
  }
  function renderCal() {
    var t = today();
    if (!S.month) S.month = t.slice(0, 7);
    if (!S.sel) S.sel = t;
    var ym = S.month.split("-").map(Number), first = Date.UTC(ym[0], ym[1] - 1, 1);
    var lead0 = (new Date(first).getUTCDay() + 6) % 7, dim = new Date(Date.UTC(ym[0], ym[1], 0)).getUTCDate();
    var h = '<h2>Дневник тренировок</h2>' + backupBanner() + subnav() + Cal.html(true);
    h += '<div class="mnav"><button class="ghost" data-dact="mon" data-s="-1" aria-label="Предыдущий месяц">‹</button><div class="mt">' + MONTHS[ym[1] - 1] + " " + ym[0] + '</div><button class="ghost" data-dact="mon" data-s="1" aria-label="Следующий месяц">›</button></div>';
    h += '<div class="cgrid">';
    ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].forEach(function (d) { h += '<div class="ch">' + d + "</div>"; });
    for (var i = 0; i < lead0; i++) h += '<div class="cc empty"></div>';
    for (var d = 1; d <= dim; d++) {
      var ds = ym[0] + "-" + String(ym[1]).padStart(2, "0") + "-" + String(d).padStart(2, "0");
      var ev = eventsFor(ds), ents = entries().filter(function (e) { return e.date === ds; }), dots = "", linked = {};
      ev.forEach(function (x) {
        var es0 = entriesAt(ds, x.kind, x.ref, x.evId), has = es0.length > 0;
        es0.forEach(function (e) { linked[e.id] = 1; });
        dots += '<i class="dt' + (has ? " f" : "") + '" style="--c:' + KCOL[x.kind] + '"></i>';
      });
      ents.forEach(function (e) { if (!linked[e.id]) { dots += '<i class="dt f" style="--c:' + KCOL[e.kind] + '"></i>'; linked[e.id] = 1; } });
      h += '<button class="cc' + (ds === t ? " today" : "") + (ds === S.sel ? " sel" : "") + '" data-dact="day" data-d="' + ds + '" aria-label="' + dayLabel(ds) + (ents.length ? ", есть запись" : "") + '"><span class="n">' + d + '</span><span class="ds">' + dots + "</span>" + (ents.length ? '<span class="chk">✓</span>' : "") + "</button>";
    }
    h += "</div>";
    h += '<div class="dim tiny" style="margin:8px 0 14px"><i class="dt" style="--c:' + KCOL.gym + '"></i> зал &nbsp; <i class="dt" style="--c:' + KCOL.team + '"></i> тренировка команды &nbsp; <i class="dt" style="--c:' + KCOL.game + '"></i> игра &nbsp; Пустой кружок: события пока без записи, закрашенный и ✓: запись есть.</div>';
    // выбранный день
    var ev2 = eventsFor(S.sel), ents2 = entries().filter(function (e) { return e.date === S.sel; }).sort(function (a, b) { return a.created - b.created; });
    h += '<div class="wk" style="margin-top:6px">' + dayLabel(S.sel) + (S.sel === t ? " · сегодня" : "") + "</div>";
    var shown = {};
    ev2.forEach(function (x) {
      var es = entriesAt(S.sel, x.kind, x.ref, x.evId);
      es.forEach(function (e) { shown[e.id] = 1; });
      h += '<div class="dcard" style="--c:' + KCOL[x.kind] + '"><div class="row" style="gap:6px;margin-bottom:4px"><span class="kind" style="background:' + KCOL[x.kind] + ';color:#062022">' + KINDS[x.kind].toUpperCase() + '</span><span class="dim small">' + x.time + '</span></div>' +
        '<div style="font-weight:800;font-size:18px;line-height:1.25">' + esc(x.title) + '</div><div class="dim small">' + esc(x.place) + "</div>";
      if (es.length) es.forEach(function (e) { h += '<button class="ghost full okb" data-dact="open" data-id="' + e.id + '">✓ Запись: ' + esc(summary(e)) + " · открыть</button>"; });
      else h += '<button class="ghost pri full" style="margin-top:8px" data-dact="ev" data-d="' + S.sel + '" data-kind="' + x.kind + '" data-ref="' + esc(x.ref) + '" data-evid="' + esc(x.evId || "") + '">Записать результаты</button>';
      h += "</div>";
    });
    ents2.forEach(function (e) {
      if (shown[e.id]) return;
      h += '<div class="dcard" style="--c:' + KCOL[e.kind] + '"><div class="row" style="gap:6px;margin-bottom:4px"><span class="kind" style="background:' + KCOL[e.kind] + ';color:#062022">' + KINDS[e.kind].toUpperCase() + '</span></div><div style="font-weight:800;font-size:18px">' + esc(entryTitle(e)) + '</div><button class="ghost full okb" data-dact="open" data-id="' + e.id + '">✓ Запись: ' + esc(summary(e)) + " · открыть</button></div>";
    });
    h += '<div class="dim small" style="margin:10px 0 6px">Добавить запись на этот день:</div><div class="row">' +
      ["gym", "team", "game", "other"].map(function (k) { return '<button class="ghost" data-dact="new" data-d="' + S.sel + '" data-kind="' + k + '">+ ' + KINDS[k] + "</button>"; }).join("") + "</div>";
    // последние записи
    var recent = byDate().slice().reverse().slice(0, 8);
    if (recent.length) {
      h += '<h2 class="s">Последние записи</h2>';
      recent.forEach(function (e) {
        h += '<button class="sess" style="border-left-color:' + KCOL[e.kind] + '" data-dact="open" data-id="' + e.id + '"><div style="min-width:76px;font-weight:900;font-size:18px;line-height:1.2">' + dayLabel(e.date) + '</div><div style="flex:1"><div style="font-weight:800">' + esc(entryTitle(e)) + '</div><div class="dim small">' + esc(summary(e)) + "</div></div></button>";
      });
    } else {
      h += '<div class="note" style="margin-top:18px"><b>Как пользоваться</b>Нажми на день в календаре, выбери тренировку и запиши подходы, вес, самочувствие. Можно диктовать голосом: кнопка 🎤 у текстовых полей. Прогресс по упражнениям и самочувствию появится на вкладке «Прогресс».</div>';
    }
    return h;
  }

  // ---------- экран: редактор ----------
  function mic(id, label) {
    if (!supportsVoice()) return "";
    return '<button type="button" class="mic' + (V.active && V.id === id ? " on" : "") + '" data-dact="mic" data-t="' + id + '" aria-label="Диктовать: ' + esc(label || "") + '">🎤</button>';
  }
  function sliderHtml(e, f) {
    var v = e.feel[f.k], set = v !== null && v !== undefined;
    return '<div class="sl"><div class="row" style="justify-content:space-between;gap:6px"><b>' + f.n + '</b><span class="slv" id="slv-' + f.k + '">' + (set ? v + " / 10" : "не указано") + (set ? "" : "") + '</span></div>' +
      '<div class="row" style="flex-wrap:nowrap;gap:6px"><input type="range" class="' + (set ? "" : "unset") + '" min="' + f.min + '" max="' + f.max + '" step="1" value="' + (set ? v : Math.round((f.min + f.max) / 2)) + '" data-f="feel" data-k="' + f.k + '" aria-label="' + f.n + '"><button class="ghost clr" data-dact="clr" data-k="' + f.k + '" aria-label="Сбросить" ' + (set ? "" : "disabled") + '>×</button></div><div class="dim tiny">' + f.hint + "</div></div>";
  }
  function exHtml(e, i) {
    var x = e.ex[i], last = lastFor(x.k, e.date, e.id);
    var h = '<div class="dex"><div class="row" style="justify-content:space-between;flex-wrap:nowrap;gap:8px"><div style="font-weight:800;font-size:18px;line-height:1.25">' + esc(x.name) + '</div><button class="ghost sm" data-dact="exdel" data-i="' + i + '" aria-label="Убрать упражнение">✕</button></div>';
    h += '<div class="dim small" style="margin:2px 0 8px">' + (x.plan ? "План: " + esc(x.plan) + (last ? " · " : "") : "") + (last ? "в прошлый раз (" + shortDate(last.date) + "): " + esc(fmtSetsKg(last.ex.sets)) : (x.plan ? "" : "ранее не записывал")) + "</div>";
    var wph = "кг", rph = x.pr || "повт.";
    if (last) { var lw = 0; last.ex.sets.forEach(function (s) { if (num(s.w) > lw) lw = num(s.w); }); if (lw > 0) wph = fnum(lw); }
    x.sets.forEach(function (s, j) {
      h += '<div class="srow"><span class="sn">' + (j + 1) + '</span><input class="num" inputmode="numeric" pattern="[0-9]*" placeholder="' + esc(rph) + '" value="' + esc(s.r) + '" data-f="set" data-i="' + i + '" data-j="' + j + '" data-p="r" aria-label="Повторы, подход ' + (j + 1) + '"><span class="sx">×</span><input class="num" inputmode="decimal" placeholder="' + esc(wph) + '" value="' + esc(s.w) + '" data-f="set" data-i="' + i + '" data-j="' + j + '" data-p="w" aria-label="Вес, кг, подход ' + (j + 1) + '"><span class="dim small">кг</span><button class="ghost sm" data-dact="setdel" data-i="' + i + '" data-j="' + j + '" aria-label="Убрать подход">−</button></div>';
    });
    h += '<div class="row" style="margin-top:6px"><button class="ghost" data-dact="setadd" data-i="' + i + '">+ подход</button>' + (x.sets.length ? '<button class="ghost" data-dact="setcopy" data-i="' + i + '">Копия последнего</button>' : "") + "</div></div>";
    return h;
  }
  function renderEdit() {
    var e = S.draft, h = "";
    h += '<button class="ghost" style="margin:14px 0 10px" data-dact="back">← К календарю</button>';
    h += '<div class="tag" style="--ac:' + KCOL[e.kind] + '">' + esc(KINDS[e.kind]) + '</div><div class="wtitle">' + esc(entryTitle(e)) + "</div>";
    h += '<div class="dim" style="margin:4px 0 6px">' + dayLabel(e.date) + "</div>" + (e.kind === "gym" && findW(e.ref) ? '<button class="ghost" style="margin:4px 0 6px" data-act="openw" data-id="' + e.ref + '">Открыть тренировку →</button>' : "");
    h += '<div class="savednote" id="savednote">Запись сохраняется автоматически на этом устройстве.</div>';
    h += '<div id="dmsg" class="note" style="' + (S.msg ? "" : "display:none") + '">' + esc(S.msg) + "</div>";
    if (!supportsVoice()) h += '<div class="dim tiny" style="margin:6px 0">Голосовой ввод в этом браузере недоступен: открой сайт в Chrome (Android, Windows) или Edge. Пока можно диктовать значком микрофона на клавиатуре телефона.</div>';
    // привязка
    h += '<h2 class="s">Привязка</h2><div class="row" style="margin-bottom:8px">' + ["gym", "team", "game", "other"].map(function (k) { return '<button class="chipb' + (e.kind === k ? " on" : "") + '" data-dact="kind" data-kind="' + k + '">' + KINDS[k] + "</button>"; }).join("") + "</div>";
    h += '<label class="fl">Дата<input type="date" class="txt" value="' + e.date + '" data-f="date"></label>';
    if (e.kind === "gym") {
      h += '<label class="fl">Тренировка по программе<select class="txt" data-f="wid"><option value="">Без программы (своя)</option>' + WORKOUTS.map(function (w) { return '<option value="' + w.id + '"' + (w.id === e.ref ? " selected" : "") + ">" + esc(w.title) + "</option>"; }).join("") + "</select></label>";
      if (!e.ref) h += '<label class="fl">Название<input type="text" class="txt" value="' + esc(e.title) + '" data-f="title" placeholder="Например: кардио + растяжка"></label>';
    } else if (e.kind === "game") {
      var gs = Cal.forDate(e.date).filter(function (g) { return g.kind === "game"; });
      if (gs.length) h += '<label class="fl">Игра<select class="txt" data-f="gref"><option value="">Другая игра</option>' + gs.map(function (g) { var sel = e.evId ? e.evId === g.id : e.ref === g.ref; return '<option value="' + esc(g.id) + '"' + (sel ? " selected" : "") + ">" + esc(g.title + " (" + g.tour + ")") + "</option>"; }).join("") + "</select></label>";
      if (!e.ref) h += '<label class="fl">Название<input type="text" class="txt" value="' + esc(e.title) + '" data-f="title" placeholder="Команда 1 — Команда 2"></label>';
    } else if (e.kind === "other") {
      h += '<label class="fl">Название<input type="text" class="txt" value="' + esc(e.title) + '" data-f="title" placeholder="Например: ГТО, бег, растяжка"></label>';
    }
    // самочувствие
    h += '<h2 class="s">Самочувствие</h2>';
    FEEL.forEach(function (f) { h += sliderHtml(e, f); });
    h += '<label class="fl">Вес тела, кг (по желанию)<input class="txt" inputmode="decimal" value="' + esc(e.bw) + '" data-f="bw" placeholder="например 82,5"></label>';
    // упражнения
    var showEx = e.kind === "gym" || e.ex.length > 0 || S.showEx;
    h += '<h2 class="s">Упражнения и цифры</h2>';
    if (!showEx) {
      h += '<button class="ghost full" data-dact="showex">+ Записать упражнения и цифры</button>';
    } else {
      if (!e.ex.length) h += '<div class="dim small" style="margin-bottom:8px">' + (e.kind === "gym" && !e.ref ? "Выбери тренировку выше, и упражнения подставятся сами, или добавь свои ниже." : "Добавь упражнение ниже.") + "</div>";
      e.ex.forEach(function (x, i) { h += exHtml(e, i); });
      var names = []; for (var id in LIB) { if (id.indexOf("w_") === 0 || id.indexOf("c_") === 0) continue; names.push(LIB[id].n); }
      names.sort();
      h += '<datalist id="exlist">' + names.map(function (n) { return '<option value="' + esc(n) + '">'; }).join("") + "</datalist>";
      h += '<div class="fw"><input id="addname" class="txt" list="exlist" placeholder="Добавить упражнение: начни писать название" autocomplete="off"></div><button class="ghost full" style="margin-top:8px" data-dact="exadd">+ Добавить упражнение</button>';
      h += '<div class="quote t" style="margin-top:14px"><b>Быстрый ввод голосом или текстом</b><div class="dim small" style="margin:4px 0 8px">Скажи или напиши: «присед 3 по 8 по 60, жим 3 по 5 по 40». Формат: название, подходы, повторы, вес. Потом проверь результат и добавь.</div>' +
        '<div class="fw"><textarea id="qin" class="txt" rows="2" placeholder="присед 3 по 8 по 60" data-f="q">' + esc(S.parsed ? S.parsed.text : "") + "</textarea>" + mic("qin", "быстрый ввод") + '</div><button class="ghost full" style="margin-top:8px" data-dact="parse">Разобрать</button>';
      if (S.parsed) {
        if (!S.parsed.list.length) h += '<div class="dim small" style="margin-top:8px">Ничего не распознал. Нужен вид «название 3 по 8 по 60»: сначала упражнение, потом подходы, повторы и вес (вес можно не называть). Остальное можно ввести руками выше.</div>';
        else {
          h += '<div style="margin-top:10px">';
          S.parsed.list.forEach(function (x) { h += '<div class="pv"><b>' + esc(x.name) + "</b>" + (x.known ? "" : ' <span class="dim small">(новое упражнение)</span>') + '<div class="dim small">' + x.sets.length + " × " + esc(x.sets[0].r) + (x.sets[0].w ? " × " + esc(x.sets[0].w) + " кг" : " (без веса)") + "</div></div>"; });
          h += '<button class="ghost pri full" data-dact="parseadd">Добавить в запись</button></div>';
        }
      }
      h += "</div>";
    }
    // текст
    h += '<h2 class="s">Как прошла тренировка</h2><div class="fw"><textarea id="f-process" class="txt" rows="4" data-f="process" placeholder="Что делал, как шло, что получилось и что нет">' + esc(e.process) + "</textarea>" + mic("f-process", "как прошла тренировка") + "</div>";
    h += '<h2 class="s">Заметки</h2><div class="fw"><textarea id="f-notes" class="txt" rows="3" data-f="notes" placeholder="Самочувствие словами, боль, план на следующий раз">' + esc(e.notes) + "</textarea>" + mic("f-notes", "заметки") + "</div>";
    // низ
    h += '<div class="row" style="margin:18px 0 6px"><button class="ghost pri" data-dact="back">Готово</button>';
    if (db.entries[e.id]) h += S.delAsk ? '<button class="ghost warn" data-dact="del">Да, удалить запись</button><button class="ghost" data-dact="delno">Отмена</button>' : '<button class="ghost" data-dact="delask">Удалить запись</button>';
    h += "</div>";
    return h;
  }

  // ---------- экран: прогресс ----------
  function renderProg() {
    var h = '<h2>Дневник тренировок</h2>' + backupBanner() + subnav() + '<h2 class="s">Упражнения</h2>';
    var all = allExercises();
    if (!all.length) h += '<div class="dim" style="margin-bottom:8px">Когда запишешь вес и повторы хотя бы в одной тренировке, здесь появятся история и график по каждому упражнению.</div>';
    else {
      if (!S.progEx || !all.some(function (a) { return a.k === S.progEx; })) S.progEx = all[0].k;
      var cur = all.filter(function (a) { return a.k === S.progEx; })[0];
      h += '<select class="txt" data-f="progEx" aria-label="Упражнение">' + all.map(function (a) { return '<option value="' + esc(a.k) + '"' + (a.k === S.progEx ? " selected" : "") + ">" + esc(a.name) + " (" + a.rows.length + ")</option>"; }).join("") + "</select>";
      var hasW = cur.rows.some(function (r) { return r.st.w > 0; });
      var met = S.progMet || (hasW ? "w" : "r");
      if (met === "w" && !hasW) met = "r";
      var MET = [["w", "Макс. вес, кг"], ["v", "Объём, кг"], ["r", "Повторы, всего"]];
      h += '<div class="row" style="margin:10px 0">' + MET.filter(function (m) { return hasW || m[0] === "r"; }).map(function (m) { return '<button class="chipb' + (met === m[0] ? " on" : "") + '" data-dact="met" data-m="' + m[0] + '">' + m[1] + "</button>"; }).join("") + "</div>";
      var pts = cur.rows.map(function (r) { return { d: r.date, v: r.st[met], id: r.id }; });
      h += '<div class="cbox">' + chart([{ name: cur.name, color: "#12D8D8", pts: pts }], { label: "График: " + cur.name }) + "</div>";
      var best = Math.max.apply(null, pts.map(function (p) { return p.v; })), lastV = pts[pts.length - 1].v, firstV = pts[0].v;
      h += '<div class="stats"><div><span class="dim tiny">Рекорд</span><b>' + fnum(best) + '</b></div><div><span class="dim tiny">Последний</span><b>' + fnum(lastV) + '</b></div><div><span class="dim tiny">С первого раза</span><b style="color:' + (lastV - firstV >= 0 ? "#14B87A" : "#FF7D20") + '">' + (lastV - firstV >= 0 ? "+" : "") + fnum(Math.round((lastV - firstV) * 100) / 100) + "</b></div></div>";
      h += '<div class="tbl"><div class="tr th"><span>Дата</span><span>Подходы</span><span>Макс.</span><span>Объём</span></div>';
      cur.rows.slice().reverse().forEach(function (r) {
        h += '<button class="tr" data-dact="open" data-id="' + r.id + '"><span>' + shortDate(r.date) + "</span><span>" + esc(fmtSets(r.sets) || "—") + "</span><span>" + (r.st.w > 0 ? fnum(r.st.w) : "—") + "</span><span>" + (r.st.v > 0 ? fnum(r.st.v) : fnum(r.st.r) + " п.") + "</span></button>";
      });
      h += '</div><div class="dim tiny" style="margin-top:6px">Запись «3 по 8 × 60» значит 3 подхода по 8 повторов с весом 60 кг. Объём = повторы × вес. Нажми на строку, чтобы открыть запись.</div>';
    }
    // самочувствие
    h += '<h2 class="s">Самочувствие по датам</h2>';
    var es = byDate();
    var any = es.some(function (e) { for (var k in e.feel) if (e.feel[k] != null) return true; return false; });
    if (!any) h += '<div class="dim">Пока нет оценок самочувствия.</div>';
    else {
      h += '<div class="row" style="margin-bottom:10px">' + FEEL.map(function (f) { return '<button class="chipb' + (S.well[f.k] ? " on" : "") + '" style="' + (S.well[f.k] ? "border-color:" + FCOL[f.k] : "") + '" data-dact="wk" data-k="' + f.k + '"><i class="dt f" style="--c:' + FCOL[f.k] + '"></i> ' + f.n.split(" ")[0] + "</button>"; }).join("") + "</div>";
      var ser = FEEL.filter(function (f) { return S.well[f.k]; }).map(function (f) {
        return { name: f.n, color: FCOL[f.k], pts: es.filter(function (e) { return e.feel[f.k] != null; }).map(function (e) { return { d: e.date, v: e.feel[f.k], id: e.id }; }) };
      });
      h += '<div class="cbox">' + chart(ser, { ymin: 0, ymax: 10, label: "График самочувствия" }) + "</div>";
      var bws = es.filter(function (e) { return num(e.bw) > 0; }).map(function (e) { return { d: e.date, v: num(e.bw), id: e.id }; });
      if (bws.length) h += '<h2 class="s">Вес тела, кг</h2><div class="cbox">' + chart([{ name: "Вес", color: "#E8D44D", pts: bws }], { label: "График веса тела" }) + "</div>";
    }
    return h;
  }

  // ---------- экран: копия и перенос ----------
  function exportData() {
    return { app: "ddx-vb-diary", version: 1, exportedAt: new Date().toISOString(), entries: entries() };
  }
  function exportFile() {
    var json = JSON.stringify(exportData(), null, 1), name = "dnevnik-zal-" + today() + ".json";
    return { json: json, name: name };
  }
  function doExport() {
    var f = exportFile();
    var blob = new Blob([f.json], { type: "application/json" }), url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = f.name; document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1500);
    meta.lastExport = Date.now(); if (meta.changed > meta.lastExport) meta.changed = meta.lastExport; persist();
    S.msg = "Файл «" + f.name + "» скачан (папка «Загрузки»). Сохрани его: например, отправь себе в мессенджер или положи в облако.";
    hooks.rerender();
  }
  function doShare() {
    var f = exportFile();
    try {
      var file = new File([f.json], f.name, { type: "application/json" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: "Дневник тренировок" }).then(function () {
          meta.lastExport = Date.now(); persist(); S.msg = "Копия отправлена."; hooks.rerender();
        }).catch(function () {});
        return;
      }
    } catch (e) {}
    doExport();
  }
  function canShareFiles() {
    try { var f = new File(["{}"], "a.json", { type: "application/json" }); return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [f] })); } catch (e) { return false; }
  }
  function readImport(file) {
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var o = JSON.parse(fr.result);
        if (!o || o.app !== "ddx-vb-diary" || !Array.isArray(o.entries)) throw new Error("bad");
        var list = o.entries.filter(function (e) { return e && e.id && e.date && e.kind && Array.isArray(e.ex); });
        var nw = 0, upd = 0, same = 0;
        list.forEach(function (e) { var c = db.entries[e.id]; if (!c) nw++; else if ((e.updated || 0) > (c.updated || 0)) upd++; else same++; });
        S.imp = { list: list, nw: nw, upd: upd, same: same, name: file.name, at: o.exportedAt || "" };
        S.msg = "";
      } catch (e) { S.imp = null; S.msg = "Не получилось прочитать файл. Нужен файл копии, который скачан с этой страницы (dnevnik-zal-….json)."; }
      hooks.rerender();
    };
    fr.readAsText(file);
  }
  function applyImport(replace) {
    if (!S.imp) return;
    if (replace) db.entries = {};
    S.imp.list.forEach(function (e) { var c = db.entries[e.id]; if (!c || (e.updated || 0) > (c.updated || 0)) db.entries[e.id] = e; });
    touch();
    S.msg = (replace ? "Данные заменены" : "Данные объединены") + ": теперь записей " + entries().length + ".";
    S.imp = null; hooks.rerender();
  }
  function renderCopy() {
    var n = entries().length;
    var h = '<h2>Дневник тренировок</h2>' + subnav();
    if (S.msg) h += '<div class="note" id="dmsg">' + esc(S.msg) + "</div>";
    h += '<div class="note" style="border-left-color:' + C.tur + '"><b style="color:' + C.tur + '">Где лежат данные</b>Записи хранятся только в этом браузере на этом устройстве (без серверов и аккаунтов). Если очистить данные сайта или сменить телефон, записи пропадут. Поэтому время от времени скачивай копию.</div>';
    h += '<div class="calbox"><b style="font-size:19px">1. Сохранить копию</b><div class="dim small" style="margin:4px 0 10px">Записей сейчас: ' + n + ". " + (meta.lastExport ? "Последняя копия: " + new Date(meta.lastExport + 3 * 3600000).toISOString().replace("T", " ").slice(0, 16) + " (МСК)." : "Копия ещё не сохранялась.") + '</div><button class="ghost pri full" data-dact="export" ' + (n ? "" : "disabled") + '>Скачать файл копии</button>';
    if (canShareFiles()) h += '<button class="ghost full" style="margin-top:8px" data-dact="share" ' + (n ? "" : "disabled") + ">Отправить файлом (мессенджер, почта, диск)</button>";
    h += "</div>";
    h += '<div class="calbox"><b style="font-size:19px">2. Загрузить копию</b><div class="dim small" style="margin:4px 0 10px">Выбери файл, скачанный на другом устройстве. Сначала покажу, что в нём.</div><label class="ghost pri full filebtn">Выбрать файл копии<input type="file" id="impfile" accept=".json,application/json" data-f="impfile"></label>';
    if (S.imp) {
      h += '<div class="quote t" style="margin-top:12px"><b>' + esc(S.imp.name) + '</b><div class="small">Записей в файле: ' + S.imp.list.length + ". Новых: " + S.imp.nw + ", обновлённых: " + S.imp.upd + ", без изменений: " + S.imp.same + ".</div></div>" +
        '<button class="ghost pri full" data-dact="impmerge">Объединить с текущими (рекомендуется)</button><button class="ghost warn full" style="margin-top:8px" data-dact="impreplace">Заменить все записи содержимым файла</button><button class="ghost full" style="margin-top:8px" data-dact="impcancel">Отмена</button>';
    }
    h += "</div>";
    h += '<div class="calbox"><b style="font-size:19px">Как перенести с телефона на ноутбук</b><ol class="steps"><li>На телефоне: «Скачать файл копии» или «Отправить файлом».</li><li>Передай файл на ноутбук (мессенджер, почта, облако).</li><li>На ноутбуке открой эту страницу → «Копия» → «Выбрать файл копии» → «Объединить».</li></ol><div class="dim tiny">При объединении побеждает более свежая версия записи, ничего не дублируется.</div></div>';
    h += '<div class="calbox"><b style="font-size:19px">Удалить все записи</b>' + (S.clrAsk ? '<div class="dim small" style="margin:6px 0">Точно удалить все ' + n + " записей с этого устройства? Скачай копию заранее.</div><div class=\"row\"><button class=\"ghost warn\" data-dact=\"clrgo\">Да, удалить всё</button><button class=\"ghost\" data-dact=\"clrno\">Отмена</button></div>" : '<div style="margin-top:8px"><button class="ghost" data-dact="clrask" ' + (n ? "" : "disabled") + ">Удалить все записи…</button></div>") + "</div>";
    return h;
  }

  function html() {
    if (S.view === "edit" && S.draft) return renderEdit();
    if (S.view === "prog") return renderProg();
    if (S.view === "copy") return renderCopy();
    S.view = "cal";
    return renderCal();
  }

  // ---------- события ----------
  function rr(top) { hooks.rerender(top); }
  function keepScroll(fn) { var y = window.scrollY; fn(); hooks.rerender(false); window.scrollTo(0, y); }
  document.addEventListener("click", function (ev) {
    var t = ev.target.closest ? ev.target.closest("[data-dact]") : null;
    if (!t) return;
    var a = t.getAttribute("data-dact"), d = t.dataset, e = S.draft;
    if (a === "mic") { ev.preventDefault(); if (V.active && V.id === d.t) stopVoice(); else startVoice(d.t); return; }
    if (a === "ev") { openEvent(d.d, d.kind, d.ref, d.evid || ""); S.msg = ""; hooks.goTab(); return; }
    if (a === "view") { S.view = d.v; S.msg = ""; S.imp = null; S.clrAsk = false; rr(true); return; }
    if (a === "mon") { var p = S.month.split("-").map(Number), n = new Date(Date.UTC(p[0], p[1] - 1 + Number(d.s), 1)); S.month = n.toISOString().slice(0, 7); rr(false); return; }
    if (a === "day") { S.sel = d.d; keepScroll(function () {}); return; }
    if (a === "open") { var en = db.entries[d.id]; if (!en) return; if (S.view === "edit") leaveEditor(); S.draft = en; S.view = "edit"; S.msg = ""; S.parsed = null; S.delAsk = false; S.showEx = false; hooks.goTab(); return; }
    if (a === "new") { S.draft = blank(d.d, d.kind, ""); S.view = "edit"; S.msg = ""; S.parsed = null; S.showEx = false; rr(true); return; }
    if (a === "back") { leaveEditor(); S.msg = ""; rr(true); return; }
    if (a === "kind") { keepScroll(function () { e.kind = d.kind; e.ref = ""; delete e.evId; delete e.snap; if (d.kind === "gym") e.ex = e.ex.length ? e.ex : []; commit(); }); return; }
    if (a === "clr") { keepScroll(function () { e.feel[d.k] = null; commit(); }); return; }
    if (a === "showex") { keepScroll(function () { S.showEx = true; }); return; }
    if (a === "setadd") { keepScroll(function () { e.ex[+d.i].sets.push({ r: "", w: "" }); }); return; }
    if (a === "setcopy") { keepScroll(function () { var s = e.ex[+d.i].sets, l = s[s.length - 1]; s.push({ r: l.r, w: l.w }); commit(); }); return; }
    if (a === "setdel") { keepScroll(function () { e.ex[+d.i].sets.splice(+d.j, 1); commit(); }); return; }
    if (a === "exdel") { keepScroll(function () { e.ex.splice(+d.i, 1); commit(); }); return; }
    if (a === "exadd") {
      var inp = document.getElementById("addname"), nm = inp ? inp.value.trim() : "";
      if (!nm) { S.msg = "Впиши название упражнения."; showMsg(); return; }
      var k = keyForName(nm), nm2 = LIB[k] ? LIB[k].n : cap(nm);
      keepScroll(function () { e.ex.push({ k: k, name: nm2, plan: "", pr: "", sets: [{ r: "", w: "" }] }); S.msg = ""; });
      return;
    }
    if (a === "parse") {
      var q = document.getElementById("qin"), txt = q ? q.value : "";
      keepScroll(function () { S.parsed = { text: txt, list: parseSpeech(txt, e.ex) }; });
      return;
    }
    if (a === "parseadd") {
      keepScroll(function () {
        S.parsed.list.forEach(function (x) {
          var ex = null; e.ex.forEach(function (y) { if (!ex && y.k === x.k) ex = y; });
          if (ex) {
            var emp = ex.sets.filter(function (s) { return !String(s.r).trim() && !String(s.w).trim(); });
            if (emp.length === ex.sets.length) ex.sets = x.sets; else ex.sets = ex.sets.filter(function (s) { return String(s.r).trim() || String(s.w).trim(); }).concat(x.sets);
          } else e.ex.push({ k: x.k, name: x.name, plan: "", pr: "", sets: x.sets });
        });
        S.parsed = null; S.msg = ""; commit();
      });
      return;
    }
    if (a === "delask") { keepScroll(function () { S.delAsk = true; }); return; }
    if (a === "delno") { keepScroll(function () { S.delAsk = false; }); return; }
    if (a === "del") { delete db.entries[e.id]; touch(); var dd = e.date; S.draft = null; S.view = "cal"; S.sel = dd; S.month = dd.slice(0, 7); S.delAsk = false; rr(true); return; }
    if (a === "met") { S.progMet = d.m; keepScroll(function () {}); return; }
    if (a === "wk") { S.well[d.k] = S.well[d.k] ? 0 : 1; keepScroll(function () {}); return; }
    if (a === "export") { doExport(); return; }
    if (a === "share") { doShare(); return; }
    if (a === "impcancel") { S.imp = null; rr(false); return; }
    if (a === "impmerge") { applyImport(false); return; }
    if (a === "impreplace") { applyImport(true); return; }
    if (a === "clrask") { S.clrAsk = true; rr(false); return; }
    if (a === "clrno") { S.clrAsk = false; rr(false); return; }
    if (a === "clrgo") { db.entries = {}; touch(); S.clrAsk = false; S.msg = "Все записи удалены."; rr(false); return; }
  });

  document.addEventListener("input", function (ev) {
    var t = ev.target; if (!t || !t.getAttribute) return;
    var f = t.getAttribute("data-f"); if (!f) return;
    var e = S.draft;
    if (f === "feel" && e) {
      var k = t.getAttribute("data-k"); e.feel[k] = Number(t.value); t.classList.remove("unset");
      var lb = document.getElementById("slv-" + k); if (lb) lb.textContent = t.value + " / 10";
      var cb = t.parentNode.querySelector(".clr"); if (cb) cb.disabled = false;
      commit();
    } else if (f === "set" && e) {
      e.ex[+t.getAttribute("data-i")].sets[+t.getAttribute("data-j")][t.getAttribute("data-p")] = t.value; commit();
    } else if ((f === "process" || f === "notes" || f === "bw" || f === "title") && e) {
      e[f] = t.value; commit();
    }
  });
  document.addEventListener("change", function (ev) {
    var t = ev.target; if (!t || !t.getAttribute) return;
    var f = t.getAttribute("data-f"); if (!f) return;
    var e = S.draft;
    if (f === "date" && e) { if (t.value) { e.date = t.value; S.sel = t.value; S.month = t.value.slice(0, 7); if (e.evId) { delete e.evId; delete e.snap; if (e.kind === "game") e.ref = ""; } else if (e.kind === "game" && e.ref !== "g" + t.value) e.ref = ""; commit(); hooks.rerender(false); } }
    else if (f === "wid" && e) {
      var emptySets = !e.ex.some(function (x) { return x.sets.some(function (s) { return String(s.r).trim() || String(s.w).trim(); }); });
      e.ref = t.value;
      if (emptySets) e.ex = t.value ? prefill(t.value) : [];
      commit(); keepScroll(function () {});
    } else if (f === "gref" && e) { var gx = t.value ? Cal.byId(t.value) : null; e.ref = gx ? gx.ref : ""; if (gx) { e.evId = gx.id; e.snap = { title: gx.title, place: gx.place, tour: gx.tour || "" }; } else { delete e.evId; delete e.snap; } commit(); keepScroll(function () {}); }
    else if (f === "progEx") { S.progEx = t.value; S.progMet = ""; keepScroll(function () {}); }
    else if (f === "impfile" && t.files && t.files[0]) { readImport(t.files[0]); }
  });
  window.addEventListener("pagehide", function () { stopVoice(); });

  return {
    html: html,
    setHooks: function (h) { for (var k in h) hooks[k] = h[k]; },
    openEvent: function (d, kind, ref, evId) { openEvent(d, kind, ref, evId); S.msg = ""; },
    has: function (d, kind, ref, evId) { return hasEntry(d, kind, ref, evId); },
    view: function () { return S.view; },
    stop: stopVoice,
    _db: function () { return db; },
    _parse: function (t, ex) { return parseSpeech(t, ex || []); }
  };
})();
