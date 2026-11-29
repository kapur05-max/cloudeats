/* CloudZio cookie choice.
   Google Analytics is only loaded if the visitor presses Accept.
   The choice is remembered in the browser (localStorage key "cz_cookie_choice"). */
(function () {
  var tag = document.currentScript;
  var GA_ID = tag && tag.getAttribute("data-ga");
  var KEY = "cz_cookie_choice";

  function read() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function write(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }

  function loadGA() {
    if (!GA_ID || window.__czGaLoaded) return;
    window.__czGaLoaded = true;
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + GA_ID;
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("config", GA_ID);
  }

  function showBanner() {
    var bar = document.createElement("div");
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", "Cookie choice");
    bar.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#0b3d91;color:#fff;" +
      "padding:14px 16px;font:14px/1.5 Arial,Helvetica,sans-serif;display:flex;flex-wrap:wrap;gap:10px 16px;" +
      "align-items:center;justify-content:center;box-shadow:0 -2px 10px rgba(0,0,0,.25)";
    var msg = document.createElement("span");
    msg.style.cssText = "max-width:640px;text-align:left";
    msg.innerHTML = "We would like to use Google Analytics cookies to count visitors so we can improve the site. " +
      "Nothing is set unless you accept. " +
      '<a href="https://www.cloudzio.co.uk/food/privacy-policy.html#cookies" style="color:#fff;text-decoration:underline">Privacy Policy</a>';
    function btn(label, primary) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.style.cssText = "cursor:pointer;border-radius:8px;padding:9px 18px;font:600 14px Arial,Helvetica,sans-serif;" +
        (primary ? "background:#fff;color:#0b3d91;border:2px solid #fff" : "background:transparent;color:#fff;border:2px solid #fff");
      return b;
    }
    var yes = btn("Accept", true), no = btn("Reject", false);
    yes.onclick = function () { write("yes"); bar.remove(); loadGA(); };
    no.onclick = function () { write("no"); bar.remove(); };
    bar.appendChild(msg); bar.appendChild(yes); bar.appendChild(no);
    document.body.appendChild(bar);
  }

  function start() {
    var c = read();
    if (c === "yes") loadGA();
    else if (c !== "no") showBanner();
  }

  window.czResetCookieChoice = function () { try { localStorage.removeItem(KEY); } catch (e) {} location.reload(); };

  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
