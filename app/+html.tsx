import { ScrollViewStyleReset } from "expo-router/html";
import type { PropsWithChildren } from "react";

import { APP_COLORS } from "../lib/tarneeb/theme-tokens";

// This file is web-only and used to configure the root HTML for every
// web page during static rendering.
// The contents of this function only run in Node.js environments and
// do not have access to the DOM or browser APIs.
export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <meta charSet="utf-8" />
        <title>طرنيب — لعبة الورق العربية</title>
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <meta name="google" content="notranslate" />
        <meta
          name="description"
          content="لعبة طرنيب العربية: اجمع اللطوش، ارفع الطلب، وكن أول من يصل إلى الهدف."
        />

        {/* PWA manifest. */}
        <link rel="manifest" href="/manifest.webmanifest" />
        <meta name="theme-color" content="#070B14" />

        {/* iOS Add to Home Screen support. */}
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <link rel="preload" as="image" href="/icons/icon-192.webp" type="image/webp" fetchPriority="high" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="طرنيب" />

        <script src="/api/boot-theme.js" async />
        <script
          dangerouslySetInnerHTML={{
            __html: '(function(){function applyBootTheme(srvOverride){try{var m={emerald:"' + APP_COLORS.ink + '",sapphire:"#0B1B34",ishraqa:"#F7F1E4"};var srv=srvOverride||(typeof window!=="undefined"?window.__TAR_NEEB_SERVER_THEME__:null);var raw=typeof localStorage!=="undefined"?localStorage.getItem("tarneeb.boot_splash.v1"):null;var cfg=raw?JSON.parse(raw):null;var savedTheme=typeof localStorage!=="undefined"?localStorage.getItem("tarneeb.app_theme.v1"):null;var isCustomized=typeof localStorage!=="undefined"&&localStorage.getItem("tarneeb.app_theme_customized.v1")==="1";var rawEnabled=srv&&Array.isArray(srv.enabledThemes)?srv.enabledThemes:(cfg&&Array.isArray(cfg.enabledThemes)?cfg.enabledThemes:null);var enabled=[];if(rawEnabled){for(var i=0;i<rawEnabled.length;i++){var k=rawEnabled[i];if(m[k]&&enabled.indexOf(k)===-1){enabled.push(k)}}}if(enabled.length===0){enabled=["emerald","sapphire","ishraqa"]}var defTheme=srv&&typeof srv.defaultAppTheme==="string"&&m[srv.defaultAppTheme]?srv.defaultAppTheme:(cfg&&typeof cfg.defaultAppTheme==="string"&&m[cfg.defaultAppTheme]?cfg.defaultAppTheme:"emerald");if(enabled.indexOf(defTheme)===-1){defTheme=enabled[0]}var allowSwitch=srv&&typeof srv.allowPlayerSwitch==="boolean"?srv.allowPlayerSwitch:!(cfg&&cfg.allowPlayerSwitch===false);var resolved=defTheme;if(allowSwitch&&isCustomized&&savedTheme&&m[savedTheme]&&enabled.indexOf(savedTheme)!==-1){resolved=savedTheme}else if(!srv&&!cfg&&savedTheme&&m[savedTheme]&&enabled.indexOf(savedTheme)!==-1){resolved=savedTheme}if(document.documentElement&&document.documentElement.setAttribute){document.documentElement.setAttribute("data-app-theme",resolved)}if(typeof document.querySelector==="function"){var meta=document.querySelector(\'meta[name="theme-color"]\');if(meta&&meta.setAttribute){meta.setAttribute("content",m[resolved])}}if(srv&&typeof localStorage!=="undefined"){var merged=cfg&&typeof cfg==="object"?cfg:{};merged.defaultAppTheme=defTheme;merged.allowPlayerSwitch=allowSwitch;merged.enabledThemes=enabled;localStorage.setItem("tarneeb.boot_splash.v1",JSON.stringify(merged))}}catch(e){}}if(typeof window!=="undefined"){window.__TAR_NEEB_APPLY_BOOT_THEME__=applyBootTheme}applyBootTheme(null)})();',
          }}
        />

        <ScrollViewStyleReset />

        {/* شاشة تحميل فورية للتحميل البارد: تُرسم قبل أي JS (الحزمة ~3.5MB
            + الخطوط)، بهوية طرنيب الملكية دون وميض أبيض، وتُزال تدريجيًا من
            _layout عند بوابة الجاهزية نفسها التي تخفي شاشة البداية.
            ملاحظة: نص عادي لا dangerouslySetInnerHTML حتى لا يلتبس على
            مستخرج سكربت الـPWA في tests/pwa-update.test.ts. */}
        <style>{`
@property --arc-start{syntax:"<angle>";inherits:false;initial-value:0deg}
@property --arc-end{syntax:"<angle>";inherits:false;initial-value:0deg}
@property --boot-dash-anim{syntax:"*";inherits:false;initial-value:, boot-dash 2.6s ease-in-out infinite}
html,body{background:#070B14;margin:0;overscroll-behavior:none}
#boot-loader{position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px 20px max(24px,env(safe-area-inset-bottom));background:radial-gradient(ellipse 84% 60% at 50% 38%,#131A29 0%,#0B101C 54%,#070B14 100%);color:${APP_COLORS.cream};font-family:system-ui,-apple-system,"Segoe UI",Tahoma,Arial,sans-serif;overflow:hidden;box-sizing:border-box}
#boot-loader::before{content:"";position:absolute;inset:14px;border-radius:26px;border:1px solid rgba(227,179,65,.22);box-shadow:inset 0 0 42px rgba(2,4,10,.56);pointer-events:none}
#boot-loader.is-leaving{opacity:0;pointer-events:none}
@media (prefers-reduced-motion:no-preference){#boot-loader{transition:opacity .26s ease-out}}
#boot-loader .boot-stage{position:relative;z-index:1;width:100%;max-width:320px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:14px}
#boot-loader .boot-emblem-wrap{position:relative;display:grid;place-items:center;margin-bottom:2px}
#boot-loader .boot-glow{position:absolute;width:176px;height:176px;border-radius:50%;background:radial-gradient(circle,rgba(227,179,65,.28) 0%,rgba(227,179,65,.06) 48%,transparent 72%);pointer-events:none}
#boot-loader .boot-emblem{position:relative;width:116px;height:116px;border-radius:30px;padding:2px;background:linear-gradient(155deg,${APP_COLORS.goldPale} 0%,${APP_COLORS.gold} 48%,#8C6516 100%);box-shadow:0 18px 44px rgba(0,0,0,.46),0 0 0 6px rgba(227,179,65,.11);display:grid;place-items:center;overflow:hidden}
#boot-loader .boot-emblem-inner{width:100%;height:100%;border-radius:28px;background:radial-gradient(circle at 50% 35%,#131A29 0%,#070B14 100%);overflow:hidden;display:grid;place-items:center}
#boot-loader .boot-emblem img{width:100%;height:100%;object-fit:cover;display:block;border-radius:28px}
#boot-loader .boot-brand{margin:0;font-size:32px;font-weight:900;line-height:1.15;letter-spacing:.01em;color:${APP_COLORS.cream};background:linear-gradient(180deg,${APP_COLORS.cream} 0%,${APP_COLORS.goldPale} 64%,${APP_COLORS.gold} 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}
#boot-loader .boot-tagline{display:flex;align-items:center;justify-content:center;gap:10px;font-size:13px;font-weight:600;color:rgba(226,232,240,.86)}
#boot-loader .boot-tagline::before,#boot-loader .boot-tagline::after{content:"";width:28px;height:1px;background:linear-gradient(90deg,transparent,rgba(227,179,65,.62),transparent)}
#boot-loader .boot-suits{display:flex;align-items:center;justify-content:center;gap:14px;margin:2px 0 4px}
#boot-loader .boot-suit{width:18px;height:18px;opacity:.88;display:block}
#boot-loader .boot-status-box{margin-top:6px;display:flex;align-items:center;justify-content:center;gap:14px;padding:12px 20px;border-radius:18px;background:rgba(7,11,20,.76);border:1px solid rgba(227,179,65,.28);box-shadow:0 10px 26px rgba(0,0,0,.28);min-width:236px}
#boot-loader .boot-copy{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:right}
#boot-loader .t{font-size:15px;font-weight:800;color:${APP_COLORS.cream};line-height:1.3}
#boot-loader .s{font-size:12px;font-weight:500;color:rgba(186,198,214,.84);line-height:1.3}
#boot-loader progress.boot-spinner:indeterminate::-webkit-progress-bar{display:none;background:none}
#boot-loader progress.boot-spinner:indeterminate::-webkit-progress-value{display:none;background:none}
#boot-loader progress.boot-spinner:indeterminate::-moz-progress-bar{display:none;background:none}
#boot-loader progress.boot-spinner:indeterminate::slider-fill{display:none;background:none}
#boot-loader progress.boot-spinner:indeterminate{--_from:calc(90deg + var(--arc-start,0deg));--_to:calc(90deg + var(--arc-end,158deg));--size:34px;--thickness:3.5px;--spinner-color:${APP_COLORS.gold};--track-color:rgba(227,179,65,.2);--_used-duration:1.35s;flex:none;display:block;position:relative;width:var(--size);height:var(--size);border-radius:50%;overflow:hidden;-webkit-appearance:none;appearance:none;border:0;background:conic-gradient(from var(--_from),var(--spinner-color) calc(var(--_to) - var(--_from)),transparent 0) var(--track-color);animation:boot-spin var(--_used-duration) linear infinite var(--boot-dash-anim,)}
@supports (background-clip:border-area){#boot-loader progress.boot-spinner:indeterminate{background-clip:border-area;border:var(--thickness) solid transparent;background-origin:border-box}}
@supports not (background-clip:border-area){#boot-loader progress.boot-spinner:indeterminate{--clip-boundary:calc(100% - var(--thickness));-webkit-mask-image:radial-gradient(farthest-side,transparent calc(var(--clip-boundary) - 0.5px),#000 var(--clip-boundary));mask-image:radial-gradient(farthest-side,transparent calc(var(--clip-boundary) - 0.5px),#000 var(--clip-boundary));border:0}}
@media (prefers-reduced-motion:no-preference){#boot-loader .boot-glow{animation:boot-pulse 2.8s ease-in-out infinite}#boot-loader .boot-suit{animation:boot-suit-wave 2s ease-in-out infinite}#boot-loader .boot-suit:nth-child(2){animation-delay:.18s}#boot-loader .boot-suit:nth-child(3){animation-delay:.36s}#boot-loader .boot-suit:nth-child(4){animation-delay:.54s}}
@media (prefers-reduced-motion:reduce){#boot-loader progress.boot-spinner:indeterminate{--_used-duration:6s;--boot-dash-anim: ;--arc-end:158deg}}
@media (forced-colors:active){#boot-loader .boot-brand{background:none;-webkit-text-fill-color:currentColor}#boot-loader progress.boot-spinner:indeterminate{forced-color-adjust:none;--spinner-color:CanvasText;--track-color:Canvas}}
@keyframes boot-spin{to{transform:rotate(1turn)}}
@keyframes boot-dash{from{--arc-start:0deg;--arc-end:8deg}50%{--arc-start:100deg;--arc-end:345deg}to{--arc-start:360deg;--arc-end:368deg}}
@keyframes boot-pulse{0%,100%{transform:scale(.95);opacity:.72}50%{transform:scale(1.06);opacity:1}}
@keyframes boot-suit-wave{0%,100%{transform:translateY(0);opacity:.72}50%{transform:translateY(-3px);opacity:1}}
html[data-app-theme="emerald"],html[data-app-theme="emerald"] body{background:${APP_COLORS.deepGreen}}
html[data-app-theme="emerald"] #boot-loader{background:radial-gradient(ellipse 84% 60% at 50% 38%,#165943 0%,${APP_COLORS.ink} 54%,${APP_COLORS.deepGreen} 100%)}
html[data-app-theme="emerald"] #boot-loader::before{box-shadow:inset 0 0 42px rgba(4,16,12,.52)}
html[data-app-theme="emerald"] #boot-loader .boot-emblem-inner{background:radial-gradient(circle at 50% 35%,#165943 0%,${APP_COLORS.deepGreen} 100%)}
html[data-app-theme="emerald"] #boot-loader .boot-tagline{color:rgba(217,238,228,.86)}
html[data-app-theme="emerald"] #boot-loader .boot-status-box{background:rgba(7,27,21,.72)}
html[data-app-theme="emerald"] #boot-loader .s{color:rgba(180,214,199,.84)}
html[data-app-theme="sapphire"],html[data-app-theme="sapphire"] body{background:#061020}
html[data-app-theme="sapphire"] #boot-loader{background:radial-gradient(ellipse 84% 60% at 50% 38%,#163563 0%,#0B1B34 54%,#061020 100%)}
html[data-app-theme="sapphire"] #boot-loader::before{box-shadow:inset 0 0 42px rgba(2,8,18,.56)}
html[data-app-theme="sapphire"] #boot-loader .boot-emblem-inner{background:radial-gradient(circle at 50% 35%,#163563 0%,#061020 100%)}
html[data-app-theme="sapphire"] #boot-loader .boot-tagline{color:rgba(220,232,247,.88)}
html[data-app-theme="sapphire"] #boot-loader .boot-status-box{background:rgba(6,16,32,.76)}
html[data-app-theme="sapphire"] #boot-loader .s{color:rgba(182,204,228,.86)}
html[data-app-theme="ishraqa"],html[data-app-theme="ishraqa"] body{background:#F7F1E4;color:#3B3028}
html[data-app-theme="ishraqa"] #boot-loader{background:radial-gradient(ellipse 84% 60% at 50% 38%,#FFFCF5 0%,#F7F1E4 54%,#E8DCC5 100%);color:#3B3028}
html[data-app-theme="ishraqa"] #boot-loader::before{border-color:rgba(214,163,58,.24);box-shadow:none}
html[data-app-theme="ishraqa"] #boot-loader .boot-glow{background:radial-gradient(circle,rgba(214,163,58,.24) 0%,rgba(23,107,87,.08) 52%,transparent 72%)}
html[data-app-theme="ishraqa"] #boot-loader .boot-emblem{background:#FFFCF5;border:2px solid #D6A33A;box-shadow:0 8px 20px rgba(59,48,40,.14)}
html[data-app-theme="ishraqa"] #boot-loader .boot-emblem-inner{background:#F5ECD8}
html[data-app-theme="ishraqa"] #boot-loader .boot-brand{background:none;-webkit-text-fill-color:#3B3028;color:#3B3028}
html[data-app-theme="ishraqa"] #boot-loader .boot-tagline{color:#6B5E52}
html[data-app-theme="ishraqa"] #boot-loader .boot-tagline::before,html[data-app-theme="ishraqa"] #boot-loader .boot-tagline::after{background:linear-gradient(90deg,transparent,rgba(214,163,58,.58),transparent)}
html[data-app-theme="ishraqa"] #boot-loader .boot-status-box{background:#FFFCF5;border:1px solid rgba(59,48,40,.2);box-shadow:0 4px 14px rgba(59,48,40,.08)}
html[data-app-theme="ishraqa"] #boot-loader .t{color:#3B3028}
html[data-app-theme="ishraqa"] #boot-loader .s{color:#6B5E52}
html[data-app-theme="ishraqa"] #boot-loader .boot-suit:nth-child(odd) *{fill:#3B3028}
html[data-app-theme="ishraqa"] #boot-loader .boot-suit:nth-child(even) *{fill:#B94A35}
html[data-app-theme="ishraqa"] #boot-loader progress.boot-spinner:indeterminate{--spinner-color:#176B57;--track-color:rgba(23,107,87,.18)}
@media (forced-colors:active){html[data-app-theme="ishraqa"] #boot-loader progress.boot-spinner:indeterminate{forced-color-adjust:none;--spinner-color:CanvasText;--track-color:Canvas}}
        `}</style>
      </head>
      <body>
        <div id="boot-loader" role="status" aria-live="polite">
          <div className="boot-stage">
            <div className="boot-emblem-wrap" aria-hidden="true">
              <div className="boot-glow" />
              <div className="boot-emblem">
                <div className="boot-emblem-inner">
                  <picture>
                    <source srcSet="/icons/icon-192.webp" type="image/webp" />
                    <img src="/icons/icon-192.png" alt="" width={112} height={112} decoding="async" fetchPriority="high" />
                  </picture>
                </div>
              </div>
            </div>
            <div className="boot-brand">طرنيب</div>
            <div className="boot-tagline">مجلس الورق العربي</div>
            <div className="boot-suits" aria-hidden="true">
              <svg className="boot-suit" viewBox="0 0 24 24">
                <path
                  d="M12 2 C12 2 3 9.5 3 14.3 C3 17.4 5.5 19.3 8.3 19.3 C9.9 19.3 11.1 18.5 11.7 17.6 L10 22 L14 22 L12.3 17.6 C12.9 18.5 14.1 19.3 15.7 19.3 C18.5 19.3 21 17.4 21 14.3 C21 9.5 12 2 12 2 Z"
                  fill={APP_COLORS.goldPale}
                />
              </svg>
              <svg className="boot-suit" viewBox="0 0 24 24">
                <path
                  d="M12 21.3 C10.8 20.4 2.5 14.2 2.5 8.4 C2.5 5 5.1 2.5 8.2 2.5 C10 2.5 11.4 3.5 12 4.8 C12.6 3.5 14 2.5 15.8 2.5 C18.9 2.5 21.5 5 21.5 8.4 C21.5 14.2 13.2 20.4 12 21.3 Z"
                  fill="#E53935"
                />
              </svg>
              <svg className="boot-suit" viewBox="0 0 24 24">
                <circle cx="12" cy="7.6" r="4.6" fill={APP_COLORS.goldPale} />
                <circle cx="7.4" cy="13.5" r="4.4" fill={APP_COLORS.goldPale} />
                <circle cx="16.6" cy="13.5" r="4.4" fill={APP_COLORS.goldPale} />
                <path d="M11 15 L9.5 22 L14.5 22 L13 15 Z" fill={APP_COLORS.goldPale} />
              </svg>
              <svg className="boot-suit" viewBox="0 0 24 24">
                <path
                  d="M12 1.5 Q15.2 7.4 20 12 Q15.2 16.6 12 22.5 Q8.8 16.6 4 12 Q8.8 7.4 12 1.5 Z"
                  fill="#E53935"
                />
              </svg>
            </div>
            <div className="boot-status-box">
              <progress className="boot-spinner" aria-label="جارٍ تحميل طرنيب" />
              <div className="boot-copy">
                <div className="t">جارٍ تجهيز الطاولة…</div>
                <div className="s">ثوانٍ ويبدأ اللعب</div>
              </div>
            </div>
          </div>
        </div>
        <noscript>
          <div style={{ padding: 24, textAlign: "center", color: APP_COLORS.cream }}>
            تتطلب اللعبة تفعيل الجافاسكربت في المتصفح.
          </div>
        </noscript>
        {children}
        <script
          dangerouslySetInnerHTML={{
            __html: `Object.defineProperty(globalThis,"__EXPO_ROUTER_HYDRATE__",{configurable:false,get:function(){return false},set:function(){}});(function(){try{if(typeof localStorage==="undefined"||typeof document==="undefined"){return}var raw=localStorage.getItem("tarneeb.boot_splash.v1");if(!raw){return}var cfg=JSON.parse(raw);if(!cfg||typeof cfg!=="object"){return}var setTxt=function(sel,val){if(typeof val!=="string"||!val.trim()){return}var el=document.querySelector(sel);if(el){el.textContent=val.trim()}};setTxt("#boot-loader .boot-brand",cfg.brandTitle);setTxt("#boot-loader .boot-tagline",cfg.tagline);setTxt("#boot-loader .t",cfg.statusTitle);setTxt("#boot-loader .s",cfg.statusSubtitle);if(typeof cfg.accentColor==="string"&&/^#[0-9A-Fa-f]{6}$/.test(cfg.accentColor)){var sp=document.querySelector("#boot-loader progress.boot-spinner");if(sp&&sp.style&&sp.style.setProperty){sp.style.setProperty("--spinner-color",cfg.accentColor)}}if(typeof cfg.customLogoUrl==="string"&&(cfg.customLogoUrl.indexOf("https://")===0||cfg.customLogoUrl.indexOf("/api/media/")===0)&&cfg.customLogoUrl.indexOf("..")===-1){var picSrc=document.querySelector("#boot-loader .boot-emblem source");if(picSrc){picSrc.remove()}var img=document.querySelector("#boot-loader .boot-emblem img");if(img){img.src=cfg.customLogoUrl}}}catch(e){}})();(function(){if(!("serviceWorker" in navigator)){return}var UPDATE_CHECK_INTERVAL_MS=300000;var listeners=[];var registration=null;var status="idle";var hadController=Boolean(navigator.serviceWorker.controller);var reloading=false;var activationRequested=false;function hasController(){return hadController||Boolean(navigator.serviceWorker.controller)}function setStatus(value){if(status===value){return}status=value;listeners.slice().forEach(function(listener){try{listener(value)}catch(error){setTimeout(function(){throw error},0)}})}function subscribe(listener){if(typeof listener!=="function"){return function(){}}listeners.push(listener);listener(status);return function(){var index=listeners.indexOf(listener);if(index>=0){listeners.splice(index,1)}}}function checkForUpdate(){if(!registration||status==="update-available"||status==="activating"){return}if(document.visibilityState==="hidden"||navigator.onLine===false){return}if(hasController()&&registration.waiting){hadController=true;setStatus("update-available");return}registration.update().catch(function(){})}function activate(){if(status!=="update-available"){return}activationRequested=true;setStatus("activating");var waiting=registration&&registration.waiting;if(waiting){waiting.postMessage({type:"SKIP_WAITING"})}else if(registration){registration.update().catch(function(){setStatus("update-available")})}}globalThis.__TAR_NEEB_PWA_UPDATE__=Object.freeze({getStatus:function(){return status},subscribe:subscribe,activate:activate,checkForUpdate:checkForUpdate});window.addEventListener("load",function(){navigator.serviceWorker.addEventListener("controllerchange",function(){if(!hadController){hadController=Boolean(navigator.serviceWorker.controller);return}if((!activationRequested&&status!=="update-available")||reloading){return}reloading=true;setStatus("activating");window.location.reload()});navigator.serviceWorker.register("/sw.js",{updateViaCache:"none"}).then(function(nextRegistration){registration=nextRegistration;setStatus(hasController()?"ready":"installing");function trackInstalling(worker){if(!worker){if(hasController()&&nextRegistration.waiting){hadController=true;setStatus("update-available")}return}function report(){if(worker.state==="installed"){if(hasController()){hadController=true;setStatus("update-available")}else{setStatus("ready")}}}worker.addEventListener("statechange",report);report()}nextRegistration.addEventListener("updatefound",function(){trackInstalling(nextRegistration.installing)});trackInstalling(nextRegistration.installing);return navigator.serviceWorker.ready}).then(function(readyRegistration){registration=readyRegistration;if(status!=="update-available"&&status!=="activating"){setStatus("ready")}var schedule=window.requestIdleCallback||function(callback){return window.setTimeout(function(){callback({didTimeout:false,timeRemaining:function(){return 0}})},4000)};schedule(function(){var active=readyRegistration.active;if(active){active.postMessage({type:"PRECACHE_ASSETS"})}});document.addEventListener("visibilitychange",function(){if(document.visibilityState==="visible"){checkForUpdate()}});window.addEventListener("online",checkForUpdate);if(typeof window.setInterval==="function"){window.setInterval(checkForUpdate,UPDATE_CHECK_INTERVAL_MS)}}).catch(function(){setStatus("error")})})})();`,
          }}
        />
      </body>
    </html>
  );
}
