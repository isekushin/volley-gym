// Расписание из закрытого Google-календаря «Волейбол». Вход через Google Identity Services (token client),
// чтение Calendar API v3 (только чтение). Расписания в файлах сайта нет: события живут в памяти и в localStorage этого браузера.
// Токен хранится только в sessionStorage (до закрытия вкладки). Client ID не секрет, он задаётся в config.js.
var Cal = (function () {
  "use strict";
  var CK = "ddx-vb-cal-v1", HK = "ddx-vb-cal-hint", TK = "ddx-vb-cal-tok";
  var SCOPE = "https://www.googleapis.com/auth/calendar.readonly";
  var API = "https://www.googleapis.com/calendar/v3";
  var CLIENT = (typeof GOOGLE_CLIENT_ID === "string") ? GOOGLE_CLIENT_ID.trim() : "";
  var CAL_NAME = (typeof CALENDAR_NAME === "string" && CALENDAR_NAME) ? CALENDAR_NAME : "Волейбол";
  var FALLBACK_ID = (typeof CALENDAR_ID === "string" && CALENDAR_ID && CALENDAR_ID !== "PENDING") ? CALENDAR_ID : "";
  var DAYS_BACK = 60, DAYS_FWD = 120;

  var cache = loadCache();               // { ts, calId, events: [] }
  var tok = loadTok();                   // { v, exp }
  var S = { loading: false, error: "", needSignIn: false, silent: false };
  var listeners = [], tc = null, pending = null, gisLoading = false;

  function loadCache() { try { var o = JSON.parse(localStorage.getItem(CK)); if (o && o.events) return o; } catch (e) {} return { ts: 0, calId: "", events: [] }; }
  function saveCache() { try { localStorage.setItem(CK, JSON.stringify(cache)); } catch (e) {} }
  function loadTok() { try { var o = JSON.parse(sessionStorage.getItem(TK)); if (o && o.v && o.exp > Date.now() + 60000) return o; } catch (e) {} return null; }
  function saveTok() { try { if (tok) sessionStorage.setItem(TK, JSON.stringify(tok)); else sessionStorage.removeItem(TK); } catch (e) {} }
  function tokOk() { return !!(tok && tok.exp > Date.now() + 60000); }
  function notify() { listeners.forEach(function (f) { try { f(); } catch (e) {} }); }
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

  // ---------- классификация ----------
  function norm(s) { return String(s || "").toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim(); }
  function classify(summary) {
    var s = String(summary || "");
    if (/DDX|^\s*зал(\s|:|·|$)/i.test(s)) return "gym";
    if (/^\s*тренировка/i.test(s)) return "team";
    if (/сумерки|1\s*лига|ЯКВ|—|–/i.test(s)) return "game";
    return "other";
  }
  function workoutOf(summary) {
    if (typeof WORKOUTS === "undefined") return null;
    var rest = norm(String(summary || "").replace(/^\s*зал\s*(ddx)?\s*[·:\-–—]?\s*/i, "")), best = null;
    WORKOUTS.forEach(function (w) {
      var t = norm(w.title);
      if (rest === t || (rest.indexOf(t) >= 0 && (!best || t.length > norm(best.title).length))) best = w;
    });
    return best;
  }
  function msk(iso) { var d = new Date(new Date(iso).getTime() + 3 * 3600000).toISOString(); return [d.slice(0, 10), d.slice(11, 16)]; }
  function normalize(it) {
    if (!it || it.status === "cancelled" || !it.start) return null;
    var date, start = "", end = "";
    if (it.start.dateTime) { var a = msk(it.start.dateTime); date = a[0]; start = a[1]; if (it.end && it.end.dateTime) end = msk(it.end.dateTime)[1]; }
    else if (it.start.date) date = it.start.date; else return null;
    var sum = it.summary || "", kind = classify(sum), ev = { id: it.id, date: date, start: start, end: end, kind: kind, link: it.htmlLink || "" };
    ev.place = String(it.location || "").replace(/,\s*Ярославль\s*$/i, "");
    if (kind === "gym") { var w = workoutOf(sum); ev.workout = w ? w.id : ""; ev.title = w ? w.title : sum.replace(/^\s*зал\s*(ddx)?\s*[·:\-–—]?\s*/i, "") || "Зал"; ev.ref = ev.workout; }
    else if (kind === "team") { ev.title = sum || "Тренировка команды"; ev.ref = ""; }
    else if (kind === "game") { ev.tour = /\(\s*1\s*лига\s*\)/i.test(sum) ? "1 лига" : "ЯКВ"; ev.title = sum.replace(/\s*\(\s*(1\s*лига|ЯКВ)\s*\)\s*$/i, ""); ev.ref = "g" + date; }
    else { ev.title = sum || "Событие"; ev.ref = ""; }
    return ev;
  }

  // ---------- доступ к событиям ----------
  function sorted() { return cache.events.slice().sort(function (a, b) { return (a.date + a.start) < (b.date + b.start) ? -1 : (a.date + a.start) > (b.date + b.start) ? 1 : 0; }); }
  function forDate(d) { return sorted().filter(function (e) { return e.date === d; }); }
  function byId(id) { for (var i = 0; i < cache.events.length; i++) if (cache.events[i].id === id) return cache.events[i]; return null; }

  // ---------- вход ----------
  function ensureGis(ok, fail) {
    if (window.google && google.accounts && google.accounts.oauth2) return ok();
    if (gisLoading) { var n = 0, iv = setInterval(function () { if (window.google && google.accounts && google.accounts.oauth2) { clearInterval(iv); ok(); } else if (++n > 100) { clearInterval(iv); fail({ type: "load" }); } }, 100); return; }
    gisLoading = true;
    var s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true;
    s.onload = function () { gisLoading = false; ok(); };
    s.onerror = function () { gisLoading = false; fail({ type: "load" }); };
    document.head.appendChild(s);
  }
  // prompt: undefined — обычный вход, "" — тихий повтор без окна выбора, если доступ уже выдан
  function getToken(prompt, cb) {
    if (tokOk()) return cb(null, tok.v);
    ensureGis(function () {
      if (!tc) {
        tc = google.accounts.oauth2.initTokenClient({
          client_id: CLIENT, scope: SCOPE,
          callback: function (r) {
            var p = pending; pending = null;
            if (!r || r.error || !r.access_token) { if (p) p({ type: (r && r.error) || "denied" }); return; }
            tok = { v: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 }; saveTok();
            try { localStorage.setItem(HK, "1"); } catch (e) {}
            if (p) p(null, tok.v);
          },
          error_callback: function (er) { var p = pending; pending = null; if (p) p({ type: (er && er.type) || "error" }); }
        });
      }
      pending = cb;
      tc.requestAccessToken(prompt === undefined ? {} : { prompt: prompt });
    }, cb);
  }

  function api(path, params, token, retry, cb) {
    var q = Object.keys(params || {}).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(params[k]); }).join("&");
    fetch(API + path + (q ? "?" + q : ""), { headers: { Authorization: "Bearer " + token } }).then(function (r) {
      if (r.status === 401 && retry) {                // токен истёк: тихо просим новый
        tok = null; saveTok();
        return getToken("", function (err, t2) { if (err) return cb({ type: "auth", status: 401 }); api(path, params, t2, false, cb); });
      }
      if (!r.ok) return r.text().then(function (t) { var m = ""; try { m = JSON.parse(t).error.message; } catch (e) {} cb({ type: "http", status: r.status, message: m }); });
      return r.json().then(function (j) { cb(null, j); });
    }).catch(function () { cb({ type: "net" }); });
  }

  function findCalendar(token, cb) {
    api("/users/me/calendarList", { minAccessRole: "reader", maxResults: "250", fields: "items(id,summary,summaryOverride)" }, token, true, function (err, j) {
      if (!err && j && j.items) {
        var want = norm(CAL_NAME), hit = null;
        j.items.forEach(function (c) { if (!hit && (norm(c.summaryOverride) === want || norm(c.summary) === want)) hit = c; });
        if (hit) return cb(null, hit.id);
      }
      if (err && err.type === "auth") return cb(err);
      if (FALLBACK_ID) return cb(null, FALLBACK_ID);
      cb(err || { type: "nocal" });
    });
  }

  function loadEvents(token, calId, cb) {
    var now = Date.now(), items = [];
    var base = { singleEvents: "true", orderBy: "startTime", maxResults: "250", timeZone: "Europe/Moscow",
      timeMin: new Date(now - DAYS_BACK * 86400000).toISOString(), timeMax: new Date(now + DAYS_FWD * 86400000).toISOString(),
      fields: "nextPageToken,items(id,status,summary,location,start,end,htmlLink)" };
    (function page(tokenPage, n) {
      var p = {}; for (var k in base) p[k] = base[k];
      if (tokenPage) p.pageToken = tokenPage;
      api("/calendars/" + encodeURIComponent(calId) + "/events", p, token, true, function (err, j) {
        if (err) return cb(err);
        items = items.concat(j.items || []);
        if (j.nextPageToken && n < 8) page(j.nextPageToken, n + 1); else cb(null, items);
      });
    })("", 0);
  }

  function errText(err) {
    if (!err) return "";
    if (err.type === "load") return "Не удалось загрузить вход Google (нет сети?). Показаны сохранённые события.";
    if (err.type === "net") return "Нет связи с Google Календарём. Показаны сохранённые события.";
    if (err.type === "nocal") return "Календарь «" + CAL_NAME + "» не найден в этом аккаунте. Войди в тот аккаунт, где он лежит.";
    if (err.type === "http" && err.status === 403) return "Google отказал в доступе (403). Проверь, что включён Google Calendar API и твой email есть в «Тестовых пользователях».";
    if (err.type === "http" && err.status === 404) return "Календарь не найден (404).";
    if (err.type === "http") return "Google Календарь вернул ошибку " + err.status + ".";
    if (err.type === "popup_closed" || err.type === "popup_failed_to_open") return "Окно входа закрыто или заблокировано. Нажми «Войти через Google» ещё раз.";
    if (err.type === "access_denied") return "Доступ не выдан. Нажми «Войти через Google» и разреши чтение календаря.";
    return "Не удалось войти через Google (" + (err.type || "ошибка") + ").";
  }

  function refresh(interactive) {
    if (!CLIENT || S.loading) return;
    S.loading = true; S.error = ""; S.silent = !interactive; notify();
    function fail(err) {
      S.loading = false;
      if (S.silent && (err.type === "popup_closed" || err.type === "popup_failed_to_open" || err.type === "access_denied" || err.type === "immediate_failed" || err.type === "interaction_required" || err.type === "login_required")) { S.needSignIn = true; S.error = ""; }
      else { S.error = errText(err); if (err.type !== "net" && err.type !== "load" && err.type !== "http" && err.type !== "nocal") S.needSignIn = true; }
      notify();
    }
    getToken(interactive ? undefined : "", function (err, token) {
      if (err) return fail(err);
      S.needSignIn = false;
      findCalendar(token, function (e2, calId) {
        if (e2) return fail(e2);
        loadEvents(tok ? tok.v : token, calId, function (e3, items) {
          if (e3) return fail(e3);
          cache = { ts: Date.now(), calId: calId, events: items.map(normalize).filter(Boolean) };
          saveCache(); S.loading = false; S.error = ""; notify();
        });
      });
    });
  }
  function signOut() {
    var t = tok && tok.v; tok = null; saveTok();
    try { localStorage.removeItem(HK); localStorage.removeItem(CK); } catch (e) {}
    cache = { ts: 0, calId: "", events: [] }; S.error = ""; S.needSignIn = false;
    if (t) ensureGis(function () { try { google.accounts.oauth2.revoke(t, function () {}); } catch (e) {} }, function () {});
    notify();
  }

  // ---------- интерфейс ----------
  function fmtTs(ts) { var d = new Date(ts + 3 * 3600000).toISOString(); return d.slice(8, 10) + "." + d.slice(5, 7) + " " + d.slice(11, 16) + " МСК"; }
  function html(compact) {
    var h = "";
    if (!CLIENT) {
      return '<div class="note" id="cal-banner"><b>Вход через Google ещё не настроен</b>Расписание (игры, тренировки команды, зал) подтягивается из твоего закрытого календаря «' + esc(CAL_NAME) + '» после входа в Google. Пока в config.js не указан GOOGLE_CLIENT_ID, расписание не показывается. Программа тренировок и дневник работают без входа.</div>';
    }
    var signed = tokOk(), n = cache.events.length;
    if (S.error) h += '<div class="note" style="border-left-color:' + C.org + '"><b style="color:' + C.org + '">Календарь</b>' + esc(S.error) + '</div>';
    if (S.loading) return h + '<div class="dim small" id="cal-banner" style="margin:8px 0">Загружаю расписание из Google Календаря…</div>';
    if (!signed && (S.needSignIn || !n)) {
      h += '<div class="calbox" id="cal-banner"><b>Расписание из Google Календаря</b><div class="dim small" style="margin:4px 0 10px">Войди в Google-аккаунт, где лежит календарь «' + esc(CAL_NAME) + '». Сайт только читает события, ничего не меняет. Список остаётся в памяти этого браузера для просмотра без сети.' + (n ? " Сейчас показаны сохранённые события (обновлено " + fmtTs(cache.ts) + ")." : "") + '</div><button class="ghost pri full" data-cact="signin">Войти через Google</button></div>';
      return h;
    }
    h += '<div class="row calbar" id="cal-banner" style="gap:8px;align-items:center;margin:8px 0;flex-wrap:wrap"><span class="dim tiny" style="flex:1;min-width:140px">' + (cache.ts ? "Расписание обновлено " + fmtTs(cache.ts) + ", событий: " + n : "Расписание не загружено") + '</span>' +
      (signed ? '<button class="ghost" data-cact="refresh">Обновить</button>' : '<button class="ghost pri" data-cact="signin">Войти через Google</button>') +
      (signed || n ? '<button class="ghost" data-cact="signout">Выйти</button>' : '') + '</div>';
    return h;
  }
  document.addEventListener("click", function (ev) {
    var t = ev.target.closest ? ev.target.closest("[data-cact]") : null;
    if (!t) return;
    var a = t.getAttribute("data-cact");
    if (a === "signin") refresh(true);
    else if (a === "refresh") refresh(true);
    else if (a === "signout") signOut();
  });

  function init() {
    if (!CLIENT) return;
    if (tokOk()) refresh(false);
    else {
      var hint = false; try { hint = !!localStorage.getItem(HK); } catch (e) {}
      if (hint) refresh(false); else { S.needSignIn = !cache.events.length; notify(); }
    }
  }

  return {
    configured: function () { return !!CLIENT; },
    calendarName: CAL_NAME,
    events: sorted, forDate: forDate, byId: byId, html: html, init: init, refresh: refresh, signOut: signOut,
    calId: function () { return cache.calId || FALLBACK_ID; },
    onChange: function (f) { listeners.push(f); },
    status: function () { return { configured: !!CLIENT, signed: tokOk(), loading: S.loading, error: S.error, ts: cache.ts, count: cache.events.length }; },
    _classify: classify, _normalize: normalize
  };
})();
