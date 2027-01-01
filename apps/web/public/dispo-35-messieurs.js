(function () {
  "use strict";
  // Rencontres Interclubs +35 ans messieurs 2027 (d'après l'export de la fédération). Aucune donnée de joueur.
  var TEAMS = [
    { n: 1, title: "Équipe 1", sub: "Excellence · poule C", matches: [
      { d: "2027-01-10", opp: "TC Élancourt", home: true },
      { d: "2027-01-17", opp: "TC Maurepas", place: "31 bis rue de Chevreuse, 78310 Maurepas" },
      { d: "2027-01-24", opp: "CO Gargenville", place: "Rue André Samitier, 78440 Gargenville" },
      { d: "2027-01-31", opp: "AS Minorange", home: true },
      { d: "2027-02-28", opp: "TC Maule", place: "Stade du Radet, route du Radet, 78580 Maule" }
    ] },
    { n: 2, title: "Équipe 2", sub: "4e division · poule F", matches: [
      { d: "2027-03-07", opp: "TC Montfort-l'Amaury", home: true },
      { d: "2027-03-14", opp: "TC Ablis", place: "Rue de la Libération, 78660 Ablis" },
      { d: "2027-03-21", opp: "ES Le Perray-en-Yvelines", home: true },
      { d: "2027-03-28", opp: "TC Auffargis", place: "35 rue des Vaux de Cernay, 78610 Auffargis" },
      { d: "2027-04-04", opp: "USY La Queue-lez-Yvelines", home: true }
    ] }
  ];
  var KEY = "cc-dispo-35-messieurs-v1";
  var answers = {}; // "e1-2027-01-10" -> "y" | "n" | "m"
  var LABEL = { y: "✅ Dispo", n: "❌ Pas dispo", m: "❓ Peut\u2011être" };
  var prenom = document.getElementById("prenom");
  var msg = document.getElementById("msg");
  var send = document.getElementById("send");
  var copy = document.getElementById("copy");

  try {
    var saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    if (saved && typeof saved === "object") { answers = saved.a || {}; prenom.value = String(saved.p || "").slice(0, 40); }
  } catch (e) { /* stockage indisponible : la page marche quand même */ }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify({ p: prenom.value, a: answers })); } catch (e) {} }

  function fmt(d, short) {
    var dt = new Date(d + "T00:00:00Z");
    return dt.toLocaleDateString("fr-FR", { weekday: short ? "short" : "long", day: "numeric", month: short ? "short" : "long", timeZone: "UTC" });
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function idOf(t, m) { return "e" + t.n + "-" + m.d; }

  var list = document.getElementById("list");
  TEAMS.forEach(function (t) {
    list.appendChild(el("h2", null, t.title));
    list.appendChild(el("p", "sub", t.sub));
    t.matches.forEach(function (m) {
      var id = idOf(t, m), card = el("div", "card match");
      var head = el("div", "head"), left = el("div");
      left.appendChild(el("div", "date", cap(fmt(m.d))));
      left.appendChild(el("p", "opp", "contre " + m.opp));
      head.appendChild(left);
      head.appendChild(el("span", "tag " + (m.home ? "home" : "away"), m.home ? "À DOMICILE" : "DÉPLACEMENT"));
      card.appendChild(head);
      card.appendChild(el("p", "place", m.home ? "À Houdan, chemin de Ronde" : "On se déplace : " + m.place));
      var row = el("div", "choices");
      ["y", "n", "m"].forEach(function (k) {
        var b = el("button", k, LABEL[k]);
        b.type = "button";
        b.setAttribute("aria-pressed", String(answers[id] === k));
        b.onclick = function () {
          if (answers[id] === k) delete answers[id]; else answers[id] = k;
          row.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", String(answers[id] === x.className)); });
          persist(); refresh();
        };
        row.appendChild(b);
      });
      card.appendChild(row);
      list.appendChild(card);
    });
  });

  function text() {
    var name = prenom.value.trim();
    var lines = ["Disponibilités +35 ans messieurs · " + name];
    var missing = 0;
    TEAMS.forEach(function (t) {
      var part = [];
      t.matches.forEach(function (m) {
        var a = answers[idOf(t, m)];
        if (!a) { missing++; return; }
        part.push(LABEL[a].split(" ")[0] + " " + cap(fmt(m.d, true)) + " · " + m.opp + (m.home ? " (domicile)" : " (déplacement)"));
      });
      if (part.length) { lines.push(""); lines.push(t.title); lines = lines.concat(part); }
    });
    if (missing) lines.push("", "(" + missing + " rencontre" + (missing > 1 ? "s" : "") + " sans réponse pour l'instant)");
    return lines.join("\n");
  }
  function refresh() {
    var n = Object.keys(answers).length, ok = prenom.value.trim().length > 0 && n > 0;
    send.disabled = !ok; copy.disabled = !ok;
    msg.className = "msg";
    msg.textContent = !prenom.value.trim() ? "Écris d'abord ton prénom." : n === 0 ? "Choisis au moins une réponse." : n + " réponse" + (n > 1 ? "s" : "") + " sur 10.";
  }
  prenom.addEventListener("input", function () { persist(); refresh(); });
  send.onclick = function () {
    window.open("https://wa.me/?text=" + encodeURIComponent(text()), "_blank", "noopener");
  };
  copy.onclick = function () {
    var t = text();
    function done(ok) { msg.className = ok ? "msg" : "msg err"; msg.textContent = ok ? "Message copié : colle-le dans WhatsApp." : "Copie impossible : utilise le bouton vert."; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { done(true); }, function () { done(false); });
    else done(false);
  };
  refresh();
})();
