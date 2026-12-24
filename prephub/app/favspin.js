/* Spinning tab icon: the Prep Hub knot turns one fifth of a turn (it looks the same every 72 degrees, so the loop is seamless). Light: 10 frames a second, paused when the tab is hidden. */
(function () {
  try {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var img = new Image();
    img.onload = function () {
      var S = 64, FR = 14, frames = [], c = document.createElement("canvas"); c.width = c.height = S;
      var x = c.getContext("2d");
      for (var i = 0; i < FR; i++) {
        var t = i / FR, e = t < 0.7 ? 0.5 - Math.cos((t / 0.7) * Math.PI) / 2 : 1; // spin, then rest
        x.clearRect(0, 0, S, S); x.save(); x.translate(S / 2, S / 2); x.rotate(e * (2 * Math.PI / 5));
        x.drawImage(img, -S / 2, -S / 2, S, S); x.restore(); frames.push(c.toDataURL("image/png"));
      }
      var link = document.querySelector('link[rel="icon"]');
      if (!link) { link = document.createElement("link"); link.rel = "icon"; document.head.appendChild(link); }
      link.type = "image/png"; link.removeAttribute("sizes");
      var k = 0, timer = null;
      function tick() { link.href = frames[k = (k + 1) % FR]; }
      function run() { if (!timer) timer = setInterval(tick, 100); }
      function stop() { if (timer) { clearInterval(timer); timer = null; } }
      document.addEventListener("visibilitychange", function () { document.hidden ? stop() : run(); });
      if (!document.hidden) run();
    };
    img.src = "/logo-knot.png";
  } catch (e) {}
})();
