// Карта мышц: свой SVG-силуэт (спереди и сзади). Основные мышцы ярко, второстепенные приглушённо.
// Ключи: sf передняя дельта, ss средняя дельта, sr задняя дельта, chest грудь, biceps, triceps, fore предплечья,
// abs пресс, obl косые, traps трапеция, lats широчайшие, midback середина спины, lowback поясница,
// glutes ягодицы, quads квадрицепс, hams бицепс бедра, adduct приводящие, calves икры.
var BODY = (function () {
  var NAMES = {
    sf: "передняя дельта", ss: "средняя дельта", sr: "задняя дельта", chest: "грудь", biceps: "бицепс", triceps: "трицепс",
    fore: "предплечья", abs: "пресс", obl: "косые мышцы", traps: "трапеция", lats: "широчайшие", midback: "середина спины",
    lowback: "поясница", glutes: "ягодицы", quads: "квадрицепс", hams: "бицепс бедра", adduct: "приводящие", calves: "икры"
  };
  // контур тела (правая половина, левая зеркалится)
  var SIL = [
    "M50,27 L54,27 L56,33 L67,37 C69,45 68,52 66,60 L64,78 L67,98 L50,100 Z",
    "M71,37 C78,35 83,41 83,50 L81,72 L74,72 L72,52 Z",
    "M74,73 L81,73 L86,98 L88,105 L82,107 L79,100 L75,86 Z",
    "M50.5,98 L68.5,98 C70,115 67,130 65,146 C66,160 65,172 63,184 L62,200 L67,207 L51,207 L52,184 C52,170 51,160 52,146 C52.5,130 52,118 52.5,108 L50.5,106 Z"
  ];
  var FRONT = {
    traps: ["M51,29 L55,29 L58,34 L66,37 L61,41 L51,35 Z"],
    chest: ["M51,38 L66,39 C68,46 66,53 60,56 L51,55 Z"],
    sf: ["M70,38 C74,36.5 77,38 78,43 L77,52 L72,52 L70,44 Z"],
    ss: ["M78,43 C81,42 83,45 83,50 L81,58 L77,58 L77,52 Z"],
    biceps: ["M73,56 L80,56 L81,72 L75,72 Z"],
    fore: ["M75,75 L81,75 L85.5,98 L80,98 Z"],
    abs: ["M51,58 L58.5,58 L58.5,86 C55,91 52,92 51,92 Z"],
    obl: ["M60,58 L66,60 L65,86 L60,88 Z"],
    quads: ["M52.5,100 L68,100 C69,115 66,133 64.5,146 L53.5,146 C52,130 52.5,114 52.5,100 Z"],
    adduct: ["M52,104 L56,104 L56.5,134 L53.5,140 Z"],
    calves: ["M53,152 L64,152 C64,165 62.5,178 61.5,190 L54.5,190 C53,178 52,165 53,152 Z"]
  };
  var BACK = {
    traps: ["M50,28 L55,29 L66,38 L58,46 L50,54 Z"],
    sr: ["M69,38 C75,36 81,40 82,47 L80,57 L73,56 L71,46 Z"],
    ss: ["M80,44 C82,45 83,48 83,51 L81,58 L78,57 Z"],
    triceps: ["M73,58 L80,58 L81,72 L74,72 Z"],
    fore: ["M75,75 L81,75 L85.5,98 L80,98 Z"],
    midback: ["M51,56 L58,50 L61,60 L58,70 L51,76 Z"],
    lats: ["M60,50 L67,50 L66.5,68 L62,86 L57.5,78 L59,64 Z"],
    lowback: ["M51,78 L58,74 L63,80 L62,92 L51,93 Z"],
    glutes: ["M51,94 L66,94 C69,102 67,111 60,114 L51,114 Z"],
    hams: ["M52.5,117 L67,117 C67,128 65.5,137 64,144 L54,144 C52.5,134 52.5,126 52.5,117 Z"],
    calves: ["M53,150 L65,150 C66,160 64,172 62,184 L55,184 C53,172 52,160 53,150 Z"]
  };
  function half(paths, cls) {
    var s = "";
    for (var i = 0; i < paths.length; i++) s += '<path class="' + cls + '" d="' + paths[i] + '"/>';
    return '<g>' + s + '</g><g transform="translate(100,0) scale(-1,1)">' + s + '</g>';
  }
  function view(map, P, S, label) {
    var h = '<svg class="bv" viewBox="0 0 100 212" role="img" aria-label="' + label + '"><g class="base">' + half(SIL, "b") +
      '<ellipse class="b" cx="50" cy="15" rx="8.5" ry="11"/></g>';
    for (var k in map) {
      var c = P.indexOf(k) >= 0 ? "mp" : (S.indexOf(k) >= 0 ? "ms" : "m0");
      h += half(map[k], c);
    }
    return h + '</svg>';
  }
  // две проекции + подписи мышц
  function render(P, S) {
    var h = '<div class="mapw"><div class="mapv"><div class="cap">Спереди</div>' + view(FRONT, P, S, "Вид спереди") + '</div>' +
      '<div class="mapv"><div class="cap">Сзади</div>' + view(BACK, P, S, "Вид сзади") + '</div></div>';
    function names(a) { return a.map(function (k) { return NAMES[k]; }).join(", "); }
    h += '<div class="leg">';
    if (P.length) h += '<div><span class="dot p"></span><b>Основные:</b> ' + names(P) + '</div>';
    if (S.length) h += '<div><span class="dot s"></span><b>Помогают:</b> ' + names(S) + '</div>';
    return h + '</div>';
  }
  // маленькая иконка (вид спереди и сзади рядом) для упражнений без фото
  function mini(P, S) {
    return view(FRONT, P, S, "Мышцы спереди").replace('class="bv"', 'class="bv mini"') + view(BACK, P, S, "Мышцы сзади").replace('class="bv"', 'class="bv mini"');
  }
  return { render: render, mini: mini, NAMES: NAMES };
})();
