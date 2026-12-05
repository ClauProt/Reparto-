/* Service worker de Reparto: abre sin conexión.
   - La página (index.html): primero red, si no hay señal usa la guardada.
   - Firebase y la fuente: se guardan la primera vez y después salen del celular.
   - Los datos (Firestore/Auth) no se tocan: los maneja Firebase solo. */
var VER = "reparto-v2";
var SHELL = ["./", "index.html", "manifest.json", "icon-192.png", "icon-512.png"];
var FBV = "10.14.1";
var FB = ["firebase-app.js", "firebase-auth.js", "firebase-firestore.js"].map(function (f) {
  return "https://www.gstatic.com/firebasejs/" + FBV + "/" + f;
});
var HOSTS = ["www.gstatic.com", "fonts.googleapis.com", "fonts.gstatic.com"];

function guardarConDeps(cache, url, visto, prof) {
  if (visto[url] || prof > 4) return Promise.resolve();
  visto[url] = 1;
  return fetch(url).then(function (r) {
    if (!r || !r.ok) return;
    var copia = r.clone();
    return cache.put(url, copia).then(function () { return r.text(); }).then(function (t) {
      var re = /(?:from|import)\s*["']([^"']+)["']/g, m, ps = [];
      while ((m = re.exec(t))) {
        var sp = m[1];
        if (sp.charAt(0) === "." || sp.indexOf("https://www.gstatic.com/") === 0) {
          try { ps.push(guardarConDeps(cache, new URL(sp, url).href, visto, prof + 1)); } catch (e) {}
        }
      }
      return Promise.all(ps);
    });
  }).catch(function () {});
}

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VER).then(function (cache) {
    var visto = {};
    return Promise.all(
      SHELL.map(function (u) { return cache.add(u).catch(function () {}); })
        .concat(FB.map(function (u) { return guardarConDeps(cache, u, visto, 0); }))
    );
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VER; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var u = new URL(req.url);

  // Página y archivos propios: red primero, guardada si no hay señal
  if (u.origin === self.location.origin) {
    if (u.search) return; // consultas de versión: pasan directo, sin guardar
    e.respondWith(
      fetch(req).then(function (r) {
        if (r && r.ok) { var c = r.clone(); caches.open(VER).then(function (ca) { ca.put(req, c); }); }
        return r;
      }).catch(function () {
        return caches.match(req, { ignoreSearch: true }).then(function (m) {
          return m || (req.mode === "navigate" ? caches.match("index.html") : undefined);
        });
      })
    );
    return;
  }

  // Firebase (código) y fuente: guardado primero
  if (HOSTS.indexOf(u.hostname) >= 0 && (u.hostname !== "www.gstatic.com" || u.pathname.indexOf("/firebasejs/") === 0)) {
    e.respondWith(
      caches.match(req).then(function (m) {
        if (m) return m;
        return fetch(req).then(function (r) {
          if (r && (r.ok || r.type === "opaque")) { var c = r.clone(); caches.open(VER).then(function (ca) { ca.put(req, c); }); }
          return r;
        });
      })
    );
  }
  // todo lo demás (datos de Firebase) pasa directo
});
