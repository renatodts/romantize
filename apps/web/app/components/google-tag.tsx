/** Where the browser keeps the visitor's answer: `yes` or `no`. */
export const choiceKey = "romantize-cookies";

declare global {
  interface Window {
    /** Loads the Google tag now, once. */
    loadGoogleTag?: () => void;
  }
}

/**
 * The only code that adds the Google tag. It runs before the page shows and does not need React.
 * A running tag cannot be stopped, so a page that has one loads again when the visitor refuses,
 * here, in another tab, or before coming back to this page.
 */
const script = (asksFirst: boolean) => `
(function () {
  var running = false;
  function choice() {
    try { return localStorage.getItem("${choiceKey}"); } catch (error) { return null; }
  }
  window.loadGoogleTag = function () {
    if (running) return;
    running = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { dataLayer.push(arguments); };
    gtag("js", new Date());
    var tag = document.createElement("script");
    tag.async = true;
    tag.src = "https://www.googletagmanager.com/gtm.js?id=GTM-5RGXKTBG";
    document.head.appendChild(tag);
  };
  function eraseCookies() {
    var parts = location.hostname.split(".");
    document.cookie.split(";").forEach(function (cookie) {
      var name = cookie.split("=")[0].trim();
      if (!/^_g(a|id|at|cl|ac)/.test(name)) return;
      var gone = name + "=; Max-Age=0; path=/";
      document.cookie = gone;
      for (var i = 0; i < parts.length; i++) document.cookie = gone + "; domain=." + parts.slice(i).join(".");
    });
  }
  function leave() {
    if (running && choice() === "no") location.reload();
  }
  window.addEventListener("storage", leave);
  window.addEventListener("pageshow", leave);
  if (choice() === "no") eraseCookies();
  else if (choice() === "yes" || ${!asksFirst}) loadGoogleTag();
})();
`;

/** `asksFirst` waits for the visitor to accept. Without it, only a refusal keeps the tag out. */
export function GoogleTag({ asksFirst }: { asksFirst: boolean }) {
  // biome-ignore lint/security/noDangerouslySetInnerHtml: made only of constants from this file
  return <script dangerouslySetInnerHTML={{ __html: script(asksFirst) }} />;
}
