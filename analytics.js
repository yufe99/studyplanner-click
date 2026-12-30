// GA4 + Microsoft Clarity + Plausible — production hostname only (never pages.dev previews).
(function () {
  var HOSTS = ["studyplanner.click", "www.studyplanner.click"];
  if (!HOSTS.includes(window.location.hostname)) return;

  var id = "G-ZP83XL08H9";
  var script = document.createElement("script");
  script.async = true;
  script.src = "https://www.googletagmanager.com/gtag/js?id=" + id;
  document.head.appendChild(script);
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { window.dataLayer.push(arguments); };
  window.gtag("js", new Date());
  window.gtag("config", id);

  var plausible = document.createElement("script");
  plausible.async = true;
  plausible.defer = true;
  plausible.src = "https://plausible.shipsolo.io/js/script.js";
  plausible.setAttribute("data-domain", "studyplanner.click");
  document.head.appendChild(plausible);

  (function (c, l, a, r, i, t, y) {
    c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
    t = l.createElement(r); t.async = 1; t.src = "https://www.clarity.ms/tag/" + i;
    y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y);
  })(window, document, "clarity", "script", "1001yzu7mf2");
})();
