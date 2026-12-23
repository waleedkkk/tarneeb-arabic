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
        <meta name="theme-color" content={APP_COLORS.ink} />

        {/* iOS Add to Home Screen support. */}
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="طرنيب" />

        <ScrollViewStyleReset />

        {/* شاشة تحميل فورية للتحميل البارد: تُرسم قبل أي JS (الحزمة ~3.5MB
            + الخطوط)، بخلفية الثيم نفسها حتى لا تومض شاشة بيضاء، وتُزال من
            _layout عند بوابة الجاهزية نفسها التي تخفي شاشة البداية.
            ملاحظة: نص عادي لا dangerouslySetInnerHTML حتى لا يلتبس على
            مستخرج سكربت الـPWA في tests/pwa-update.test.ts. */}
        <style>{`html,body{background:${APP_COLORS.ink}}#boot-loader{position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:${APP_COLORS.ink};color:${APP_COLORS.cream};font-family:system-ui,"Segoe UI",Tahoma,Arial,sans-serif}#boot-loader .ring{width:46px;height:46px;border-radius:50%;border:4px solid rgba(255,248,231,.22);border-top-color:${APP_COLORS.gold};animation:boot-spin 0.9s linear infinite}@keyframes boot-spin{to{transform:rotate(360deg)}}#boot-loader .t{font-size:19px;font-weight:700}#boot-loader .s{font-size:13px;opacity:.75}`}</style>
      </head>
      <body>
        <div id="boot-loader" role="status" aria-live="polite">
          <div className="ring" />
          <div className="t">جارٍ تحميل طرنيب…</div>
          <div className="s">ثوانٍ ويبدأ اللعب</div>
        </div>
        <noscript>
          <div style={{ padding: 24, textAlign: "center", color: APP_COLORS.cream }}>
            تتطلب اللعبة تفعيل الجافاسكربت في المتصفح.
          </div>
        </noscript>
        {children}
        <script
          dangerouslySetInnerHTML={{
            __html: `Object.defineProperty(globalThis,"__EXPO_ROUTER_HYDRATE__",{configurable:false,get:function(){return false},set:function(){}});(function(){if(!("serviceWorker" in navigator)){return}var listeners=[];var registration=null;var status="idle";var hadController=Boolean(navigator.serviceWorker.controller);var reloading=false;var activationRequested=false;function setStatus(value){if(status===value){return}status=value;listeners.slice().forEach(function(listener){try{listener(value)}catch(error){setTimeout(function(){throw error},0)}})}function subscribe(listener){if(typeof listener!=="function"){return function(){}}listeners.push(listener);listener(status);return function(){var index=listeners.indexOf(listener);if(index>=0){listeners.splice(index,1)}}}function activate(){if(status!=="update-available"){return}activationRequested=true;setStatus("activating");var waiting=registration&&registration.waiting;if(waiting){waiting.postMessage({type:"SKIP_WAITING"})}else if(registration){registration.update().catch(function(){setStatus("update-available")})}}globalThis.__TAR_NEEB_PWA_UPDATE__=Object.freeze({getStatus:function(){return status},subscribe:subscribe,activate:activate});window.addEventListener("load",function(){navigator.serviceWorker.addEventListener("controllerchange",function(){if(!hadController||(!activationRequested&&status!=="update-available")||reloading){return}reloading=true;setStatus("activating");window.location.reload()});navigator.serviceWorker.register("/sw.js",{updateViaCache:"none"}).then(function(nextRegistration){registration=nextRegistration;setStatus(hadController?"ready":"installing");function trackInstalling(worker){if(!worker){if(hadController&&nextRegistration.waiting){setStatus("update-available")}return}function report(){if(worker.state==="installed"){setStatus(hadController?"update-available":"ready")}}worker.addEventListener("statechange",report);report()}nextRegistration.addEventListener("updatefound",function(){trackInstalling(nextRegistration.installing)});trackInstalling(nextRegistration.installing);return navigator.serviceWorker.ready}).then(function(readyRegistration){registration=readyRegistration;if(status!=="update-available"&&status!=="activating"){setStatus("ready")}var schedule=window.requestIdleCallback||function(callback){return window.setTimeout(function(){callback({didTimeout:false,timeRemaining:function(){return 0}})},1000)};schedule(function(){var active=readyRegistration.active;if(active){active.postMessage({type:"PRECACHE_ASSETS"})}});document.addEventListener("visibilitychange",function(){if(document.visibilityState==="visible"&&registration){registration.update().catch(function(){})}})}).catch(function(){setStatus("error")})})})();`,
          }}
        />
      </body>
    </html>
  );
}
