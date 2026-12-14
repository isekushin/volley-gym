(function () {
  "use strict";
  var STORE = "ddx-vb-v1";
  var MON = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
  var DOW = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

  var state = { tab: "train", wid: "", open: {}, more: {}, vis: {}, confirm: false, running: false, left: 0, end: 0 };
  var done = loadDone();
  var timerId = null;

  function loadDone() {
    try { var raw = localStorage.getItem(STORE); if (raw) return JSON.parse(raw) || {}; } catch (e) {}
    return {};
  }
  function saveDone() { try { localStorage.setItem(STORE, JSON.stringify(done)); } catch (e) {} }

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function fmt(s) { return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
  function keyOf(w, b, i, s) { return w + ":" + b + ":" + i + ":" + s; }
  function find(id) { for (var i = 0; i < WORKOUTS.length; i++) if (WORKOUTS[i].id === id) return WORKOUTS[i]; return null; }
  function blockColor(blk, b) { return blk.kind === "main" ? (b % 2 === 1 ? C.tur : C.org) : C.em; }

  function countFor(w) {
    var total = 0, ok = 0;
    w.blocks.forEach(function (blk, b) {
      blk.items.forEach(function (item, i) {
        for (var s = 0; s < item.sets; s++) { total++; if (done[keyOf(w.id, b, i, s)]) ok++; }
      });
    });
    return { total: total, ok: ok };
  }

  // ---- таймер отдыха ----
  function startRest(sec) {
    state.end = Date.now() + sec * 1000;
    state.left = sec;
    state.running = true;
    if (!timerId) timerId = setInterval(tick, 250);
    renderTimer();
  }
  function tick() {
    var rem = Math.ceil((state.end - Date.now()) / 1000);
    if (rem <= 0) {
      state.left = 0; state.running = false;
      clearInterval(timerId); timerId = null;
      try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (e) {}
    } else {
      state.left = rem;
    }
    renderTimer();
  }
  function addRest(sec) { state.end += sec * 1000; state.left += sec; renderTimer(); }
  function stopRest() {
    state.running = false; state.left = 0;
    if (timerId) { clearInterval(timerId); timerId = null; }
    renderTimer();
  }
  function renderTimer() {
    var el = document.getElementById("timer");
    if (!el) return;
    if (state.running || state.left > 0) {
      el.innerHTML = '<div class="timer"><div class="wrap"><div class="l">ОТДЫХ</div><div class="v">' + fmt(state.left) +
        '</div><button class="tbtn" data-act="add">+30 с</button><button class="tbtn fill" data-act="stop">Стоп</button></div></div>';
    } else {
      el.innerHTML = "";
    }
  }

  // ---- вкладки ----
  function renderList() {
    var h = '<div class="note"><b>Перед стартом</b>Плио и тяжёлые ноги не ставь ближе 48 часов до игры, верх не ближе 24. Боль в колене или плече: останови подход. Подробнее на вкладке «Неделя».</div>';
    h += '<div class="dim" style="margin-bottom:12px">Каждая тренировка 90 минут: разминка 12, основа 70, заминка 8. Нажми на тренировку.</div><div class="grid">';
    WORKOUTS.forEach(function (w) {
      var c = countFor(w);
      h += '<button class="wcard" style="--ac:' + w.accent + '" data-act="openw" data-id="' + w.id + '">' +
        '<div class="tag">' + esc(w.tag) + '</div><div class="wt">' + esc(w.title) + '</div><div class="dim small">' + esc(w.sub) + '</div>' +
        '<div class="small" style="margin-top:8px;font-weight:700">90 мин' + (c.ok > 0 ? " · " + c.ok + "/" + c.total : "") + '</div></button>';
    });
    return h + "</div>";
  }


  // ---- картинки упражнения: фото-анимация и карта мышц ----
  var CREDIT = "https://github.com/yuhonas/free-exercise-db";
  function visBlock(id, k) {
    var m = (typeof MEDIA === "object" && MEDIA[id]) || null;
    if (!m) return "";
    var open = !!state.vis[k];
    var thumb = m.img
      ? '<img class="vt" src="assets/ex/' + m.img + '-t.webp" width="56" height="56" loading="lazy" decoding="async" alt="">'
      : '<span class="vt vm">' + BODY.mini(m.p, m.s) + '</span>';
    var h = '<button class="vbtn" data-act="vis" data-k="' + k + '" aria-expanded="' + open + '">' + thumb +
      '<span class="vtx"><b>' + (m.img ? "Как выполнять и какие мышцы" : "Какие мышцы работают") + '</b><span class="dim small">' +
      (m.img ? "Фото-анимация и карта мышц" : "Карта мышц, фото для этого упражнения нет") + '</span></span><span class="arr">' + (open ? "▲" : "▼") + '</span></button>';
    if (open) {
      h += '<div class="vpanel">';
      if (m.img) {
        h += '<div class="anim"><img class="f0" src="assets/ex/' + m.img + '-0.webp" loading="lazy" decoding="async" alt="Начало упражнения"><img class="f1" src="assets/ex/' + m.img + '-1.webp" loading="lazy" decoding="async" alt="Конец упражнения"></div>';
        h += '<div class="dim tiny" style="margin:6px 0 10px">Начало и конец движения.' + (m.note ? " " + esc(m.note) : "") + ' Фото: free-exercise-db.</div>';
      } else if (m.note) {
        h += '<div class="dim tiny" style="margin-bottom:8px">' + esc(m.note) + '</div>';
      }
      h += BODY.render(m.p, m.s);
      h += '</div>';
    }
    return h;
  }

  function renderWorkout(w) {
    var c = countFor(w), start = 0;
    var h = '<button class="ghost" style="margin:14px 0 10px" data-act="back">← Все тренировки</button>';
    h += '<div class="tag" style="--ac:' + w.accent + '">' + esc(w.tag) + '</div><div class="wtitle">' + esc(w.title) + '</div>';
    h += '<div class="dim" style="margin:4px 0 12px">' + esc(w.sub) + ' · 90 минут · отмечено ' + c.ok + ' из ' + c.total + '</div>';
    var dd = diaryDate(w.id);
    h += '<div style="margin-bottom:12px">' + diaryLink(dd.date, "gym", w.id, dd.evId) + '</div>';
    h += '<div class="bar">' + w.blocks.map(function (blk, b) { return '<div style="flex:' + blk.min + ';background:' + blockColor(blk, b) + '"></div>'; }).join("") + '</div>';
    h += '<div class="dim tiny" style="margin-bottom:14px">Зелёные: разминка и заминка. Цветные: основные блоки.</div>';
    h += '<div class="row" style="margin-bottom:14px"><span class="dim" style="font-weight:700">Отдых:</span>' +
      [45, 60, 90, 120, 180].map(function (s) { return '<button class="ghost" data-act="rest" data-s="' + s + '">' + fmt(s) + '</button>'; }).join("") + '</div>';

    w.blocks.forEach(function (blk, b) {
      var from = start; start += blk.min;
      var bKey = w.id + ":" + b, isOpen = !!state.open[bKey], bt = 0, bo = 0;
      blk.items.forEach(function (item, i) { for (var s = 0; s < item.sets; s++) { bt++; if (done[keyOf(w.id, b, i, s)]) bo++; } });
      h += '<div class="block"><button class="bhead" style="--bc:' + blockColor(blk, b) + '" data-act="blk" data-k="' + bKey + '">' +
        '<div class="f"><div class="bn">' + esc(blk.name) + '</div><div class="dim small">' + blk.min + ' мин · ' + from + '–' + (from + blk.min) + ' мин тренировки</div></div>' +
        '<div class="cnt' + (bo === bt ? " ok" : "") + '">' + bo + '/' + bt + '</div><div class="arr">' + (isOpen ? "▲" : "▼") + '</div></button>';
      if (isOpen) {
        h += '<div class="bbody">';
        if (blk.note) h += '<div class="dim" style="padding:4px 4px 10px">' + esc(blk.note) + '</div>';
        blk.items.forEach(function (item, i) {
          var ex = LIB[item.id], mKey = w.id + ":" + b + ":" + i, single = item.sets === 1, all = true;
          for (var s = 0; s < item.sets; s++) if (!done[keyOf(w.id, b, i, s)]) all = false;
          h += '<div class="ex' + (all ? " done" : "") + '" style="--ac:' + w.accent + '">';
          h += '<div class="wt">' + (all ? "✓ " : "") + esc(ex.n) + '</div><div class="dim small" style="margin-bottom:10px">' + esc(ex.en) + '</div>';
          h += '<div class="row" style="margin-bottom:10px"><span class="chip" style="background:' + w.accent + ';color:' + C.onTur + '">' + esc(single ? item.rep : item.sets + " × " + item.rep) + '</span>';
          if (item.rest > 0) h += '<span class="chip" style="background:' + C.line + ';color:' + C.text + '">отдых ' + fmt(item.rest) + '</span>';
          h += '</div><div style="margin-bottom:10px">' + esc(item.load || ex.load) + '</div><div class="sets">';
          if (single) {
            var on0 = !!done[keyOf(w.id, b, i, 0)];
            h += '<button class="set one' + (on0 ? " on" : "") + '" data-act="set" data-w="' + w.id + '" data-b="' + b + '" data-i="' + i + '" data-s="0">' + (on0 ? "Сделано ✓" : "Сделано") + '</button>';
          } else {
            for (var s2 = 0; s2 < item.sets; s2++) {
              h += '<button class="set' + (done[keyOf(w.id, b, i, s2)] ? " on" : "") + '" data-act="set" data-w="' + w.id + '" data-b="' + b + '" data-i="' + i + '" data-s="' + s2 + '">' + (s2 + 1) + '</button>';
            }
          }
          h += '</div><div class="cue">' + esc(ex.cue) + '</div>';
          h += visBlock(item.id, mKey);
          h += '<button class="ghost full" style="margin-top:8px" data-act="more" data-k="' + mKey + '">' + (state.more[mKey] ? "Скрыть ▲" : "Зачем и чем заменить ▼") + '</button>';
          if (state.more[mKey]) {
            h += '<div style="margin-top:10px"><div style="margin-bottom:8px"><b style="color:' + C.tur + '">Зачем: </b>' + esc(ex.why) + '</div>' +
              '<div><b style="color:' + C.org + '">Чем заменить: </b>' + esc(ex.alt) + '</div></div>';
          }
          h += '</div>';
        });
        h += '</div>';
      }
      h += '</div>';
    });

    h += '<div style="margin-top:16px">';
    if (state.confirm) {
      h += '<div class="row"><button class="ghost warn" data-act="reset" data-w="' + w.id + '">Да, сбросить отметки</button><button class="ghost" data-act="cancel">Отмена</button></div>';
    } else {
      h += '<button class="ghost" data-act="confirm">Сбросить отметки этой тренировки</button>';
    }
    return h + '</div>';
  }

  function renderWeek() {
    var h = '<h2>Неделя вокруг волейбола</h2><div class="dim" style="margin-bottom:12px">Тренировка у команды по средам, игры по вечерам в разные дни. Сдвигай зал так, чтобы выполнялись правила ниже.</div>';
    WEEK.forEach(function (r) {
      h += '<div class="day"><div class="d">' + esc(r.d) + '</div><div><div style="font-weight:800">' + esc(r.t) + '</div><div class="dim small">' + esc(r.n) + '</div></div></div>';
    });
    h += '<h2 class="s">Безопасность</h2>';
    SAFETY.forEach(function (s) { h += '<div class="quote">' + esc(s) + '</div>'; });
    return h;
  }

  // дата для записи: сегодняшняя сессия зала с этой тренировкой в календаре (если вошли в Google), иначе просто сегодня
  function diaryDate(wid) {
    var t = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10), best = { date: t, evId: "" };
    Cal.forDate(t).forEach(function (x) { if (x.kind === "gym" && x.workout === wid) best = { date: t, evId: x.id }; });
    return best;
  }
  function dayMs(d) { var p = d.split("-").map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); }
  function dayLabel(d) { var dt = new Date(dayMs(d)); return DOW[dt.getUTCDay()] + " " + dt.getUTCDate() + " " + MON[dt.getUTCMonth()]; }
  function weekLabel(d) {
    var ms = dayMs(d), wd = new Date(ms).getUTCDay();
    var a = new Date(ms - ((wd + 6) % 7) * 86400000), b = new Date(ms - ((wd + 6) % 7) * 86400000 + 6 * 86400000);
    return "Неделя " + a.getUTCDate() + (a.getUTCMonth() !== b.getUTCMonth() ? " " + MON[a.getUTCMonth()] : "") + "–" + b.getUTCDate() + " " + MON[b.getUTCMonth()];
  }


  // кнопка «записать результаты / открыть запись» под событием
  function diaryLink(date, kind, ref, evId) {
    var has = Diary.has(date, kind, ref, evId || "");
    return '<button class="dlink' + (has ? " has" : "") + '" data-dact="ev" data-d="' + date + '" data-kind="' + kind + '" data-ref="' + ref + '" data-evid="' + esc(evId || "") + '">' +
      (has ? "✓ Есть запись в дневнике · открыть" : "📝 Записать результаты в дневник") + '</button>';
  }

  var KLAB = { gym: ["ЗАЛ", C.em], team: ["ТРЕНИРОВКА", C.tur], game: ["ИГРА", C.org], other: ["СОБЫТИЕ", C.dim] };
  function renderCal() {
    var h = '<h2>Календарь занятий</h2>';
    h += '<div class="dim small">Игры, тренировки команды и зал из закрытого Google-календаря «' + esc(Cal.calendarName) + '». Время московское.</div>';
    h += Cal.html(false);
    var nowD = new Date(Date.now() + 3 * 3600000);
    var today = nowD.toISOString().slice(0, 10), hm = nowD.toISOString().slice(11, 16);
    var list = Cal.events().filter(function (x) { return x.date >= today; });
    if (list.length) {
      var nextIdx = -1;
      for (var n = 0; n < list.length; n++) if (list[n].date > today || !list[n].end || list[n].end >= hm) { nextIdx = n; break; }
      var last = "";
      list.forEach(function (x, i) {
        var wl = weekLabel(x.date);
        if (wl !== last) h += '<div class="wk">' + esc(wl) + '</div>';
        last = wl;
        var isNext = i === nextIdx, isToday = x.date === today, kl = KLAB[x.kind] || KLAB.other;
        var time = x.start ? x.start + (x.end ? '–' + x.end : '') : 'весь день';
        var inner = '<div style="min-width:76px"><div style="font-weight:900;font-size:18px;line-height:1.2">' + esc(dayLabel(x.date)) + '</div><div class="dim small">' + time + '</div></div>' +
          '<div style="flex:1"><div class="row" style="gap:6px;margin-bottom:4px"><span class="kind" style="background:' + kl[1] + ';color:' + C.onTur + '">' + kl[0] + '</span>' +
          (x.tour ? '<span class="kind" style="border:1px solid ' + kl[1] + ';color:' + kl[1] + '">' + esc(x.tour.toUpperCase()) + '</span>' : '') +
          (isToday ? '<span class="kind" style="background:' + C.text + ';color:' + C.bg + '">СЕГОДНЯ</span>' : '') +
          (isNext ? '<span class="kind" style="border:1px solid ' + C.org + ';color:' + C.org + '">СЛЕДУЮЩЕЕ</span>' : '') + '</div>' +
          '<div style="font-weight:800;font-size:18px;line-height:1.25">' + esc(x.kind === "gym" ? "Зал: " + x.title : x.title) + '</div><div class="dim small">' + esc(x.place) + '</div>' +
          (x.workout ? '<div style="color:' + C.em + ';font-weight:800;margin-top:4px">Открыть тренировку →</div>' : '') + '</div>';
        if (x.workout) h += '<button class="sess' + (isNext ? " next" : "") + '" data-act="openw" data-id="' + x.workout + '">' + inner + '</button>';
        else h += '<div class="sess' + (isNext ? " next" : "") + '">' + inner + '</div>';
        h += diaryLink(x.date, x.kind, x.ref || "", x.id);
      });
      h += '<div class="dim tiny" style="margin-top:14px">Зал расставлен по правилам со вкладки «Неделя»: ноги и плио не ближе 48 часов до игры, верх не ближе 24, без зала в дни игр.</div>';
    } else if (Cal.configured() && Cal.events().length) {
      h += '<div class="dim small" style="margin:12px 0">Ближайших событий в календаре нет.</div>';
    }
    if (Cal.configured()) {
      var cid = Cal.calId();
      if (cid) h += '<a class="ghost pri full" style="margin-top:12px" target="_blank" rel="noopener" href="https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(cid) + '">Открыть в Google Календаре</a>';
    }
    return h;
  }

  function renderInfo() {
    var h = '<h2>Что учтено</h2>';
    KEYS.forEach(function (s) { h += '<div class="quote t">' + esc(s) + '</div>'; });
    h += '<h2 class="s">Источники</h2>';
    SOURCES.forEach(function (s) {
      h += '<a class="src" href="' + esc(s.href) + '" target="_blank" rel="noopener noreferrer"><div style="font-weight:700">' + esc(s.t) + ' →</div><div class="dim small">' + esc(s.d) + '</div></a>';
    });
    h += '<h2 class="s">Иллюстрации</h2><div class="quote t">Фото упражнений взяты из открытой базы free-exercise-db (общественное достояние, лицензия Unlicense). Карты мышц нарисованы специально для этого сайта. Если для упражнения нет подходящего фото, показана только карта мышц; у ближайших аналогов под фото есть пометка.</div>';
    h += '<a class="src" href="' + CREDIT + '" target="_blank" rel="noopener noreferrer"><div style="font-weight:700">free-exercise-db: фото упражнений →</div><div class="dim small">Автор базы: Yuhonas, лицензия Unlicense</div></a>';
    h += '<div class="dim tiny" style="margin-top:14px">Цвета: бирюзовый и оранжевый взяты из логотипа DDX Fitness, изумрудный подобран рядом по описанию палитры на сайте агентства LINII. Сделано Grok Bot, 8 декабря.</div>';
    return h;
  }

  function tabBtn(id, label) { return '<button class="tab' + (state.tab === id ? " on" : "") + '" data-act="tab" data-id="' + id + '">' + label + '</button>'; }

  function render() {
    var body;
    if (state.tab === "train") { var w = find(state.wid); body = w ? renderWorkout(w) : renderList(); }
    else if (state.tab === "week") body = renderWeek();
    else if (state.tab === "cal") body = renderCal();
    else if (state.tab === "diary") body = Diary.html();
    else body = renderInfo();
    document.getElementById("app").innerHTML =
      '<div class="head"><div class="wrap"><div class="brand"><span class="o">DDX</span> <span class="t">FITNESS</span></div><div class="h1">Зал для волейболиста</div></div>' +
      '<div class="wrap tabs">' + tabBtn("train", "Тренировки") + tabBtn("week", "Неделя") + tabBtn("cal", "Календарь") + tabBtn("diary", "Дневник") + tabBtn("info", "Основа") + '</div></div>' +
      '<div id="timer"></div><div class="wrap">' + body + '</div>';
    renderTimer();
  }

  function openWorkout(id) {
    state.tab = "train"; state.wid = id; state.open = {}; state.open[id + ":0"] = true; state.more = {}; state.vis = {}; state.confirm = false;
    render(); window.scrollTo(0, 0);
  }

  document.addEventListener("click", function (e) {
    var t = e.target.closest ? e.target.closest("[data-act]") : null;
    if (!t) return;
    var a = t.getAttribute("data-act"), d = t.dataset;
    if (a === "tab") { Diary.stop(); state.tab = d.id; render(); window.scrollTo(0, 0); }
    else if (a === "openw") openWorkout(d.id);
    else if (a === "back") { state.wid = ""; render(); window.scrollTo(0, 0); }
    else if (a === "blk") { state.open[d.k] = !state.open[d.k]; render(); }
    else if (a === "more") { state.more[d.k] = !state.more[d.k]; render(); }
    else if (a === "vis") { var y0 = window.scrollY; state.vis[d.k] = !state.vis[d.k]; render(); window.scrollTo(0, y0); }
    else if (a === "rest") startRest(Number(d.s));
    else if (a === "add") addRest(30);
    else if (a === "stop") stopRest();
    else if (a === "confirm") { state.confirm = true; render(); }
    else if (a === "cancel") { state.confirm = false; render(); }
    else if (a === "reset") {
      Object.keys(done).forEach(function (k) { if (k.indexOf(d.w + ":") === 0) delete done[k]; });
      saveDone(); state.confirm = false; stopRest(); render();
    } else if (a === "set") {
      var w = find(d.w), b = Number(d.b), i = Number(d.i), s = Number(d.s);
      var k = keyOf(d.w, b, i, s), item = w.blocks[b].items[i], next = !done[k];
      if (next) done[k] = true; else delete done[k];
      saveDone();
      var y = window.scrollY;
      render(); window.scrollTo(0, y);
      if (next && item.rest > 0 && s < item.sets - 1) startRest(item.rest);
    }
  });

  Diary.setHooks({
    rerender: function (top) { var y = window.scrollY; render(); window.scrollTo(0, top === true ? 0 : y); },
    goTab: function () { state.tab = "diary"; state.wid = ""; render(); window.scrollTo(0, 0); }
  });
  Cal.onChange(function () {
    if (state.tab === "cal" || (state.tab === "diary" && Diary.view() === "cal")) { var y = window.scrollY; render(); window.scrollTo(0, y); }
  });
  render();
  Cal.init();
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }
})();
