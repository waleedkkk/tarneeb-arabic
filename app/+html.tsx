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
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <meta name="google" content="notranslate" />
        <meta
          name="description"
          content="لعبة طرنيب العربية: اجمع اللمم، ارفع الطلب، وكن أول من يصل إلى الهدف."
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
      </head>
      <body>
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
