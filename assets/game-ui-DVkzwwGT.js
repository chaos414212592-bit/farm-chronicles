import"./index-e2Vnow9e.js";import{B as rt,E as on,G as cn,H as ln,I as i,J as a,K as o,O as s,U as c,X as l,Y as u,f as d,g as f,h as p,n as m,p as h,q as g,t as _,y as v}from"./game-data-Cbmdfeq0.js";import{At as y,Ct as b,Ot as x,St as S,_ as C,a as w,b as T,bt as E,dt as D,ft as O,g as k,gt as A,h as ee,ht as te,it as ne,kt as j,lt as re,m as ie,mt as ae,u as oe,vt as se,x as ce,xt as le,y as ue,yt as de}from"./game-engine-D9FOwXxm.js";var et=`farm_chronicles_muted`,M=null,N=function(){try{return localStorage.getItem(et)===`1`}catch{return!1}}(),tt=!1;function nt(){if(N||typeof window>`u`)return null;let e=window.AudioContext||window.webkitAudioContext;if(!e)return null;if(!M)try{M=new e}catch{return null}return M.state===`suspended`&&M.resume().catch(()=>{}),M}(function(){if(tt||typeof window>`u`)return;tt=!0;let e=()=>{N||nt()};window.addEventListener(`pointerdown`,e,{passive:!0,capture:!0}),window.addEventListener(`keydown`,e,{passive:!0,capture:!0})})();function P(e,{type:t=`triangle`,dur:n=.11,gain:r=.06,delay:i=0,endFreq:a=null}={}){let o=nt();if(o)try{let s=o.currentTime+i,c=o.createOscillator(),l=o.createGain();c.type=t,c.frequency.setValueAtTime(e,s),a&&a>0&&c.frequency.exponentialRampToValueAtTime(a,s+n),l.gain.setValueAtTime(1e-4,s),l.gain.linearRampToValueAtTime(r,s+.012),l.gain.exponentialRampToValueAtTime(1e-4,s+n),c.connect(l),l.connect(o.destination),c.start(s),c.stop(s+n+.02)}catch{}}var F=[523.25,587.33,659.25,783.99,880,1046.5],e={isMuted(){return N},toggleMute(){return N=!N,function(e){try{localStorage.setItem(et,e?`1`:`0`)}catch{}}(N),N||(nt(),this.tap()),N},tap(){P(420,{type:`sine`,dur:.055,gain:.04,endFreq:310})},assign(e=1){let t=Math.max(1,Math.min(4,e));for(let e=0;e<t;e++)P(F[e%F.length],{type:`triangle`,dur:.11,gain:.055,delay:e*.055})},unassign(){P(440,{type:`triangle`,dur:.08,gain:.045,endFreq:330})},plant(){P(392,{type:`triangle`,dur:.09,gain:.05,delay:0,endFreq:493.88}),P(587.33,{type:`sine`,dur:.11,gain:.045,delay:.065})},manure(){P(196,{type:`sine`,dur:.12,gain:.065,endFreq:146.83}),P(329.63,{type:`triangle`,dur:.1,gain:.04,delay:.06})},water(){P(480,{type:`sine`,dur:.12,gain:.048,delay:0,endFreq:720}),P(660,{type:`sine`,dur:.13,gain:.04,delay:.06,endFreq:880})},harvest(){[F[0],F[2],F[3],F[5]].forEach((e,t)=>{P(e,{type:`triangle`,dur:.18,gain:.058,delay:t*.065})})},upgrade(){[392,523.25,659.25,783.99,1046.5].forEach((e,t)=>{P(e,{type:`triangle`,dur:.24,gain:.06,delay:t*.07})})},error(){P(220,{type:`sine`,dur:.09,gain:.055,delay:0,endFreq:185}),P(185,{type:`sine`,dur:.11,gain:.05,delay:.09,endFreq:155})}},it={春:`spring`,夏:`summer`,秋:`autumn`,冬:`winter`,spring:`spring`,summer:`summer`,autumn:`autumn`,winter:`winter`};function at(e){return it[e]||`spring`}var ot={"sound-on":`<path d="M3.5 8v4h3l4 3.2V4.8L6.5 8h-3z" fill="currentColor" fill-opacity="0.16"/><path d="M13.4 7.4a3.8 3.8 0 0 1 0 5.2"/><path d="M15.6 5.2a6.8 6.8 0 0 1 0 9.6"/>`,"sound-off":`<path d="M3.5 8v4h3l4 3.2V4.8L6.5 8h-3z" fill="currentColor" fill-opacity="0.12"/><path d="M13.5 7.5l4 5m0-5l-4 5"/>`,pause:`<rect x="5" y="4" width="3.5" height="12" rx="1" fill="currentColor" fill-opacity="0.18"/><rect x="11.5" y="4" width="3.5" height="12" rx="1" fill="currentColor" fill-opacity="0.18"/>`,play:`<path d="M6 4.4l10 5.6-10 5.6V4.4z" fill="currentColor" fill-opacity="0.18"/>`,"speed-2x":`<path d="M3.5 5.2l5.8 4.8-5.8 4.8V5.2z" fill="currentColor" fill-opacity="0.16"/><path d="M10.7 5.2l5.8 4.8-5.8 4.8V5.2z" fill="currentColor" fill-opacity="0.16"/>`,"speed-4x":`<path d="M2.5 5.6l4.6 4.4-4.6 4.4"/><path d="M7.6 5.6l4.6 4.4-4.6 4.4"/><path d="M12.7 5.6l4.6 4.4-4.6 4.4"/>`,"season-spring":`<path d="M10 17v-7.5"/><path d="M10 10.5C9.8 6.5 6.8 4.2 3.8 4.8c-.2 3.2 2.2 5.7 6.2 5.7z" fill="currentColor" fill-opacity="0.18"/><path d="M10 12.2c.3-3.6 3-5.8 6.2-5.2.1 3-2.1 5.2-6.2 5.2z" fill="currentColor" fill-opacity="0.14"/><path d="M6 17h8"/>`,"season-summer":`<circle cx="10" cy="10" r="3.6" fill="currentColor" fill-opacity="0.2"/><path d="M10 2.5v2.2m0 10.6v2.2M2.5 10h2.2m10.6 0h2.2M4.7 4.7l1.6 1.6m7.4 7.4l1.6 1.6m0-10.6l-1.6 1.6m-7.4 7.4l-1.6 1.6"/>`,"season-autumn":`<path d="M4.5 16.5C7 13.5 11.2 9 15.5 3.8"/><path d="M11 6.2c-.3-1.8.8-3 2.6-3.2-.1 1.8-1 2.9-2.6 3.2z" fill="currentColor" fill-opacity="0.18"/><path d="M8.5 9.2c-.3-1.8.8-3 2.6-3.2-.1 1.8-1 2.9-2.6 3.2z" fill="currentColor" fill-opacity="0.18"/><path d="M13.2 8.4c1.8-.2 3 .8 3.1 2.6-1.7.1-2.8-.8-3.1-2.6z" fill="currentColor" fill-opacity="0.18"/><path d="M10.4 11.4c1.8-.2 3 .8 3.1 2.6-1.7.1-2.8-.8-3.1-2.6z" fill="currentColor" fill-opacity="0.18"/>`,"season-winter":`<path d="M10 2.5v15M3.5 6.2l13 7.6M16.5 6.2l-13 7.6"/><path d="M8.2 4.3L10 6l1.8-1.7M8.2 15.7L10 14l1.8 1.7"/><path d="M4.6 8.8l2.2-.5-.4-2.2M15.4 11.2l-2.2.5.4 2.2"/><path d="M15.4 8.8l-2.2-.5.4-2.2M4.6 11.2l2.2.5-.4 2.2"/>`,"weather-sun":`<circle cx="10" cy="10" r="3.4" fill="currentColor" fill-opacity="0.18"/><path d="M10 3v1.8m0 10.4V17M3 10h1.8m10.4 0H17M5.1 5.1l1.3 1.3m7.2 7.2l1.3 1.3m0-9.8l-1.3 1.3m-7.2 7.2l-1.3 1.3"/>`,"weather-rain":`<path d="M5.5 11.5h9a3 3 0 0 0 .4-5.97A4.2 4.2 0 0 0 6.8 5.2a2.8 2.8 0 0 0-1.3 6.3z" fill="currentColor" fill-opacity="0.14"/><path d="M6.8 14l-1.1 2.8M10.3 14l-1.1 2.8M13.8 14l-1.1 2.8"/>`,"weather-snow":`<path d="M5.5 11.5h9a3 3 0 0 0 .4-5.97A4.2 4.2 0 0 0 6.8 5.2a2.8 2.8 0 0 0-1.3 6.3z" fill="currentColor" fill-opacity="0.14"/><circle cx="6.8" cy="14.8" r="0.9" fill="currentColor" stroke="none"/><circle cx="10.2" cy="16.2" r="0.9" fill="currentColor" stroke="none"/><circle cx="13.5" cy="14.6" r="0.9" fill="currentColor" stroke="none"/>`,"weather-drought":`<circle cx="10" cy="6.6" r="2.6" fill="currentColor" fill-opacity="0.22"/><path d="M10 2.2v1M5.6 6.6h-1.2m11.2 0h-1.2M6.8 3.6l-.8-.8m7.2.8l.8-.8"/><path d="M2.8 13.4h14.4"/><path d="M6.5 13.4l1.5 2-1 2.1M13 13.4l-1.4 2.2 1.2 1.9"/>`,grain:`<path d="M10 17V4.5"/><path d="M10 6.5C8 6.2 6.8 5 7 3.2c1.8.2 3 1.4 3 3.3z" fill="currentColor" fill-opacity="0.18"/><path d="M10 6.5c2-.3 3.2-1.5 3-3.3-1.8.2-3 1.4-3 3.3z" fill="currentColor" fill-opacity="0.18"/><path d="M10 10.2C7.8 9.9 6.5 8.6 6.7 6.8c2 .2 3.3 1.5 3.3 3.4z" fill="currentColor" fill-opacity="0.16"/><path d="M10 10.2c2.2-.3 3.5-1.6 3.3-3.4-2 .2-3.3 1.5-3.3 3.4z" fill="currentColor" fill-opacity="0.16"/><path d="M10 13.8c-2-.3-3.2-1.5-3-3.2 1.8.2 3 1.4 3 3.2z" fill="currentColor" fill-opacity="0.14"/><path d="M10 13.8c2-.3 3.2-1.5 3-3.2-1.8.2-3 1.4-3 3.2z" fill="currentColor" fill-opacity="0.14"/>`,workpoints:`<rect x="3.5" y="4" width="13" height="12" rx="1.8" fill="currentColor" fill-opacity="0.12"/><path d="M3.5 8.2h13M7.5 4v12M12.5 4v12"/><circle cx="7.5" cy="6.1" r="1" fill="currentColor" stroke="none"/><circle cx="12.5" cy="11.2" r="1" fill="currentColor" stroke="none"/><circle cx="7.5" cy="13.4" r="1" fill="currentColor" stroke="none"/>`,manure:`<path d="M4.2 10.2h11.6l-1.5 5.6a1.4 1.4 0 0 1-1.35 1H7.05a1.4 1.4 0 0 1-1.35-1l-1.5-5.6z" fill="currentColor" fill-opacity="0.16"/><path d="M5.5 10.2c.6-2.2 2.2-3.2 4.5-3.2s3.9 1 4.5 3.2"/><path d="M7.6 10.2l.7 6.4M12.4 10.2l-.7 6.4M5.4 13.4h9.2"/><path d="M8.5 5.2l.8-1.6M11.6 5.2l-.6-1.6"/>`,morale:`<path d="M10 2.8l2 4.6 5 .5-3.8 3.3 1.1 4.9L10 13.5l-4.3 2.6 1.1-4.9L3 7.9l5-.5 2-4.6z" fill="currentColor" fill-opacity="0.18"/>`,"red-flag":`<path d="M4.8 3v14.2"/><path d="M4.8 4.2c2.8-1.1 5.4.9 8.2-.2 1.1-.4 2-.5 2.7-.2v6.6c-.8-.3-1.7-.2-2.7.2-2.8 1.1-5.4-.9-8.2.2V4.2z" fill="currentColor" fill-opacity="0.22"/>`,milestone:`<rect x="3.5" y="3.5" width="13" height="13" rx="2" fill="currentColor" fill-opacity="0.12"/><path d="M10 6.2l1.1 2.4 2.6.3-2 1.7.6 2.5L10 11.7l-2.3 1.4.6-2.5-2-1.7 2.6-.3L10 6.2z" fill="currentColor" fill-opacity="0.24"/>`,"cam-pan":`<path d="M10 3v14M3 10h14"/><path d="M7.6 5.4L10 3l2.4 2.4M7.6 14.6L10 17l2.4-2.4"/><path d="M5.4 7.6L3 10l2.4 2.4M14.6 7.6L17 10l-2.4 2.4"/>`,"cam-orbit":`<path d="M15.8 7.2A6.5 6.5 0 1 0 16.4 11"/><path d="M13 7.4h3.2V4.2"/><circle cx="10" cy="10" r="1.8" fill="currentColor" fill-opacity="0.2"/>`,"cam-rot-l":`<path d="M5.2 7.5A6 6 0 1 1 6 14.2"/><path d="M4.2 4.3v3.5h3.5"/>`,"cam-rot-r":`<path d="M14.8 7.5A6 6 0 1 0 14 14.2"/><path d="M15.8 4.3v3.5h-3.5"/>`,"cam-reset":`<circle cx="10" cy="10" r="4.5" fill="currentColor" fill-opacity="0.12"/><circle cx="10" cy="10" r="1.2" fill="currentColor" stroke="none"/><path d="M10 2.5v2.5m0 10v2.5M2.5 10H5m10 0h2.5"/>`,"zoom-in":`<path d="M10 4.5v11M4.5 10h11"/>`,"zoom-out":`<path d="M4.5 10h11"/>`,"arrow-left":`<path d="M15.5 10h-11m0 0l4.5-4.5M4.5 10l4.5 4.5"/>`,"arrow-right":`<path d="M4.5 10h11m0 0L11 5.5m4.5 4.5L11 14.5"/>`,close:`<path d="M5.2 5.2l9.6 9.6m0-9.6l-9.6 9.6"/>`,"chevron-down":`<path d="M5.2 7.6L10 12.6l4.8-5"/>`,"chevron-up":`<path d="M5.2 12.4L10 7.4l4.8 5"/>`,locate:`<path d="M10 17s5-4.6 5-8.5a5 5 0 1 0-10 0C5 12.4 10 17 10 17z" fill="currentColor" fill-opacity="0.16"/><circle cx="10" cy="8.5" r="1.8"/>`,"enter-door":`<path d="M4.5 17V8.2a5.5 5.5 0 0 1 11 0V17" fill="currentColor" fill-opacity="0.12"/><path d="M3 17h14"/><path d="M8.5 11.5h4.2m0 0l-1.8-1.8m1.8 1.8l-1.8 1.8"/>`,"tab-ledger":`<rect x="4" y="3.2" width="12" height="13.6" rx="1.6" fill="currentColor" fill-opacity="0.14"/><path d="M7 3.2v13.6M4 6.8h3M4 10h3M4 13.2h3"/><path d="M9.5 7.5h4M9.5 10.5h4M9.5 13.5h2.6"/>`,"tab-contest":`<path d="M4.5 3v14"/><path d="M4.5 4.2l11.5 3.3-11.5 3.8V4.2z" fill="currentColor" fill-opacity="0.22"/><path d="M3 17h4"/>`,"tab-tech":`<path d="M7.5 3.5h5M8.5 3.5v4l-3.6 6.2a1.8 1.8 0 0 0 1.55 2.7h7.1a1.8 1.8 0 0 0 1.55-2.7l-3.6-6.2v-4"/><path d="M6.4 12.2h7.2l1.3 2.2a1.2 1.2 0 0 1-1.05 1.8h-7.7a1.2 1.2 0 0 1-1.05-1.8l1.3-2.2z" fill="currentColor" fill-opacity="0.18"/>`,"tab-chronicle":`<path d="M5.5 4.2h9a1.8 1.8 0 0 1 0 3.6h-1.2v8a1.8 1.8 0 0 1-1.8 1.8H5.5a1.8 1.8 0 0 1-1.8-1.8V6a1.8 1.8 0 0 1 1.8-1.8z" fill="currentColor" fill-opacity="0.14"/><path d="M6.6 8.5h4M6.6 11.5h4M6.6 14.5h2.4"/><path d="M13.3 7.8V6a1.8 1.8 0 0 1 1.8-1.8"/>`,soil:`<path d="M3 11.5c2.2-1.2 4.4-1.2 7 0s4.8 1.2 7 0"/><path d="M3 15c2.2-1.2 4.4-1.2 7 0s4.8 1.2 7 0"/><path d="M4.2 8.2c2-1 4-1 5.8 0s3.8 1 5.8 0"/><circle cx="6.5" cy="5.2" r="0.9" fill="currentColor" stroke="none"/><circle cx="11" cy="4.4" r="0.9" fill="currentColor" stroke="none"/><circle cx="14.2" cy="5.6" r="0.8" fill="currentColor" stroke="none"/>`,"water-drop":`<path d="M10 3.2C7.4 6.8 5.2 9.4 5.2 12a4.8 4.8 0 0 0 9.6 0c0-2.6-2.2-5.2-4.8-8.8z" fill="currentColor" fill-opacity="0.18"/><path d="M8.2 12.6a2 2 0 0 0 1.8 1.8"/>`,"manure-apply":`<path d="M4 9.5h8.5l-1 4.2a1.2 1.2 0 0 1-1.15.9H6.15a1.2 1.2 0 0 1-1.15-.9L4 9.5z" fill="currentColor" fill-opacity="0.16"/><path d="M5.2 9.5c.4-1.6 1.6-2.4 3-2.4s2.6.8 3 2.4"/><path d="M14.5 5.5v4.5m-2.2-2.2h4.4"/><circle cx="14.5" cy="14" r="0.9" fill="currentColor" stroke="none"/><circle cx="16.5" cy="15.8" r="0.8" fill="currentColor" stroke="none"/>`,workers:`<circle cx="8" cy="6.6" r="2.4" fill="currentColor" fill-opacity="0.16"/><path d="M3.5 16.2c.4-2.8 2.2-4.4 4.5-4.4s4.1 1.6 4.5 4.4"/><circle cx="14" cy="7.6" r="1.9" fill="currentColor" fill-opacity="0.12"/><path d="M13.2 12.2c1.8.3 3 1.6 3.4 4"/>`,"fill-all":`<circle cx="7.5" cy="7" r="2.2" fill="currentColor" fill-opacity="0.16"/><path d="M3.5 15.8c.4-2.4 1.9-3.8 4-3.8s3.6 1.4 4 3.8"/><path d="M14.5 5.5v6m-3-3h6"/>`,upgrade:`<path d="M4 11.2L10 5.8l6 5.4"/><path d="M6.2 16v-5.2h7.6V16" fill="currentColor" fill-opacity="0.14"/><path d="M10 14.5V9.5m0 0l-1.8 1.8m1.8-1.8l1.8 1.8"/>`,"tired-alert":`<path d="M10 3.2L2.8 15.8a1.2 1.2 0 0 0 1.05 1.8h12.3a1.2 1.2 0 0 0 1.05-1.8L10 3.2z" fill="currentColor" fill-opacity="0.16"/><path d="M10 8v3.8"/><circle cx="10" cy="14.4" r="0.95" fill="currentColor" stroke="none"/>`,detail:`<rect x="3.5" y="3.5" width="13" height="13" rx="2" fill="currentColor" fill-opacity="0.12"/><path d="M6.8 7.5h6.4M6.8 10.5h6.4M6.8 13.5h4"/>`,ox:`<path d="M3.2 5.4c.5 2.4 2.2 3.6 4.2 3.4M16.8 5.4c-.5 2.4-2.2 3.6-4.2 3.4"/><path d="M6.2 8.8c0-1.4 1.6-2.2 3.8-2.2s3.8.8 3.8 2.2l-.7 5.2a2.2 2.2 0 0 1-2.18 1.9H9.08a2.2 2.2 0 0 1-2.18-1.9l-.7-5.2z" fill="currentColor" fill-opacity="0.16"/><circle cx="8.4" cy="10.4" r="0.7" fill="currentColor" stroke="none"/><circle cx="11.6" cy="10.4" r="0.7" fill="currentColor" stroke="none"/><path d="M8.5 13.8h3"/>`,"crop-wheat":`<path d="M10 17V4.2"/><path d="M10 7.4C7.8 7 6.8 5.6 7 4c1.8.3 3 1.6 3 3.4z" fill="currentColor" fill-opacity="0.18"/><path d="M10 7.4c2.2-.4 3.2-1.8 3-3.4-1.8.3-3 1.6-3 3.4z" fill="currentColor" fill-opacity="0.18"/><path d="M10 11.4c-2.2-.4-3.2-1.8-3-3.4 1.8.3 3 1.6 3 3.4z" fill="currentColor" fill-opacity="0.16"/><path d="M10 11.4c2.2-.4 3.2-1.8 3-3.4-1.8.3-3 1.6-3 3.4z" fill="currentColor" fill-opacity="0.16"/><path d="M7.2 15.6c.8-.9 1.7-1.4 2.8-1.4s2 .5 2.8 1.4"/>`,"crop-dwarf_wheat":`<path d="M10 16.8V7.2"/><path d="M6.5 16.8h7"/><path d="M10 8.8c-2.6-.3-4-1.7-3.6-3.6 2.2.2 3.6 1.6 3.6 3.6z" fill="currentColor" fill-opacity="0.22"/><path d="M10 8.8c2.6-.3 4-1.7 3.6-3.6-2.2.2-3.6 1.6-3.6 3.6z" fill="currentColor" fill-opacity="0.22"/><path d="M10 12.6c-2.6-.3-4-1.7-3.6-3.4 2.2.2 3.6 1.5 3.6 3.4z" fill="currentColor" fill-opacity="0.18"/><path d="M10 12.6c2.6-.3 4-1.7 3.6-3.4-2.2.2-3.6 1.5-3.6 3.4z" fill="currentColor" fill-opacity="0.18"/>`,"crop-rice":`<path d="M6.2 16.8c.2-6 2.8-10.8 7.6-12"/><path d="M13.8 4.8c2.2.4 3 2.4 2.2 4.6"/><circle cx="13.8" cy="7" r="1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="9.4" r="1" fill="currentColor" stroke="none"/><circle cx="11.5" cy="6.6" r="1" fill="currentColor" stroke="none"/><path d="M6.6 13.8c-1.8-.8-2.8-2.2-3-4"/>`,"crop-hybrid_rice":`<path d="M9.6 16.8c-.2-5.4-1.8-9.2-5.4-11.2"/><path d="M10.4 16.8c.2-5.8 2.2-10 6-11.6"/><circle cx="5.2" cy="7.6" r="1.05" fill="currentColor" stroke="none"/><circle cx="4.2" cy="10.2" r="1.05" fill="currentColor" stroke="none"/><circle cx="15.2" cy="7.4" r="1.05" fill="currentColor" stroke="none"/><circle cx="16.2" cy="10" r="1.05" fill="currentColor" stroke="none"/><circle cx="13.2" cy="5.8" r="1" fill="currentColor" stroke="none"/><path d="M7.5 16.8h5"/>`,"crop-soybean":`<path d="M5 14.5C4.6 10.2 8.6 5.2 14.8 4.6c.4 4.8-3.4 9.8-9.8 9.9z" fill="currentColor" fill-opacity="0.16"/><circle cx="8" cy="12" r="1.15" fill="currentColor" stroke="none"/><circle cx="10.6" cy="9.6" r="1.15" fill="currentColor" stroke="none"/><circle cx="13" cy="7.2" r="1.05" fill="currentColor" stroke="none"/><path d="M12.5 14.5c1.5-1.2 3.2-1.4 4.5-.6-.6 1.8-2.2 2.6-4.5.6z" fill="currentColor" fill-opacity="0.16"/>`,"tier-strong":`<path d="M10 3.2l2 4.3 4.7.5-3.5 3.1 1 4.6L10 13.3l-4.2 2.4 1-4.6-3.5-3.1 4.7-.5 2-4.3z" fill="currentColor" fill-opacity="0.22"/>`,"tier-half":`<path d="M5.5 16.2l3.8-3.8"/><path d="M9.3 12.4c3.8-.6 6.2-3.4 5.7-7-2.6-.5-5.6 1.2-6.5 4.2" fill="currentColor" fill-opacity="0.16"/>`,"tier-tech":`<path d="M3.5 6.2c2.2-.8 4.5-.6 6.5.8 2-1.4 4.3-1.6 6.5-.8v9.2c-2.2-.8-4.5-.6-6.5.8-2-1.4-4.3-1.6-6.5-.8V6.2z" fill="currentColor" fill-opacity="0.14"/><path d="M10 7v9.2"/><path d="M10 5V2.8"/>`,"tier-elder":`<path d="M2.8 11.4L10 5.6l7.2 5.8c-2.2 1-4.6 1.4-7.2 1.4s-5-.4-7.2-1.4z" fill="currentColor" fill-opacity="0.18"/><path d="M7.5 12.8c.6 1.8 1.5 2.8 2.5 2.8s1.9-1 2.5-2.8"/>`,"status-sick":`<rect x="3.5" y="3.5" width="13" height="13" rx="3" fill="currentColor" fill-opacity="0.14"/><path d="M10 6.5v7M6.5 10h7"/>`,plow:`<path d="M3.5 6.5h3.5l3 6.5h6.5"/><path d="M11 13c1.6-1.8 3.6-2.5 5.5-2.2-1 2.4-2.8 3.8-5.5 4.2H7.2l2.8-2z" fill="currentColor" fill-opacity="0.18"/><circle cx="6.2" cy="14.2" r="1.8" fill="currentColor" fill-opacity="0.14"/>`,granary:`<path d="M3.5 9.2L10 4l6.5 5.2H3.5z" fill="currentColor" fill-opacity="0.2"/><path d="M5 9.2V16h10V9.2" fill="currentColor" fill-opacity="0.12"/><path d="M3.2 16h13.6M8.2 16v-3.8a1.8 1.8 0 0 1 3.6 0V16"/>`,wheat:`<path d="M10 17V4.2"/><path d="M10 7.4C7.8 7 6.8 5.6 7 4c1.8.3 3 1.6 3 3.4z" fill="currentColor" fill-opacity="0.18"/><path d="M10 7.4c2.2-.4 3.2-1.8 3-3.4-1.8.3-3 1.6-3 3.4z" fill="currentColor" fill-opacity="0.18"/><path d="M10 11.4c-2.2-.4-3.2-1.8-3-3.4 1.8.3 3 1.6 3 3.4z" fill="currentColor" fill-opacity="0.16"/><path d="M10 11.4c2.2-.4 3.2-1.8 3-3.4-1.8.3-3 1.6-3 3.4z" fill="currentColor" fill-opacity="0.16"/><path d="M7.2 15.6c.8-.9 1.7-1.4 2.8-1.4s2 .5 2.8 1.4"/>`,rice:`<path d="M9.6 16.8c-.2-5.4-1.8-9.2-5.4-11.2"/><path d="M10.4 16.8c.2-5.8 2.2-10 6-11.6"/><circle cx="5.2" cy="7.6" r="1.05" fill="currentColor" stroke="none"/><circle cx="4.2" cy="10.2" r="1.05" fill="currentColor" stroke="none"/><circle cx="15.2" cy="7.4" r="1.05" fill="currentColor" stroke="none"/><circle cx="16.2" cy="10" r="1.05" fill="currentColor" stroke="none"/><path d="M7.5 16.8h5"/>`,well:`<path d="M5 16.5V9.5h4.2v7" fill="currentColor" fill-opacity="0.16"/><path d="M3.5 16.5h13"/><path d="M9.2 11h3.2c1.4 0 2.4.8 2.6 2.2"/><path d="M7.1 9.5V5.8h4.4"/><circle cx="15.2" cy="15.1" r="0.85" fill="currentColor" stroke="none"/>`,tractor:`<rect x="7" y="6.8" width="7.2" height="4.8" rx="1.2" fill="currentColor" fill-opacity="0.18"/><path d="M12.5 6.8V4.2h1.4"/><path d="M7 8.4L3.5 6.4m0 0h1.8"/><circle cx="10.2" cy="13.8" r="2.8" fill="currentColor" fill-opacity="0.14"/><circle cx="15.4" cy="14.6" r="1.6"/>`,"check-seal":`<rect x="3.2" y="3.2" width="13.6" height="13.6" rx="2.4" fill="currentColor" fill-opacity="0.16"/><path d="M6.5 10.2l2.3 2.4 4.8-5.2"/>`,"circle-open":`<circle cx="10" cy="10" r="5.6"/>`,"dispatch-bell":`<path d="M4.2 8.4h2.8l6.8-3.8v10.8L7 11.6H4.2a1 1 0 0 1-1-1V9.4a1 1 0 0 1 1-1z" fill="currentColor" fill-opacity="0.18"/><path d="M6.4 11.6l1.1 4.2"/><path d="M16 7.8a3.2 3.2 0 0 1 0 4.4"/>`,abacus:`<rect x="3.2" y="4" width="13.6" height="12" rx="1.6" fill="currentColor" fill-opacity="0.12"/><path d="M3.2 8h13.6M6.8 4v12M10 4v12M13.2 4v12"/><circle cx="6.8" cy="6" r="0.95" fill="currentColor" stroke="none"/><circle cx="10" cy="10.8" r="0.95" fill="currentColor" stroke="none"/><circle cx="13.2" cy="13.2" r="0.95" fill="currentColor" stroke="none"/>`,"relief-sack":`<path d="M7.5 5.8L6.2 3.4h7.6l-1.3 2.4" fill="currentColor" fill-opacity="0.14"/><path d="M6.8 6.2h6.4c2 1.8 2.8 4.4 2.4 7.4a2.6 2.6 0 0 1-2.6 2.6H7a2.6 2.6 0 0 1-2.6-2.6c-.4-3 .4-5.6 2.4-7.4z" fill="currentColor" fill-opacity="0.16"/><path d="M7.8 6.2h4.4M10 9.4v3.8M8.4 11.2h3.2"/>`,"red-handprint":`<rect x="3" y="3" width="14" height="14" rx="2.6" fill="currentColor" fill-opacity="0.14"/><path d="M7.2 13.6c-.6-1.4-.4-3.8.6-5.2a3.2 3.2 0 0 1 5.2.6c.8 1.4.8 3.4 0 4.8"/><path d="M9.4 13.8c-.4-1-.3-2.6.4-3.4a1.4 1.4 0 0 1 2.2.4c.4.9.3 2.2-.2 3"/><path d="M10.4 11.4v1.4"/>`,"speaker-badge":`<circle cx="10" cy="7.2" r="2.6" fill="currentColor" fill-opacity="0.18"/><path d="M4.8 16c.6-2.8 2.6-4.2 5.2-4.2s4.6 1.4 5.2 4.2"/><rect x="2.8" y="2.8" width="14.4" height="14.4" rx="3" stroke-opacity="0.45"/>`,"tab-build":`<path d="M4 16V4.2h3.2v8.6h8.8V16H4z" fill="currentColor" fill-opacity="0.18"/><path d="M5.6 7h1.4M5.6 9.8h1.4M10.2 14.4v1.4M13 14.4v1.4"/><path d="M11.6 4.2l4.2 4.2-2.2 2.2-4.2-4.2 2.2-2.2z" fill="currentColor" fill-opacity="0.22"/><path d="M11.4 8.6l-2 2"/>`,move:`<path d="M10 2.8v14.4M2.8 10h14.4"/><path d="M7.6 5.2L10 2.8l2.4 2.4M7.6 14.8L10 17.2l2.4-2.4"/><path d="M5.2 7.6L2.8 10l2.4 2.4M14.8 7.6L17.2 10l-2.4 2.4"/><rect x="8.2" y="8.2" width="3.6" height="3.6" rx="0.7" fill="currentColor" fill-opacity="0.22"/>`,rotate:`<path d="M15.6 8.2A6 6 0 1 0 14.4 14"/><path d="M15.8 4.2v4.2h-4.2"/><rect x="7.8" y="7.8" width="4.4" height="4.4" rx="0.9" fill="currentColor" fill-opacity="0.18"/>`,trash:`<path d="M4.2 6h11.6"/><path d="M7.8 6V4.2a1 1 0 0 1 1-1h2.4a1 1 0 0 1 1 1V6"/><path d="M5.6 6l.9 9.8a1.4 1.4 0 0 0 1.4 1.2h4.2a1.4 1.4 0 0 0 1.4-1.2L14.4 6" fill="currentColor" fill-opacity="0.14"/><path d="M8.4 9.2v4.8M11.6 9.2v4.8"/>`,road:`<path d="M6.8 3.2L3.6 16.8h12.8L13.2 3.2H6.8z" fill="currentColor" fill-opacity="0.14"/><path d="M10 5.4v2.2M10 9.6v2.4M10 14v2"/><path d="M5.4 9.2h2.2M12.4 12.6h2.2"/>`,dorm:`<path d="M2.8 9.6L10 4l7.2 5.6" fill="currentColor" fill-opacity="0.18"/><path d="M4.5 9.6V16.4h11V9.6" fill="currentColor" fill-opacity="0.12"/><path d="M3 16.4h14"/><path d="M8.4 16.4v-4h3.2v4"/><rect x="5.8" y="11" width="1.6" height="1.8" rx="0.3" fill="currentColor" stroke="none"/><rect x="12.6" y="11" width="1.6" height="1.8" rx="0.3" fill="currentColor" stroke="none"/>`,threshing:`<ellipse cx="10" cy="13.4" rx="6.8" ry="3.2" fill="currentColor" fill-opacity="0.14"/><rect x="6.6" y="6.8" width="6.8" height="4.4" rx="1.6" fill="currentColor" fill-opacity="0.22"/><path d="M10 4.4v9M13.4 9h2.8"/>`,check:`<circle cx="10" cy="10" r="6.8" fill="currentColor" fill-opacity="0.14" stroke="none"/><path d="M5.2 10.4l3.2 3.4 6.6-7.2"/>`,lock:`<rect x="4.8" y="9" width="10.4" height="7.4" rx="1.6" fill="currentColor" fill-opacity="0.16"/><path d="M7 9V6.8a3 3 0 0 1 6 0V9"/><circle cx="10" cy="12.6" r="1" fill="currentColor" stroke="none"/>`,hq:`<path d="M2.6 9.4L10 4l7.4 5.4" fill="currentColor" fill-opacity="0.18"/><path d="M4.2 9.4V16.4h11.6V9.4" fill="currentColor" fill-opacity="0.12"/><path d="M2.8 16.4h14.4M8.4 16.4v-3.6h3.2v3.6"/><circle cx="10" cy="7.4" r="1.1" fill="currentColor" stroke="none"/>`,canal:`<path d="M3 10.2h14v5.8H3z" fill="currentColor" fill-opacity="0.14"/><path d="M6.4 10.2V5.4h7.2v4.8" fill="currentColor" fill-opacity="0.18"/><path d="M10 5.4v4.8M4.5 13.4c1.8-.8 3.6-.8 5.5 0s3.7.8 5.5 0"/>`},st=`<circle cx="10" cy="10" r="2.2" fill="currentColor" stroke="none"/>`;function I(e,{size:t=16,className:n=``}={}){let r=ot[e]||st;return`<svg class="${n?`ui-ico ${n.trim()}`:`ui-ico`}" width="${t}" height="${t}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${r}</svg>`}Object.keys(ot);var L=`#2b2019`,R=`#4b372b`,ct=`#231b18`,lt=`#4f3b31`,ut=new Map,dt={strong:{base:`#f5e1be`,glow:`#fff6e2`,haze:`#efd0a1`,ring:`#c68232`,tint:`#b53126`},tech:{base:`#d6ebe7`,glow:`#f2fcf9`,haze:`#bddcd7`,ring:`#347d8c`,tint:`#1f617a`},half:{base:`#dfecd2`,glow:`#f5fcee`,haze:`#c8deb4`,ring:`#538648`,tint:`#3f6e36`},elder:{base:`#ebdab6`,glow:`#fcf4df`,haze:`#dec596`,ring:`#986c32`,tint:`#8a5708`}},en={fair:{fill:`#fde5ce`,shade:`#e9bd98`,blush:`#e68576`,hi:`#fff4e8`,lip:`#c97669`},warm:{fill:`#f4cea9`,shade:`#d99f73`,blush:`#dc7766`,hi:`#fce4ca`,lip:`#be6a5d`},tan:{fill:`#e0ab7e`,shade:`#bf8253`,blush:`#cb6857`,hi:`#f1c7a1`,lip:`#ae5e51`},bronze:{fill:`#c88d60`,shade:`#a2673d`,blush:`#b75a4a`,hi:`#dda87e`,lip:`#9b5246`}},tn={ink_black:{fill:`#262124`,deep:`#171316`,hi:`#4d444a`,sheen:`#6d6169`,brow:`#2a211d`},charcoal:{fill:`#413c3e`,deep:`#2b2729`,hi:`#676064`,sheen:`#888085`,brow:`#3a3335`},warm_brown:{fill:`#5f3f2c`,deep:`#41291b`,hi:`#886046`,sheen:`#aa7e5f`,brow:`#4d3223`},silver_grey:{fill:`#a2a09a`,deep:`#7b7973`,hi:`#ceccc6`,sheen:`#e7e5df`,brow:`#6e6a64`}},nn={indigo_blue:{main:`#36567e`,dark:`#233b59`,light:`#557ba8`},army_green:{main:`#526a40`,dark:`#394c2b`,light:`#708c5a`},terracotta_red:{main:`#ba4939`,dark:`#8d3124`,light:`#d66959`},slate_grey:{main:`#646e75`,dark:`#485057`,light:`#848f98`},ochre_cotton:{main:`#c69348`,dark:`#986c2c`,light:`#e0af64`},cream_shirt:{main:`#ede4d0`,dark:`#cbbca0`,light:`#faf5e8`},forest_green:{main:`#2f6547`,dark:`#1f4731`,light:`#4a8865`},plum_floral:{main:`#8a4560`,dark:`#632e43`,light:`#ab6480`},navy_blue:{main:`#273a59`,dark:`#18263d`,light:`#425b84`},mustard_cloth:{main:`#c59932`,dark:`#96711d`,light:`#dfb752`}};function rn(e){return String(e||``).replace(/&/g,`&amp;`).replace(/"/g,`&quot;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`)}function z(e,t,n,{isF:r,variant:i,skin:a}){let o=e+n*-.05,s=t+.08,c=o-.62,l=s-.72,u=o+.62,d=s+.68;if(i===`cheerful`){let i=e+n*2.55,o=e-n*2.3,s=r?`<path d="M${i.toFixed(2)} ${(t+.35).toFixed(2)} Q${(i+n*.75).toFixed(2)} ${(t-.1).toFixed(2)} ${(i+n*1.05).toFixed(2)} ${(t-.45).toFixed(2)}" fill="none" stroke="${L}" stroke-width="0.95" stroke-linecap="round"/>`:``;return`
      <g>
        <path d="M${(e-n*1.8).toFixed(2)} ${(t-2.3).toFixed(2)} Q${e.toFixed(2)} ${(t-3.35).toFixed(2)} ${(e+n*2.05).toFixed(2)} ${(t-2).toFixed(2)}" fill="none" stroke="${R}" stroke-width="0.7" stroke-linecap="round" opacity="0.44"/>
        <path d="M${o.toFixed(2)} ${(t+.45).toFixed(2)} Q${e.toFixed(2)} ${(t-2.25).toFixed(2)} ${i.toFixed(2)} ${(t+.35).toFixed(2)}" fill="none" stroke="${L}" stroke-width="${r?1.4:1.45}" stroke-linecap="round"/>
        ${s}
        <path d="M${(e-n*1.35).toFixed(2)} ${(t+1.55).toFixed(2)} Q${e.toFixed(2)} ${(t+1.05).toFixed(2)} ${(e+n*1.55).toFixed(2)} ${(t+1.5).toFixed(2)}" fill="none" stroke="${a.shade}" stroke-width="0.75" stroke-linecap="round" opacity="0.62"/>
      </g>`}let f=i===`determined`?1.85:i===`gentle`?2.05:2,p=i===`determined`?1.78:1.94,m=i===`determined`?t-2.25:t-2.55,h=i===`determined`?t-.4:t-.25,g=t-.15,_=e+n*2.55,v=e-n*2.35,y=`M${(e-n*1.75).toFixed(2)} ${(t-2.65).toFixed(2)} Q${e.toFixed(2)} ${(t-3.65).toFixed(2)} ${(e+n*2.15).toFixed(2)} ${(t-2.4).toFixed(2)}`,b=r?`M${v.toFixed(2)} ${g.toFixed(2)} Q${e.toFixed(2)} ${m.toFixed(2)} ${_.toFixed(2)} ${h.toFixed(2)} Q${(_+n*.72).toFixed(2)} ${(h-.35).toFixed(2)} ${(_+n*.98).toFixed(2)} ${(h-.72).toFixed(2)}`:`M${v.toFixed(2)} ${g.toFixed(2)} Q${e.toFixed(2)} ${m.toFixed(2)} ${_.toFixed(2)} ${h.toFixed(2)}`;return`
    <g>
      <ellipse cx="${e.toFixed(2)}" cy="${(t+.1).toFixed(2)}" rx="2.45" ry="${f.toFixed(2)}" fill="#fffaf3" opacity="0.94"/>
      <ellipse cx="${o.toFixed(2)}" cy="${s.toFixed(2)}" rx="1.78" ry="${p.toFixed(2)}" fill="${ct}"/>
      <ellipse cx="${o.toFixed(2)}" cy="${(s+.82).toFixed(2)}" rx="1.22" ry="0.76" fill="${lt}" opacity="0.9"/>
      <circle cx="${o.toFixed(2)}" cy="${(s-.15).toFixed(2)}" r="0.78" fill="#17110f"/>
      <circle cx="${c.toFixed(2)}" cy="${l.toFixed(2)}" r="0.62" fill="#fffdf8"/>
      <circle cx="${u.toFixed(2)}" cy="${d.toFixed(2)}" r="0.31" fill="#fff4e2" opacity="0.84"/>
      <path d="${b}" fill="none" stroke="${L}" stroke-width="${r?1.38:1.32}" stroke-linecap="round"/>
      <path d="${y}" fill="none" stroke="${R}" stroke-width="0.7" stroke-linecap="round" opacity="0.46"/>
      <path d="M${(e-n*1.4).toFixed(2)} ${(t+2.1).toFixed(2)} Q${e.toFixed(2)} ${(t+2.45).toFixed(2)} ${(e+n*1.65).toFixed(2)} ${(t+1.98).toFixed(2)}" fill="none" stroke="${a.shade}" stroke-width="0.72" stroke-linecap="round" opacity="0.54"/>
    </g>`}function B(e,{size:t=48,className:n=``,showTool:r=!1}={}){var i,a,s;let c=g(e||{}),l=function(e){if(!e||typeof e!=`object`)return null;if(e.rosterId){let t=cn(e.rosterId);if(t)return t}if(e.name){let t=o(e.name);if(t)return t;let n=String(e.name).replace(/\d+$/,``);if(n&&n!==e.name)return o(n)}return null}(e),u=e&&e.tier||l&&l.tier||`strong`,d=e&&e.ageGroup||l&&l.ageGroup||(u===`elder`?`elder`:`adult`),f=e&&(e.gender===`f`||e.gender===`m`)?e.gender:l&&(l.gender===`f`||l.gender===`m`)?l.gender:c.hairStyle===`twin_braids`||c.hairStyle===`single_braid`||c.hairStyle===`bun`||c.hairStyle===`bob`||c.outfitStyle===`floral_blouse`||c.hat===`red_kerchief`?`f`:`m`,p=Math.max(16,Math.round(Number(t)||48)),m=`${e&&e.rosterId?`${e.rosterId}|${u}|${f}|${d}|${c.skin}|${c.hairStyle}|${c.hairColor}|${c.hat}|${c.outfitStyle}|${c.outfitColor}|${c.accessory}|${c.tool}|${c.expression}`:`${e&&e.name||``}|${u}|${f}|${d}|${c.skin}|${c.hairStyle}|${c.hairColor}|${c.hat}|${c.outfitStyle}|${c.outfitColor}|${c.accessory}|${c.tool}|${c.expression}`}|${p}|${+!!r}|${n}`,h=ut.get(m);if(h)return h;let _=dt[u]||dt.strong,v=en[c.skin]||en.warm,y=tn[c.hairColor]||tn.ink_black,b=nn[c.outfitColor]||nn.indigo_blue,x=f===`f`?`M19.5 28.1 C19.4 18.1, 44.6 18.1, 44.5 28.1 C44.4 33.4, 42.7 38.2, 38.7 41.6 C36.3 43.7, 34.0 44.7, 32.0 44.8 C30.0 44.7, 27.7 43.7, 25.3 41.6 C21.3 38.2, 19.6 33.4, 19.5 28.1 Z`:d===`youth`?`M19.4 28.2 C19.3 18.0, 44.7 18.0, 44.6 28.2 C44.5 33.8, 43.1 38.6, 39.4 41.8 C37.0 43.8, 34.4 44.7, 32.0 44.8 C29.6 44.7, 27.0 43.8, 24.6 41.8 C20.9 38.6, 19.5 33.8, 19.4 28.2 Z`:`M19.2 28.1 C19.2 17.9, 44.8 17.9, 44.8 28.1 C44.8 33.8, 43.6 38.6, 40.2 41.9 C37.8 43.9, 34.9 44.8, 32.0 44.9 C29.1 44.8, 26.2 43.9, 23.8 41.9 C20.4 38.6, 19.2 33.8, 19.2 28.1 Z`,S=[`vp-svg`,n].filter(Boolean).join(` `),C=rn(e&&e.name?`${e.name}肖像`:`社员肖像`),w=`<svg class="${rn(S)}" width="${p}" height="${p}" viewBox="0 0 64 64" role="img" aria-label="${C}" style="border-radius:50%;overflow:hidden;display:block;flex-shrink:0">
    <rect width="64" height="64" fill="${_.base}"/>
    <circle cx="22" cy="18" r="27" fill="${_.glow}" opacity="0.82"/>
    <circle cx="20" cy="16" r="15" fill="#fffdf6" opacity="0.34"/>
    <ellipse cx="32" cy="60" rx="35" ry="14" fill="${_.haze}" opacity="0.42"/>
    <ellipse cx="32" cy="62" rx="34" ry="11" fill="${_.ring}" opacity="0.12"/>
    <circle cx="13.5" cy="16.5" r="2.1" fill="#fffdf5" opacity="0.28"/>
    <circle cx="51.5" cy="14.5" r="1.5" fill="#fffdf5" opacity="0.24"/>
    <circle cx="54.2" cy="23.5" r="1.05" fill="#fffdf5" opacity="0.22"/>
    <circle cx="32" cy="32" r="29.4" fill="none" stroke="#fffaf0" stroke-width="1.0" opacity="0.55"/>
    <circle cx="32" cy="32" r="30.2" fill="none" stroke="${_.ring}" stroke-width="0.8" opacity="0.36"/>
    ${(i=c.hat)===`straw_conical`?`
      <g>
        <path d="M4.8 24.4 Q32 31.6 59.2 24.4 L55.4 21.4 Q32 25.2 8.6 21.4 Z" fill="#b08439" stroke="${L}" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M10.5 24.4 Q32 28.8 53.5 24.4" fill="none" stroke="#855f23" stroke-width="0.75" opacity="0.65"/>
        <path d="M17.5 25.8 L15.5 22.8 M24.5 26.8 L23.5 23.8 M39.5 26.8 L40.5 23.8 M46.5 25.8 L48.5 22.8" stroke="#855f23" stroke-width="0.7" opacity="0.5"/>
      </g>`:i===`straw_brim`?`
      <g>
        <ellipse cx="32" cy="23.6" rx="25.6" ry="7.3" fill="#ba8e3f" stroke="${L}" stroke-width="1.25"/>
        <ellipse cx="32" cy="24.1" rx="22.2" ry="5.5" fill="none" stroke="#8f6724" stroke-width="0.75" opacity="0.55"/>
        <ellipse cx="32" cy="24.4" rx="17.8" ry="4.1" fill="none" stroke="#8f6724" stroke-width="0.7" stroke-dasharray="2.2 1.6" opacity="0.45"/>
      </g>`:i===`red_kerchief`?`
      <g>
        <path d="M15.8 24.2 C14.2 34.2, 15.2 44.2, 21.2 49.6 L42.8 49.6 C48.8 44.2, 49.8 34.2, 48.2 24.2 C46.6 13.8, 17.4 13.8, 15.8 24.2 Z" fill="#b42e24" stroke="${L}" stroke-width="1.3" stroke-linejoin="round"/>
        <path d="M17.4 27.6 C16.6 34.6, 17.4 42.2, 21.4 47.4" fill="none" stroke="#841c14" stroke-width="1.05" stroke-linecap="round" opacity="0.58"/>
        <path d="M46.6 27.6 C47.4 34.6, 46.6 42.2, 42.6 47.4" fill="none" stroke="#841c14" stroke-width="1.05" stroke-linecap="round" opacity="0.58"/>
        <path d="M19.8 39.2 Q22.4 42.8 24.6 47.4 M44.2 39.2 Q41.6 42.8 39.4 47.4" fill="none" stroke="#de5649" stroke-width="0.8" stroke-linecap="round" opacity="0.45"/>
        <g fill="#f9e3c6" opacity="0.84">
          <circle cx="18.2" cy="35.6" r="1.05"/>
          <circle cx="45.8" cy="35.6" r="1.05"/>
          <circle cx="19.4" cy="42.8" r="0.9"/>
          <circle cx="44.6" cy="42.8" r="0.9"/>
          <circle cx="17.5" cy="30.6" r="0.72" opacity="0.7"/>
          <circle cx="46.5" cy="30.6" r="0.72" opacity="0.7"/>
        </g>
      </g>`:``}
    ${function(e,t,n){return e===`twin_braids`?`
      <g>
        <g stroke="${L}" stroke-width="1.25" stroke-linejoin="round">
          <path d="M19.6 30.8 C16.5 34, 15.5 38.8, 16.4 43.8 C15.1 46.6, 15.3 50.2, 16.6 53.6 C17.8 54.5, 19.6 54.2, 20.4 52.8 C20.9 49.5, 20.7 46.1, 20.3 43.1 C20.9 39.2, 21.3 35.4, 21.7 32.4 Z" fill="${t.fill}"/>
          <path d="M44.4 30.8 C47.5 34, 48.5 38.8, 47.6 43.8 C48.9 46.6, 48.7 50.2, 47.4 53.6 C46.2 54.5, 44.4 54.2, 43.6 52.8 C43.1 49.5, 43.3 46.1, 43.7 43.1 C43.1 39.2, 42.7 35.4, 42.3 32.4 Z" fill="${t.fill}"/>
        </g>
        <path d="M19.8 34.4 C19.4 39.2, 19.6 45.2, 19.4 50.8" fill="none" stroke="${t.deep}" stroke-width="1.15" opacity="0.65"/>
        <path d="M44.2 34.4 C44.6 39.2, 44.4 45.2, 44.6 50.8" fill="none" stroke="${t.deep}" stroke-width="1.15" opacity="0.65"/>
        <path d="M16.4 38.8 Q18.4 40.3 20.3 38.5 M16.0 43.6 Q18.1 45.1 20.2 43.3 M16.1 48.2 Q18.1 49.7 20.1 48.0" fill="none" stroke="${t.hi}" stroke-width="1.0" stroke-linecap="round"/>
        <path d="M47.6 38.8 Q45.6 40.3 43.7 38.5 M48.0 43.6 Q45.9 45.1 43.8 43.3 M47.9 48.2 Q45.9 49.7 43.9 48.0" fill="none" stroke="${t.hi}" stroke-width="1.0" stroke-linecap="round"/>
        <path d="M16.7 36.6 Q17.9 37.5 19.1 36.6 M16.5 41.3 Q17.8 42.2 19.0 41.2 M47.3 36.6 Q46.1 37.5 44.9 36.6 M47.5 41.3 Q46.2 42.2 45.0 41.2" fill="none" stroke="${t.sheen}" stroke-width="0.72" stroke-linecap="round" opacity="0.72"/>
        <g stroke="${L}" stroke-width="0.85" stroke-linejoin="round">
          <path d="M15.1 51.8 L18.3 50.6 L21.3 52.1 L18.2 53.3 Z" fill="#cf3327"/>
          <path d="M16.8 53.0 L15.8 55.6 L17.9 54.4 Z M19.6 53.0 L20.4 55.5 L18.6 54.3 Z" fill="#b3261c"/>
          <circle cx="18.3" cy="51.9" r="1.15" fill="#e65344"/>
          <path d="M48.9 51.8 L45.7 50.6 L42.7 52.1 L45.8 53.3 Z" fill="#cf3327"/>
          <path d="M47.2 53.0 L48.2 55.6 L46.1 54.4 Z M44.4 53.0 L43.6 55.5 L45.4 54.3 Z" fill="#b3261c"/>
          <circle cx="45.7" cy="51.9" r="1.15" fill="#e65344"/>
        </g>
      </g>`:e===`single_braid`?`
      <g>
        <path d="M43.4 31.8 C47.3 35.2, 48.5 41, 47.6 46.8 C48.7 50.2, 48.3 54.1, 46.6 57.6 C45 58.4, 43.1 57.7, 42.6 55.6 C42.3 52.2, 42.8 48.7, 43.1 45.5 C42.6 41.3, 42.2 36.8, 41.7 33.4 Z" fill="${t.fill}" stroke="${L}" stroke-width="1.25" stroke-linejoin="round"/>
        <path d="M43.6 35.8 C44.2 41.2, 44.0 47.8, 43.6 53.8" fill="none" stroke="${t.deep}" stroke-width="1.15" opacity="0.65"/>
        <path d="M47.3 41.2 Q45.2 42.6 43.2 41.0 M47.5 46.3 Q45.3 47.7 43.1 46.1 M47.3 51.3 Q45.2 52.6 43.0 51.0" fill="none" stroke="${t.hi}" stroke-width="1.0" stroke-linecap="round"/>
        <path d="M46.9 38.7 Q45.5 39.7 44.3 38.7 M47.1 43.8 Q45.6 44.8 44.3 43.7 M46.9 48.8 Q45.5 49.8 44.3 48.8" fill="none" stroke="${t.sheen}" stroke-width="0.72" stroke-linecap="round" opacity="0.72"/>
        <g stroke="${L}" stroke-width="0.85" stroke-linejoin="round">
          <path d="M48.6 54.4 L45.2 53.2 L42.1 54.6 L45.3 55.9 Z" fill="#cf3327"/>
          <path d="M46.8 55.6 L47.7 58.4 L45.7 57.1 Z M43.9 55.6 L43.0 58.3 L44.9 57.0 Z" fill="#b3261c"/>
          <circle cx="45.3" cy="54.5" r="1.2" fill="#e65344"/>
        </g>
      </g>`:e===`bun`?n&&n!==`none`?`
      <g>
        <circle cx="44.4" cy="40.5" r="4.6" fill="${t.fill}" stroke="${L}" stroke-width="1.25"/>
        <path d="M42.2 38.8 Q44.6 37.4 46.8 39.2" fill="none" stroke="${t.hi}" stroke-width="0.95" stroke-linecap="round"/>
        <line x1="41.2" y1="43.6" x2="48.9" y2="37.1" stroke="#c08a30" stroke-width="1.4" stroke-linecap="round"/>
        <circle cx="49.2" cy="36.8" r="1.15" fill="#d94534" stroke="${L}" stroke-width="0.7"/>
      </g>`:`
        <g>
          <line x1="23.2" y1="12.8" x2="40.6" y2="10.1" stroke="#b9832c" stroke-width="1.75" stroke-linecap="round"/>
          <line x1="24.2" y1="12.3" x2="39.4" y2="10.0" stroke="#e4b75c" stroke-width="0.65" stroke-linecap="round" opacity="0.75"/>
          <circle cx="41.4" cy="9.9" r="1.45" fill="#d94534" stroke="${L}" stroke-width="0.8"/>
          <circle cx="41.0" cy="9.4" r="0.42" fill="#ffd9cf" opacity="0.85"/>
          <circle cx="32" cy="13.2" r="6.3" fill="${t.fill}" stroke="${L}" stroke-width="1.3"/>
          <path d="M26.6 15.2 Q32 18.6 37.4 15.2" fill="none" stroke="${t.deep}" stroke-width="1.3" opacity="0.6"/>
          <path d="M28.2 11.4 Q32 9.0 35.8 11.4" fill="none" stroke="${t.hi}" stroke-width="1.15" stroke-linecap="round"/>
          <path d="M29.4 13.0 Q32 11.4 34.8 12.9" fill="none" stroke="${t.sheen}" stroke-width="0.75" stroke-linecap="round" opacity="0.74"/>
        </g>`:e===`bob`?`
      <g>
        <path d="M18.2 24.8 C14.9 30.6, 15.0 38.8, 19.8 43.2 C21.8 43.8, 24.4 43.4, 26.2 42.6 L37.8 42.6 C39.6 43.4, 42.2 43.8, 44.2 43.2 C49.0 38.8, 49.1 30.6, 45.8 24.8 C43.5 17.2, 20.5 17.2, 18.2 24.8 Z" fill="${t.fill}" stroke="${L}" stroke-width="1.35" stroke-linejoin="round"/>
        <path d="M19.8 41.2 C22.5 42.6, 41.5 42.6, 44.2 41.2 L43.4 43.0 L20.6 43.0 Z" fill="${t.deep}" opacity="0.7"/>
        <path d="M17.2 31.4 C16.6 35.2, 17.4 38.8, 19.6 41.2 M46.8 31.4 C47.4 35.2, 46.6 38.8, 44.4 41.2" fill="none" stroke="${t.hi}" stroke-width="0.95" stroke-linecap="round" opacity="0.75"/>
      </g>`:``}(c.hairStyle,y,c.hat)}
    ${function(e,t,n,r){let i=r===`f`,a=i?28.2:27.6,o=i?35.8:36.4,s=`
    <path d="M${a} 41.4 L${o} 41.4 L${(o+.4).toFixed(1)} 49.6 Q32 52.4 ${(a-.4).toFixed(1)} 49.6 Z" fill="${n.fill}" stroke="${L}" stroke-width="1.25"/>
    <path d="M${(a+.2).toFixed(1)} 42.8 Q32 47.1 ${(o-.2).toFixed(1)} 42.8 L${(o-.1).toFixed(1)} 45.6 Q32 48.6 ${(a+.1).toFixed(1)} 45.6 Z" fill="${n.shade}" opacity="0.66"/>
    <path d="M29.4 48.4 Q32 49.5 34.6 48.4" fill="none" stroke="${n.hi}" stroke-width="0.75" stroke-linecap="round" opacity="0.55"/>`,c=`M8.6 65 C9.8 52.4, 17.2 47.4, 25.5 46.6 L38.5 46.6 C46.8 47.4, 54.2 52.4, 55.4 65 Z`,l=(e,t)=>`
    <path d="M12.4 55.6 Q16.6 50.6 22.8 48.6 M51.6 55.6 Q47.4 50.6 41.2 48.6" fill="none" stroke="${t}" stroke-width="0.95" stroke-linecap="round" opacity="0.52"/>
    <path d="M15.8 53.6 C16.6 57.4, 16.4 61.2, 15.4 64.4 M48.2 53.6 C47.4 57.4, 47.6 61.2, 48.6 64.4" fill="none" stroke="${e}" stroke-width="0.95" stroke-linecap="round" opacity="0.46"/>`;return e===`cotton_vest`?`
      ${s}
      <path d="${c}" fill="#efe6d3" stroke="${L}" stroke-width="1.35"/>
      <path d="M12.4 55.8 Q15.4 51.6 18.8 49.6 M51.6 55.8 Q48.6 51.6 45.2 49.6" fill="none" stroke="#fffaf0" stroke-width="0.95" stroke-linecap="round" opacity="0.65"/>
      <path d="M14.4 56.2 Q15.2 60.4 14.2 64.2 M49.6 56.2 Q48.8 60.4 49.8 64.2" fill="none" stroke="#c9bba0" stroke-width="0.95" stroke-linecap="round" opacity="0.7"/>
      <path d="M18.4 47.6 L25.5 46.6 L32 54.2 L38.5 46.6 L45.6 47.6 C47.5 52.5, 48.2 58.2, 48.4 65 L15.6 65 C15.8 58.2, 16.5 52.5, 18.4 47.6 Z" fill="${t.main}" stroke="${L}" stroke-width="1.35" stroke-linejoin="round"/>
      <path d="M25.6 48.0 L32 55.6 L38.4 48.0" fill="none" stroke="${t.light}" stroke-width="0.75" stroke-dasharray="1.6 1.3" opacity="0.72"/>
      <path d="M19.8 51.8 Q23.2 52.5 26.2 51.8 M44.2 51.8 Q40.8 52.5 37.8 51.8 M18.4 57.6 Q23.6 58.4 28.4 57.6 M45.6 57.6 Q40.4 58.4 35.6 57.6" fill="none" stroke="${t.dark}" stroke-width="0.8" stroke-linecap="round" opacity="0.48"/>
      <line x1="32" y1="54.2" x2="32" y2="65" stroke="${L}" stroke-width="1.15"/>
      <line x1="33.3" y1="55.2" x2="33.3" y2="64.5" stroke="${t.light}" stroke-width="0.7" stroke-dasharray="1.5 1.4" opacity="0.58"/>
      <circle cx="29.9" cy="57.2" r="1.1" fill="${t.dark}" stroke="${L}" stroke-width="0.55"/>
      <circle cx="29.6" cy="56.9" r="0.32" fill="${t.light}" opacity="0.85"/>
      <circle cx="29.9" cy="61.6" r="1.1" fill="${t.dark}" stroke="${L}" stroke-width="0.55"/>
      <circle cx="29.6" cy="61.3" r="0.32" fill="${t.light}" opacity="0.85"/>`:e===`floral_blouse`?`
      ${s}
      <path d="${c}" fill="${t.main}" stroke="${L}" stroke-width="1.35"/>
      ${l(t.dark,t.light)}
      <path d="M25.6 46.7 Q32 50.8 38.4 46.7 L39.8 49.4 Q32 53.6 24.2 49.4 Z" fill="${t.dark}" stroke="${L}" stroke-width="1.15" stroke-linejoin="round"/>
      <path d="M25.4 49.1 Q32 52.5 38.6 49.1" fill="none" stroke="#f7e8d0" stroke-width="0.72" stroke-dasharray="1.5 1.3" opacity="0.72"/>
      <path d="M33.2 50.8 Q41.5 53.5 46.5 60.5" fill="none" stroke="${L}" stroke-width="1.25" stroke-linecap="round"/>
      <path d="M32.4 51.6 Q40.6 54.4 45.4 61.1" fill="none" stroke="${t.light}" stroke-width="0.75" opacity="0.55"/>
      <line x1="36.2" y1="52.4" x2="39.4" y2="51.8" stroke="#f7e8cf" stroke-width="1.25" stroke-linecap="round"/>
      <circle cx="39.6" cy="51.8" r="0.75" fill="#f7e8cf" stroke="${L}" stroke-width="0.45"/>
      <line x1="40.5" y1="55.6" x2="43.5" y2="54.8" stroke="#f7e8cf" stroke-width="1.25" stroke-linecap="round"/>
      <circle cx="43.7" cy="54.8" r="0.75" fill="#f7e8cf" stroke="${L}" stroke-width="0.45"/>
      <g fill="#f9ead4" opacity="0.88">
        <circle cx="20.5" cy="55.5" r="1.25"/><circle cx="26.5" cy="59.2" r="1.15"/>
        <circle cx="16.2" cy="60.8" r="1.05"/><circle cx="43.2" cy="61.2" r="1.15"/>
        <circle cx="33.5" cy="61.6" r="1.1"/><circle cx="47.2" cy="55.5" r="1.05"/>
      </g>
      <g fill="#e98f84" opacity="0.88">
        <circle cx="20.5" cy="55.5" r="0.52"/><circle cx="26.5" cy="59.2" r="0.48"/>
        <circle cx="43.2" cy="61.2" r="0.48"/><circle cx="33.5" cy="61.6" r="0.45"/>
        <circle cx="22.9" cy="57.5" r="0.75"/><circle cx="29.4" cy="56.8" r="0.75"/>
        <circle cx="38.5" cy="59.4" r="0.75"/><circle cx="18.6" cy="58.2" r="0.7"/>
      </g>
      <g fill="#b8d19e" opacity="0.72">
        <ellipse cx="21.9" cy="54.8" rx="0.9" ry="0.45" transform="rotate(-24 21.9 54.8)"/>
        <ellipse cx="27.8" cy="58.5" rx="0.85" ry="0.42" transform="rotate(20 27.8 58.5)"/>
        <ellipse cx="44.5" cy="60.4" rx="0.85" ry="0.42" transform="rotate(-18 44.5 60.4)"/>
      </g>`:e===`work_overalls`?`
      ${s}
      <path d="${c}" fill="#efe5d1" stroke="${L}" stroke-width="1.35"/>
      <path d="M12.4 55.6 Q15.4 51.4 19.6 49.4 M51.6 55.6 Q48.6 51.4 44.4 49.4" fill="none" stroke="#fffaf0" stroke-width="0.95" stroke-linecap="round" opacity="0.65"/>
      <path d="M14.8 55.4 Q15.8 59.8 14.8 64.2 M49.2 55.4 Q48.2 59.8 49.2 64.2" fill="none" stroke="#c8ba9f" stroke-width="0.95" stroke-linecap="round" opacity="0.7"/>
      <path d="M21 47.4 L26 46.8 L26 55.2 L38 55.2 L38 46.8 L43 47.4 L45 65 L19 65 Z" fill="${t.main}" stroke="${L}" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M22.2 48.2 L22.6 54.5 M24.8 47.8 L24.8 54.5 M39.2 47.8 L39.2 54.5 M41.8 48.2 L41.4 54.5" stroke="${t.light}" stroke-width="0.7" stroke-dasharray="1.4 1.3" opacity="0.65"/>
      <rect x="26.4" y="57.4" width="11.2" height="5.6" rx="1.2" fill="${t.dark}" stroke="${L}" stroke-width="0.95"/>
      <line x1="27.4" y1="58.7" x2="36.6" y2="58.7" stroke="${t.light}" stroke-width="0.7" stroke-dasharray="1.4 1.2" opacity="0.7"/>
      <circle cx="23.6" cy="54.8" r="1.5" fill="#dfa93a" stroke="${L}" stroke-width="0.85"/>
      <circle cx="23.2" cy="54.4" r="0.45" fill="#fff2c2" opacity="0.9"/>
      <circle cx="40.4" cy="54.8" r="1.5" fill="#dfa93a" stroke="${L}" stroke-width="0.85"/>
      <circle cx="40.0" cy="54.4" r="0.45" fill="#fff2c2" opacity="0.9"/>`:e===`tech_shirt`?`
      ${s}
      <path d="${c}" fill="${t.main}" stroke="${L}" stroke-width="1.35"/>
      ${l(t.dark,t.light)}
      <path d="M26.8 46.7 L32 54.1 L37.2 46.7 Z" fill="#fbf6ec"/>
      <path d="M25 46.6 L21.3 51.6 L28.4 53.7 L32 54.1 L26.8 46.6 Z" fill="${t.light}" stroke="${L}" stroke-width="1.15" stroke-linejoin="round"/>
      <path d="M39 46.6 L42.7 51.6 L35.6 53.7 L32 54.1 L37.2 46.6 Z" fill="${t.light}" stroke="${L}" stroke-width="1.15" stroke-linejoin="round"/>
      <path d="M22.8 51.0 L28.6 52.7 M41.2 51.0 L35.4 52.7" fill="none" stroke="${t.dark}" stroke-width="0.68" stroke-dasharray="1.3 1.2" opacity="0.58"/>
      <line x1="32" y1="54.1" x2="32" y2="65" stroke="${L}" stroke-width="1.1"/>
      <line x1="33.2" y1="55.2" x2="33.2" y2="64.6" stroke="${t.dark}" stroke-width="0.7" opacity="0.36"/>
      <circle cx="32" cy="57.8" r="0.95" fill="${t.dark}" stroke="${L}" stroke-width="0.45"/>
      <circle cx="32" cy="62" r="0.95" fill="${t.dark}" stroke="${L}" stroke-width="0.45"/>
      <rect x="37.2" y="56.5" width="7.8" height="6.2" rx="1" fill="${t.dark}" opacity="0.28" stroke="${L}" stroke-width="0.95"/>
      <line x1="38.1" y1="57.6" x2="44.1" y2="57.6" stroke="${t.light}" stroke-width="0.7" opacity="0.75"/>
      <line x1="39.8" y1="53.4" x2="39.8" y2="58.6" stroke="${L}" stroke-width="1.45" stroke-linecap="round"/>
      <line x1="39.8" y1="53.4" x2="39.8" y2="55.4" stroke="#c83428" stroke-width="1.55" stroke-linecap="round"/>
      <line x1="40.6" y1="54.1" x2="40.6" y2="56.6" stroke="#e4b756" stroke-width="0.75" stroke-linecap="round"/>`:e===`apron_tunic`?`
      ${s}
      <path d="${c}" fill="${t.main}" stroke="${L}" stroke-width="1.35"/>
      ${l(t.dark,t.light)}
      <path d="M21.2 47.4 L24.6 46.9 L25.6 54.4 L38.4 54.4 L39.4 46.9 L42.8 47.4 L44.4 65 L19.6 65 Z" fill="#f5eddc" stroke="${L}" stroke-width="1.25" stroke-linejoin="round"/>
      <path d="M25.6 55.6 L38.4 55.6" stroke="#c8b698" stroke-width="0.75" stroke-dasharray="1.6 1.3"/>
      <path d="M21.2 58.6 Q22.0 61.5 21.4 64.2 M42.8 58.6 Q42.0 61.5 42.6 64.2" fill="none" stroke="#d5c6ab" stroke-width="0.85" stroke-linecap="round"/>
      <rect x="26.5" y="57.6" width="11" height="5.4" rx="1.2" fill="#e8dbc2" stroke="${L}" stroke-width="0.95"/>
      <line x1="27.4" y1="58.8" x2="36.6" y2="58.8" stroke="#b9a582" stroke-width="0.7" stroke-dasharray="1.4 1.2"/>`:`
    ${s}
    <path d="${c}" fill="${t.main}" stroke="${L}" stroke-width="1.35"/>
    ${l(t.dark,t.light)}
    <path d="M25.4 46.5 L26.6 50.6 L32 51.7 L37.4 50.6 L38.6 46.5 Q32 48.2 25.4 46.5 Z" fill="${t.light}" stroke="${L}" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M26.9 49.4 L32 50.4 L37.1 49.4" fill="none" stroke="${t.dark}" stroke-width="0.7" stroke-dasharray="1.4 1.2" opacity="0.62"/>
    <line x1="32" y1="51.7" x2="32" y2="65" stroke="${L}" stroke-width="1.15"/>
    <line x1="33.3" y1="52.6" x2="33.3" y2="64.6" stroke="${t.light}" stroke-width="0.68" stroke-dasharray="1.5 1.4" opacity="0.52"/>
    <circle cx="29.9" cy="55.4" r="1.05" fill="${t.dark}" stroke="${L}" stroke-width="0.55"/>
    <circle cx="29.6" cy="55.1" r="0.3" fill="${t.light}" opacity="0.8"/>
    <circle cx="29.9" cy="60.4" r="1.05" fill="${t.dark}" stroke="${L}" stroke-width="0.55"/>
    <circle cx="29.6" cy="60.1" r="0.3" fill="${t.light}" opacity="0.8"/>
    <path d="M18.5 55.6 L26.2 55.6 L25.8 58.3 L18.9 58.3 Z M37.8 55.6 L45.5 55.6 L45.1 58.3 L38.2 58.3 Z" fill="${t.dark}" opacity="0.42" stroke="${L}" stroke-width="0.9" stroke-linejoin="round"/>
    <line x1="19.3" y1="56.5" x2="25.4" y2="56.5" stroke="${t.light}" stroke-width="0.68" opacity="0.62"/>
    <line x1="38.6" y1="56.5" x2="44.7" y2="56.5" stroke="${t.light}" stroke-width="0.68" opacity="0.62"/>`}(c.outfitStyle,b,v,f)}
    ${(a=c.accessory)===`red_scarf`?`
      <g stroke="${L}" stroke-width="1.1" stroke-linejoin="round">
        <path d="M24.2 46.8 Q32 52.8 39.8 46.8 L41.2 49.4 Q32 56.2 22.8 49.4 Z" fill="#cc3226"/>
        <path d="M25.2 48.9 Q32 53.6 38.8 48.9" fill="none" stroke="#ef6d5d" stroke-width="0.8" stroke-linecap="round" opacity="0.68"/>
        <path d="M30.2 53.2 L26.4 61.3 L31.2 59.4 L32.2 54.4 Z" fill="#b0241a"/>
        <path d="M33.6 53.2 L38 61.6 L33.2 59.8 L31.8 54.4 Z" fill="#db4032"/>
        <path d="M33.4 55.0 L36.1 59.9" fill="none" stroke="#f07262" stroke-width="0.72" stroke-linecap="round" opacity="0.65"/>
        <circle cx="32" cy="53.2" r="2.2" fill="#e24a3b"/>
        <path d="M30.9 52.4 Q32 51.7 33.1 52.4" fill="none" stroke="#f79688" stroke-width="0.7" stroke-linecap="round" opacity="0.72"/>
      </g>`:a===`towel_neck`?`
      <g>
        <path d="M23.5 46.8 C22.5 51.5, 22.4 58, 23.2 64.5 L28 64.5 C27.8 58.5, 28.2 53.4, 29.4 50.6 Q32 52.2 34.6 50.6 C35.8 53.4, 36.2 58.5, 36 64.5 L40.8 64.5 C41.6 58, 41.5 51.5, 40.5 46.8 Q32 51.6 23.5 46.8 Z" fill="#f7f2e5" stroke="${L}" stroke-width="1.15" stroke-linejoin="round"/>
        <path d="M24.8 49.4 C24.3 53.5, 24.4 56.8, 25.0 59.2 M39.2 49.4 C39.7 53.5, 39.6 56.8, 39.0 59.2" fill="none" stroke="#d5c9b0" stroke-width="0.85" stroke-linecap="round"/>
        <path d="M26.5 51.6 Q26.1 55.4 26.6 58.8 M37.5 51.6 Q37.9 55.4 37.4 58.8" fill="none" stroke="#fffdf7" stroke-width="0.8" stroke-linecap="round" opacity="0.85"/>
        <line x1="23.2" y1="60.1" x2="27.8" y2="60.1" stroke="#c84035" stroke-width="1.35"/>
        <line x1="36.2" y1="60.1" x2="40.8" y2="60.1" stroke="#c84035" stroke-width="1.35"/>
        <line x1="23.2" y1="62.1" x2="27.8" y2="62.1" stroke="#36658c" stroke-width="0.95"/>
        <line x1="36.2" y1="62.1" x2="40.8" y2="62.1" stroke="#36658c" stroke-width="0.95"/>
      </g>`:a===`satchel`?`
      <g>
        <path d="M41.5 47 L46.2 48.2 L23.5 65 L17.6 65 Z" fill="#8d7949" stroke="${L}" stroke-width="1.15" stroke-linejoin="round"/>
        <path d="M42.2 48.3 L20.2 64.5 M44.9 49.1 L22.9 65" fill="none" stroke="#b8a16b" stroke-width="0.7" stroke-dasharray="1.6 1.4" opacity="0.72"/>
        <rect x="33.4" y="52.8" width="4.4" height="3.2" rx="0.7" transform="rotate(-34 35.6 54.4)" fill="#daa538" stroke="${L}" stroke-width="0.85"/>
        <circle cx="34.9" cy="53.6" r="0.42" fill="#fff2c4" opacity="0.88"/>
      </g>`:``}
    <g>
      <ellipse cx="18.8" cy="32.5" rx="2.35" ry="3.25" fill="${v.fill}" stroke="${L}" stroke-width="1.2"/>
      <path d="M18.3 31.1 C17.7 32.1, 17.8 33.4, 18.6 34.0" fill="none" stroke="${R}" stroke-width="0.72" stroke-linecap="round" opacity="0.62"/>
      <ellipse cx="45.2" cy="32.5" rx="2.35" ry="3.25" fill="${v.fill}" stroke="${L}" stroke-width="1.2"/>
      <path d="M45.7 31.1 C46.3 32.1, 46.2 33.4, 45.4 34.0" fill="none" stroke="${R}" stroke-width="0.72" stroke-linecap="round" opacity="0.62"/>
      <path d="${x}" fill="${v.fill}" stroke="${L}" stroke-width="1.32" stroke-linejoin="round"/>
      <ellipse cx="28.6" cy="26.2" rx="6.4" ry="3.6" fill="${v.hi}" opacity="0.46"/>
      <path d="M21.2 25.0 Q32 21.8 42.8 25.0 Q32 23.8 21.2 25.0 Z" fill="${v.shade}" opacity="0.26"/>
      <path d="M21.4 37.8 C24.0 42.1, 27.8 43.9, 32 44.1 C36.2 43.9, 40.0 42.1, 42.6 37.8 C40.1 40.9, 36.4 42.5, 32 42.6 C27.6 42.5, 23.9 40.9, 21.4 37.8 Z" fill="${v.shade}" opacity="0.34"/>
      <path d="M21.0 31.4 C21.2 35.6, 23.1 39.2, 26.8 41.6" fill="none" stroke="#fff7e6" stroke-width="1.0" stroke-linecap="round" opacity="0.58"/>
      <path d="M43.0 30.8 C42.8 34.6, 41.4 38.0, 38.6 40.6" fill="none" stroke="${v.hi}" stroke-width="0.8" stroke-linecap="round" opacity="0.46"/>
      <ellipse cx="23.8" cy="35.3" rx="3.45" ry="2.0" fill="${v.blush}" opacity="0.22"/>
      <ellipse cx="23.8" cy="35.3" rx="2.05" ry="1.15" fill="${v.blush}" opacity="0.28"/>
      <circle cx="22.8" cy="34.5" r="0.52" fill="#fffaf0" opacity="0.62"/>
      <ellipse cx="40.2" cy="35.3" rx="3.45" ry="2.0" fill="${v.blush}" opacity="0.22"/>
      <ellipse cx="40.2" cy="35.3" rx="2.05" ry="1.15" fill="${v.blush}" opacity="0.28"/>
      <circle cx="39.2" cy="34.5" r="0.52" fill="#fffaf0" opacity="0.62"/>
    </g>
    ${function(e,t,n,r,i,a,o){let s=o===`f`,c=i.brow||L,l=s?1.12:1.38,u=``,d=``,f=``;e===`determined`?(u=`
      <path d="M22.7 27.0 Q26.4 25.9 29.5 27.3" fill="none" stroke="${c}" stroke-width="${(l+.08).toFixed(2)}" stroke-linecap="round"/>
      <path d="M41.3 27.0 Q37.6 25.9 34.5 27.3" fill="none" stroke="${c}" stroke-width="${(l+.08).toFixed(2)}" stroke-linecap="round"/>`,d=z(26.35,31.15,-1,{isF:s,variant:`determined`,skin:a})+z(37.65,31.15,1,{isF:s,variant:`determined`,skin:a}),f=`
      <path d="M28.8 38.7 Q32 39.7 35.4 38.3" fill="none" stroke="${L}" stroke-width="1.25" stroke-linecap="round"/>
      <path d="M30.5 40.0 Q32 40.4 33.5 39.9" fill="none" stroke="${a.lip}" stroke-width="0.85" stroke-linecap="round" opacity="0.48"/>`):e===`cheerful`?(u=`
      <path d="M22.9 26.5 Q26.3 24.8 29.3 26.2" fill="none" stroke="${c}" stroke-width="${l.toFixed(2)}" stroke-linecap="round"/>
      <path d="M41.1 26.5 Q37.7 24.8 34.7 26.2" fill="none" stroke="${c}" stroke-width="${l.toFixed(2)}" stroke-linecap="round"/>`,d=z(26.35,31.3,-1,{isF:s,variant:`cheerful`,skin:a})+z(37.65,31.3,1,{isF:s,variant:`cheerful`,skin:a}),f=`
      <path d="M28.3 37.9 Q32 42.1 35.7 37.9 Z" fill="#b9483e" stroke="${L}" stroke-width="1.05" stroke-linejoin="round"/>
      <path d="M29.9 40.2 Q32 39.1 34.1 40.2 Q32 41.3 29.9 40.2 Z" fill="#d96e62" opacity="0.88"/>
      <path d="M29.4 38.3 L34.6 38.3" stroke="#fff8ef" stroke-width="1.05" stroke-linecap="round"/>`):e===`gentle`?(u=`
      <path d="M23.1 27.1 Q26.4 25.5 29.3 26.6" fill="none" stroke="${c}" stroke-width="${(l-.05).toFixed(2)}" stroke-linecap="round"/>
      <path d="M40.9 27.1 Q37.6 25.5 34.7 26.6" fill="none" stroke="${c}" stroke-width="${(l-.05).toFixed(2)}" stroke-linecap="round"/>`,d=z(26.35,31.25,-1,{isF:s,variant:`gentle`,skin:a})+z(37.65,31.25,1,{isF:s,variant:`gentle`,skin:a}),f=`
      <path d="M29.1 38.4 Q32 40.5 34.9 38.4" fill="none" stroke="${L}" stroke-width="1.15" stroke-linecap="round"/>
      <path d="M30.4 39.9 Q32 40.5 33.6 39.9" fill="none" stroke="${a.lip}" stroke-width="0.9" stroke-linecap="round" opacity="0.52"/>`):(u=`
      <path d="M22.9 26.8 Q26.4 25.3 29.4 26.5" fill="none" stroke="${c}" stroke-width="${l.toFixed(2)}" stroke-linecap="round"/>
      <path d="M41.1 26.8 Q37.6 25.3 34.6 26.5" fill="none" stroke="${c}" stroke-width="${l.toFixed(2)}" stroke-linecap="round"/>`,d=z(26.35,31.2,-1,{isF:s,variant:`smile`,skin:a})+z(37.65,31.2,1,{isF:s,variant:`smile`,skin:a}),f=`
      <path d="M28.4 38.1 Q32 41.0 35.6 38.1" fill="none" stroke="${L}" stroke-width="1.2" stroke-linecap="round"/>
      <path d="M30.3 39.9 Q32 40.6 33.7 39.9" fill="none" stroke="${a.lip}" stroke-width="0.88" stroke-linecap="round" opacity="0.5"/>`);let p=t===`elder`||n===`elder`?`
      <path d="M21.2 31.5 L22.7 32.1 M21.4 32.8 L22.6 32.9 M42.8 31.5 L41.3 32.1 M42.6 32.8 L41.4 32.9" stroke="${R}" stroke-width="0.72" stroke-linecap="round" opacity="0.44"/>
      <path d="M26.2 37.4 Q25.4 39.1 26.4 40.5 M37.8 37.4 Q38.6 39.1 37.6 40.5" fill="none" stroke="${R}" stroke-width="0.72" stroke-linecap="round" opacity="0.34"/>`:``,m=`
    <path d="M31.6 32.5 Q32.7 34.5 31.2 35.2" fill="none" stroke="${R}" stroke-width="0.98" stroke-linecap="round" opacity="0.74"/>
    <path d="M31.1 35.5 Q32.1 36.1 32.9 35.5" fill="none" stroke="${a.shade}" stroke-width="0.85" stroke-linecap="round" opacity="0.62"/>
    <circle cx="31.3" cy="34.1" r="0.42" fill="${a.hi}" opacity="0.72"/>`,h=r===`mustache`?`
      <g>
        <path d="M26.2 38.3 C27.8 36.1, 30.8 36.1, 32 37.3 C33.2 36.1, 36.2 36.1, 37.8 38.3 C35.7 38.9, 33.4 38.5, 32 38.0 C30.6 38.5, 28.3 38.9, 26.2 38.3 Z" fill="${i.fill}" stroke="${L}" stroke-width="0.9" stroke-linejoin="round"/>
        <path d="M28.2 37.5 Q30.1 36.9 31.3 37.5 M35.8 37.5 Q33.9 36.9 32.7 37.5" fill="none" stroke="${i.hi}" stroke-width="0.75" stroke-linecap="round" opacity="0.82"/>
      </g>`:``;return`${p}${u}${d}${m}${f}${h}${r===`glasses`?`
      <g>
        <circle cx="26.35" cy="31.3" r="4.15" fill="#fffdf6" fill-opacity="0.24" stroke="#3c3027" stroke-width="1.25"/>
        <circle cx="37.65" cy="31.3" r="4.15" fill="#fffdf6" fill-opacity="0.24" stroke="#3c3027" stroke-width="1.25"/>
        <circle cx="26.35" cy="31.3" r="3.6" fill="none" stroke="#9b7b56" stroke-width="0.55" opacity="0.45"/>
        <circle cx="37.65" cy="31.3" r="3.6" fill="none" stroke="#9b7b56" stroke-width="0.55" opacity="0.45"/>
        <path d="M30.5 31.1 Q32 30.2 33.5 31.1" fill="none" stroke="#3c3027" stroke-width="1.2"/>
        <line x1="22.2" y1="30.7" x2="19.2" y2="30.3" stroke="#3c3027" stroke-width="1.1"/>
        <line x1="41.8" y1="30.7" x2="44.8" y2="30.3" stroke="#3c3027" stroke-width="1.1"/>
        <path d="M24.0 29.4 L25.6 28.1 M24.7 30.1 L25.5 29.4" stroke="#ffffff" stroke-width="0.9" stroke-linecap="round" opacity="0.82"/>
        <path d="M35.3 29.4 L36.9 28.1 M36.0 30.1 L36.8 29.4" stroke="#ffffff" stroke-width="0.9" stroke-linecap="round" opacity="0.82"/>
      </g>`:``}`}(c.expression,d,u,c.accessory,y,v,f)}
    ${function(e,t,n){let r=n&&n!==`none`;if(e===`balding_elder`)return`
      <g>
        <g fill="${t.fill}" stroke="${L}" stroke-width="1.15" stroke-linejoin="round">
          <path d="M18.6 28.6 C18.1 24.4, 19.6 21.5, 22.4 20.5 C21.8 23.6, 21.4 26.8, 21.2 29.8 Z"/>
          <path d="M45.4 28.6 C45.9 24.4, 44.4 21.5, 41.6 20.5 C42.2 23.6, 42.6 26.8, 42.8 29.8 Z"/>
        </g>
        <path d="M19.8 25.6 Q20.4 23.5 21.3 22.1 M44.2 25.6 Q43.6 23.5 42.7 22.1" fill="none" stroke="${t.hi}" stroke-width="0.8" stroke-linecap="round"/>
      </g>`;if(e===`crew`){let e=r?18.8:16;return`
      <g>
        <path d="M20.6 26.2 Q26.4 23.2 32 23.4 Q37.6 23.2 43.4 26.2 L43.2 22.2 L20.8 22.2 Z" fill="${t.deep}" opacity="0.52"/>
        <path d="M19.2 28.5 C18.6 21.0, 23.0 ${e}, 32 ${e} C41.0 ${e}, 45.4 21.0, 44.8 28.5 L43.4 28.5 C43.0 24.8, 41.5 22.7, 38.7 22.3 C34.5 22.8, 29.5 22.8, 25.3 22.3 C22.5 22.7, 21.0 24.8, 20.6 28.5 Z" fill="${t.fill}" stroke="${L}" stroke-width="1.25" stroke-linejoin="round"/>
        ${r?``:`
          <path d="M24.6 19.2 Q32 17.5 39.4 19.2" fill="none" stroke="${t.hi}" stroke-width="1.15" stroke-linecap="round"/>
          <path d="M27.4 18.0 Q32 16.9 36.6 18.0" fill="none" stroke="${t.sheen}" stroke-width="0.72" stroke-linecap="round" opacity="0.7"/>`}
      </g>`}if(e===`side_part`){let e=r?18.2:15;return`
      <g>
        <path d="M20.6 27.8 C22.2 24.2, 27.4 25.4, 34.4 24.4 C38.6 23.8, 41.8 24.8, 43.4 28.0 L43.6 22.4 L20.4 22.4 Z" fill="${t.deep}" opacity="0.54"/>
        <path d="M18.9 29.4 C17.9 20.6, 23.2 ${e}, 32.5 ${e} C41.5 ${e}, 45.9 20.6, 44.9 29.4 L43.4 29.2 C43.1 25.4, 41.3 23.3, 38.1 22.5 C34.2 25.1, 28.2 24.6, 24.8 22.2 C22.3 24.1, 21.0 26.3, 20.6 29.4 Z" fill="${t.fill}" stroke="${L}" stroke-width="1.25" stroke-linejoin="round"/>
        <path d="M26.6 23.5 Q29.4 25.1 32.2 24.5" fill="none" stroke="${L}" stroke-width="0.8" stroke-linecap="round" opacity="0.65"/>
        ${r?`
          <path d="M21.4 24.6 Q24.4 22.6 28.4 23.3" fill="none" stroke="${t.hi}" stroke-width="0.85" stroke-linecap="round" opacity="0.75"/>`:`
          <path d="M24.8 19.0 Q32.4 17.0 39.2 19.6" fill="none" stroke="${t.hi}" stroke-width="1.2" stroke-linecap="round"/>
          <path d="M27.6 17.6 Q33.2 16.3 37.8 18.0" fill="none" stroke="${t.sheen}" stroke-width="0.75" stroke-linecap="round" opacity="0.72"/>
          <path d="M36.5 20.8 Q39.5 21.8 41.8 24.2" fill="none" stroke="${t.hi}" stroke-width="0.85" stroke-linecap="round" opacity="0.75"/>`}
      </g>`}if(e===`twin_braids`||e===`bob`){let e=r?18.4:15.4;return`
      <g>
        <path d="M20.6 28.4 C22.4 24.5, 26.8 24.6, 30.2 26.0 C31.4 24.2, 32.6 24.2, 33.8 26.0 C37.2 24.6, 41.6 24.5, 43.4 28.4 L43.8 22.4 L20.2 22.4 Z" fill="${t.deep}" opacity="0.56"/>
        <path d="M18.7 29.8 C18.1 20.5, 23.4 ${e}, 32 ${e} C40.6 ${e}, 45.9 20.5, 45.3 29.8 L43.4 29.5 C42.8 25.6, 40.5 23.5, 36.8 23.3 C35.5 24.4, 34.4 25.3, 33.4 25.5 C32.8 24.3, 32.4 23.2, 32.0 22.3 C31.6 23.2, 31.2 24.3, 30.6 25.5 C29.6 25.3, 28.5 24.4, 27.2 23.3 C23.5 23.5, 21.2 25.6, 20.6 29.5 Z" fill="${t.fill}" stroke="${L}" stroke-width="1.25" stroke-linejoin="round"/>
        <path d="M25.6 23.4 Q26.6 25.1 27.4 25.9 M38.4 23.4 Q37.4 25.1 36.6 25.9" fill="none" stroke="${t.deep}" stroke-width="0.8" stroke-linecap="round" opacity="0.72"/>
        ${r?`
          <path d="M22.2 24.0 Q25.0 22.4 28.2 23.2 M41.8 24.0 Q39.0 22.4 35.8 23.2" fill="none" stroke="${t.hi}" stroke-width="0.82" stroke-linecap="round" opacity="0.75"/>`:`
          <path d="M24.6 19.2 Q32 16.9 39.4 19.2" fill="none" stroke="${t.hi}" stroke-width="1.2" stroke-linecap="round"/>
          <path d="M27.2 17.8 Q32 16.3 36.8 17.8" fill="none" stroke="${t.sheen}" stroke-width="0.75" stroke-linecap="round" opacity="0.76"/>
          <path d="M21.8 22.8 Q24.2 20.8 27.6 21.2 M42.2 22.8 Q39.8 20.8 36.4 21.2" fill="none" stroke="${t.hi}" stroke-width="0.82" stroke-linecap="round" opacity="0.7"/>`}
      </g>`}if(e===`single_braid`||e===`bun`){let e=r?18.4:15.6;return`
      <g>
        <path d="M20.6 28.0 C22.5 24.4, 27.6 25.4, 32.2 24.4 C36.8 23.5, 41.4 24.4, 43.4 28.0 L43.6 22.4 L20.4 22.4 Z" fill="${t.deep}" opacity="0.52"/>
        <path d="M18.9 29.4 C18.3 20.6, 23.5 ${e}, 32 ${e} C40.5 ${e}, 45.7 20.6, 45.1 29.4 L43.4 29.3 C43.0 25.3, 40.5 23.1, 36.2 22.7 C32.6 23.4, 28.4 24.9, 24.4 23.1 C22.0 24.4, 21.0 26.6, 20.6 29.3 Z" fill="${t.fill}" stroke="${L}" stroke-width="1.25" stroke-linejoin="round"/>
        <path d="M21.5 25.8 Q22.0 27.8 21.4 29.2 M42.5 25.8 Q42.0 27.8 42.6 29.2" fill="none" stroke="${t.fill}" stroke-width="0.85" stroke-linecap="round"/>
        ${r?`
          <path d="M23.0 23.8 Q27.6 22.4 33.4 22.9" fill="none" stroke="${t.hi}" stroke-width="0.82" stroke-linecap="round" opacity="0.72"/>`:`
          <path d="M24.8 19.3 Q32 17.2 39.2 19.3" fill="none" stroke="${t.hi}" stroke-width="1.15" stroke-linecap="round"/>
          <path d="M27.6 18.0 Q32 16.7 36.4 18.0" fill="none" stroke="${t.sheen}" stroke-width="0.75" stroke-linecap="round" opacity="0.74"/>`}
      </g>`}let i=r?18.4:15.2;return`
    <g>
      <path d="M20.6 28.0 C22.4 24.2, 26.8 25.2, 31.8 24.6 C36.8 25.2, 41.6 24.2, 43.4 28.0 L43.6 22.4 L20.4 22.4 Z" fill="${t.deep}" opacity="0.54"/>
      <path d="M18.9 29.0 C18.1 20.3, 23.2 ${i}, 32 ${i} C40.8 ${i}, 45.9 20.3, 45.1 29.0 L43.4 28.9 C43.0 25.1, 41.2 23.2, 38.2 22.8 C37.2 23.8, 36.4 24.6, 35.5 24.9 C34.8 23.8, 34.0 23.0, 33.1 22.4 C32.0 23.8, 31.0 24.7, 30.0 25.0 C29.1 23.8, 28.2 23.0, 27.2 22.5 C26.2 23.5, 25.4 24.2, 24.6 24.4 C22.2 24.4, 21.0 26.4, 20.6 28.9 Z" fill="${t.fill}" stroke="${L}" stroke-width="1.25" stroke-linejoin="round"/>
      ${r?`
        <path d="M22.4 23.8 Q26.4 22.5 31.4 23.2" fill="none" stroke="${t.hi}" stroke-width="0.82" stroke-linecap="round" opacity="0.72"/>`:`
        <path d="M25.0 18.9 Q32 16.9 39.0 18.9" fill="none" stroke="${t.hi}" stroke-width="1.2" stroke-linecap="round"/>
        <path d="M27.6 17.6 Q32 16.3 36.4 17.6" fill="none" stroke="${t.sheen}" stroke-width="0.75" stroke-linecap="round" opacity="0.74"/>
        <path d="M22.4 22.4 Q24.8 20.7 27.6 21.1 M41.6 22.4 Q39.2 20.7 36.4 21.1" fill="none" stroke="${t.hi}" stroke-width="0.8" stroke-linecap="round" opacity="0.68"/>`}
    </g>`}(c.hairStyle,y,c.hat)}
    ${!(s=c.hat)||s===`none`?``:s===`straw_conical`?`
      <g>
        <path d="M20.8 24.4 Q24.4 41.6 32 45.4 Q39.6 41.6 43.2 24.4" fill="none" stroke="#6f4f28" stroke-width="0.9" stroke-dasharray="1.8 1.2" opacity="0.7"/>
        <path d="M4.4 23.8 L32 6.0 L59.6 23.8 Q32 19.2 4.4 23.8 Z" fill="#e6c674" stroke="${L}" stroke-width="1.38" stroke-linejoin="round"/>
        <path d="M32 6.8 L56.8 22.9 Q44.2 20.6 32 20.8 Z" fill="#cca34b" opacity="0.44"/>
        <path d="M7.6 22.6 L32 7.4 L22.2 21.2 Z" fill="#f7e2a3" opacity="0.42"/>
        <path d="M12.2 21.8 L32 8.6 M18.6 20.9 L32 9.0 M25.2 20.3 L32 9.4 M38.8 20.3 L32 9.4 M45.4 20.9 L32 9.0 M51.8 21.8 L32 8.6" stroke="#b38838" stroke-width="0.82" stroke-linecap="round" opacity="0.85"/>
        <path d="M10.4 20.3 Q32 16.6 53.6 20.3 M16.4 16.4 Q32 13.7 47.6 16.4 M22.6 12.6 Q32 10.9 41.4 12.6" fill="none" stroke="#ae8334" stroke-width="0.8" stroke-dasharray="2.4 1.2" opacity="0.78"/>
        <path d="M15.2 19.4 L17.4 18.2 M23.4 17.8 L25.6 16.9 M38.4 16.9 L40.6 17.8 M46.6 18.2 L48.8 19.4" stroke="#8f6724" stroke-width="0.68" stroke-linecap="round" opacity="0.58"/>
        <path d="M28.1 9.1 Q32 6.2 35.9 9.1" fill="#cfa64f" stroke="${L}" stroke-width="1.05" stroke-linejoin="round"/>
      </g>`:s===`straw_brim`?`
      <g>
        <path d="M17.4 21.8 C17.8 11.2, 46.2 11.2, 46.6 21.8 Z" fill="#eacc7d" stroke="${L}" stroke-width="1.35" stroke-linejoin="round"/>
        <path d="M34.2 12.2 C41.6 13.0, 45.6 16.4, 46.2 21.6 L36.6 21.6 C37.2 17.2, 36.2 14.0, 34.2 12.2 Z" fill="#cca24b" opacity="0.38"/>
        <path d="M20.2 17.8 Q32 15.6 43.8 17.8 M22.2 14.9 Q32 13.1 41.8 14.9" fill="none" stroke="#b58b3a" stroke-width="0.82" stroke-dasharray="2.2 1.2" opacity="0.82"/>
        <path d="M22.8 19.2 L24.2 16.2 M28.2 19.0 L28.8 15.4 M35.8 19.0 L35.2 15.4 M41.2 19.2 L39.8 16.2" stroke="#b58b3a" stroke-width="0.7" opacity="0.55"/>
        <path d="M21.4 13.8 Q26.2 12.2 30.8 12.6" fill="none" stroke="#faf0c8" stroke-width="0.9" stroke-linecap="round" opacity="0.7"/>
        <path d="M17.6 20.1 Q32 22.7 46.4 20.1 L46.6 22.3 Q32 25.1 17.4 22.3 Z" fill="#b7362a" stroke="${L}" stroke-width="1.0"/>
        <path d="M20.0 21.2 Q32 23.2 44.0 21.2" fill="none" stroke="#e46b5c" stroke-width="0.7" opacity="0.65"/>
        <path d="M8.2 23.4 Q32 18.2 55.8 23.4 Q32 26.9 8.2 23.4 Z" fill="#e4c470" stroke="${L}" stroke-width="1.32" stroke-linejoin="round"/>
        <path d="M12.6 23.3 Q32 20.2 51.4 23.3" fill="none" stroke="#b58b3a" stroke-width="0.78" stroke-dasharray="2.2 1.3" opacity="0.72"/>
        <path d="M14.2 22.0 Q24.4 20.0 34.4 20.3" fill="none" stroke="#fbf0ca" stroke-width="0.85" stroke-linecap="round" opacity="0.62"/>
      </g>`:s===`liberation_cap`?`
      <g>
        <path d="M17.9 22.8 C17.7 14.2, 23 11.2, 32 11.2 C41 11.2, 46.3 14.2, 46.1 22.8 Z" fill="#556d42" stroke="${L}" stroke-width="1.35" stroke-linejoin="round"/>
        <path d="M36.8 12.2 C42.4 13.4, 45.8 16.4, 45.9 22.4 L39.2 22.4 C39.4 17.2, 38.6 14.0, 36.8 12.2 Z" fill="#3f5430" opacity="0.45"/>
        <path d="M20.8 15.2 Q32 13.3 43.2 15.2" fill="none" stroke="#75945d" stroke-width="1.0" stroke-linecap="round"/>
        <path d="M22.2 20.6 Q32 19.0 41.8 20.6" fill="none" stroke="#75945d" stroke-width="0.72" stroke-dasharray="1.6 1.3" opacity="0.62"/>
        <path d="M18.1 22.2 Q32 19.5 45.9 22.2 Q41.5 25.5 32 24.9 Q22.5 25.5 18.1 22.2 Z" fill="#3a4d2b" stroke="${L}" stroke-width="1.28" stroke-linejoin="round"/>
        <path d="M21.4 22.6 Q32 21.0 42.6 22.6" fill="none" stroke="#5b7547" stroke-width="0.75" opacity="0.65"/>
        <polygon points="32,14.3 32.85,16.75 35.45,16.8 33.35,18.35 34.12,20.75 32,19.3 29.88,20.75 30.65,18.35 28.55,16.8 31.15,16.75" fill="#d42f25" stroke="#851b14" stroke-width="0.55" stroke-linejoin="round"/>
        <circle cx="31.7" cy="17.1" r="0.45" fill="#ff9e8f" opacity="0.72"/>
      </g>`:s===`blue_worker_cap`?`
      <g>
        <path d="M17.7 23 C17.3 14.0, 23 11.0, 32 11.0 C41 11.0, 46.7 14.0, 46.3 23 Z" fill="#33537c" stroke="${L}" stroke-width="1.35" stroke-linejoin="round"/>
        <path d="M37.4 12.2 C42.8 13.5, 46.1 16.6, 46.1 22.6 L39.6 22.6 C39.8 17.4, 39.0 14.1, 37.4 12.2 Z" fill="#233b59" opacity="0.46"/>
        <path d="M25.5 12.5 Q24.0 17.4 24.2 21.8 M38.5 12.5 Q40.0 17.4 39.8 21.8" fill="none" stroke="#5780b4" stroke-width="0.88" stroke-dasharray="1.8 1.2" opacity="0.75"/>
        <path d="M21.8 15.2 Q26.8 13.4 31.4 13.6" fill="none" stroke="#6b94c7" stroke-width="0.9" stroke-linecap="round" opacity="0.62"/>
        <circle cx="32" cy="11.1" r="1.45" fill="#233b59" stroke="${L}" stroke-width="0.85"/>
        <circle cx="31.6" cy="10.7" r="0.42" fill="#7da4d4" opacity="0.85"/>
        <path d="M18.3 22.2 Q32 19.5 45.7 22.2 Q41 25.6 32 25.0 Q23 25.6 18.3 22.2 Z" fill="#213856" stroke="${L}" stroke-width="1.28" stroke-linejoin="round"/>
        <path d="M21.4 22.5 Q32 21.0 42.6 22.5" fill="none" stroke="#486e9e" stroke-width="0.75" opacity="0.68"/>
      </g>`:s===`towel_wrap`?`
      <g>
        <g stroke="${L}" stroke-width="1.25" stroke-linejoin="round">
          <path d="M44.0 17.5 C47.3 13.4, 51.7 13.7, 51.5 17.4 C51.2 19.5, 48.2 20.6, 45.2 20.4 Z" fill="#f8f3e6"/>
          <path d="M44.6 19.8 C48.4 19.2, 52.5 20.8, 51.2 23.7 C50.2 25.3, 46.8 24.3, 44.2 22.4 Z" fill="#ebe1cc"/>
          <path d="M17.3 23.8 C17.1 16.5, 23 13.5, 32 13.5 C41 13.5, 46.9 16.5, 46.7 23.8 Q32 20.3 17.3 23.8 Z" fill="#fbf6ea"/>
        </g>
        <path d="M45.8 17.6 Q48.3 16.0 50.1 16.9 M45.6 21.3 Q48.2 21.5 50.0 22.6" fill="none" stroke="#c8ba9b" stroke-width="0.85" stroke-linecap="round"/>
        <path d="M19.0 21.4 Q32 18.2 44.8 21.4" fill="none" stroke="#c7b898" stroke-width="0.95" stroke-linecap="round"/>
        <path d="M20.2 18.4 Q32 15.8 43.4 18.4" fill="none" stroke="#d4c7ab" stroke-width="0.9" stroke-linecap="round"/>
        <path d="M23.0 16.0 Q32 14.3 40.6 16.0" fill="none" stroke="#ffffff" stroke-width="0.85" stroke-linecap="round" opacity="0.82"/>
        <circle cx="44.8" cy="19.6" r="2.25" fill="#f3ebd6" stroke="${L}" stroke-width="1.15"/>
        <path d="M43.8 19.2 Q44.8 18.4 45.8 19.4" fill="none" stroke="#c8ba9b" stroke-width="0.75" stroke-linecap="round"/>
      </g>`:s===`red_kerchief`?`
      <g>
        <path d="M17.1 26.4 C16.9 16.7, 23.4 13.5, 32 13.5 C40.6 13.5, 47.1 16.7, 46.9 26.4 C45.2 22.1, 40.6 19.3, 32 19.3 C23.4 19.3, 18.8 22.1, 17.1 26.4 Z" fill="#cb372c" stroke="${L}" stroke-width="1.3" stroke-linejoin="round"/>
        <path d="M18.6 23.2 Q25.0 17.8 32 18.0 Q39.0 17.8 45.4 23.2" fill="none" stroke="#962119" stroke-width="0.95" stroke-linecap="round" opacity="0.62"/>
        <path d="M21.4 16.8 Q32 14.2 42.6 16.8" fill="none" stroke="#ea6b5d" stroke-width="0.85" stroke-linecap="round" opacity="0.58"/>
        <g fill="#fae3c6">
          <circle cx="24.8" cy="17.2" r="1.12"/>
          <circle cx="32" cy="16.1" r="1.18"/>
          <circle cx="39.2" cy="17.2" r="1.12"/>
          <circle cx="20.4" cy="20.2" r="0.72" opacity="0.82"/>
          <circle cx="43.6" cy="20.2" r="0.72" opacity="0.82"/>
        </g>
        <path d="M27.6 45.2 L32 46.9 L36.4 45.2 L35.4 49.6 L32 47.7 L28.6 49.6 Z" fill="#cb372c" stroke="${L}" stroke-width="1.05" stroke-linejoin="round"/>
        <path d="M29.4 47.8 L31.2 46.8 M34.6 47.8 L32.8 46.8" stroke="#962119" stroke-width="0.75" stroke-linecap="round" opacity="0.7"/>
        <circle cx="32" cy="46.4" r="1.65" fill="#e34d3e" stroke="${L}" stroke-width="0.85"/>
        <circle cx="31.5" cy="45.9" r="0.45" fill="#f9a496" opacity="0.72"/>
      </g>`:``}
    ${r?function(e){let t=``;return t=e===`hoe`?`
      <line x1="48.8" y1="57.2" x2="56.4" y2="49.4" stroke="#7d532b" stroke-width="1.75" stroke-linecap="round"/>
      <path d="M54 48.2 L58.4 51.6 L56.8 53.2 L53.2 49.8 Z" fill="#64707a" stroke="${L}" stroke-width="0.8" stroke-linejoin="round"/>`:e===`shovel`?`
      <line x1="49" y1="57" x2="55.6" y2="50.4" stroke="#7d532b" stroke-width="1.65" stroke-linecap="round"/>
      <path d="M54.2 48.8 L58 48.2 L57.4 52.2 L54.6 51.8 Z" fill="#6a7782" stroke="${L}" stroke-width="0.8" stroke-linejoin="round"/>`:e===`sickle`?`
      <line x1="49.6" y1="56.8" x2="52.6" y2="53.8" stroke="#7d532b" stroke-width="1.75" stroke-linecap="round"/>
      <path d="M52.4 53.6 C54 48.6, 58.2 48.6, 57.6 52.8 C56.2 50.8, 54.4 51.2, 53.6 53.8 Z" fill="#7c8a94" stroke="${L}" stroke-width="0.82" stroke-linejoin="round"/>`:e===`bucket`?`
      <path d="M49.6 51.4 L56.4 51.4 L55.4 57.2 L50.6 57.2 Z" fill="#3a7a99" stroke="${L}" stroke-width="0.88" stroke-linejoin="round"/>
      <path d="M50.4 51.4 Q53 47.6 55.6 51.4" fill="none" stroke="${L}" stroke-width="0.9"/>`:e===`clipboard`?`
      <rect x="49.5" y="48.8" width="7" height="8.6" rx="1" fill="#f7eedb" stroke="${L}" stroke-width="0.9"/>
      <rect x="51.4" y="47.8" width="3.2" height="1.7" rx="0.5" fill="#9a6c34" stroke="${L}" stroke-width="0.68"/>
      <line x1="51" y1="51.8" x2="55" y2="51.8" stroke="#2f6a37" stroke-width="0.88"/>
      <line x1="51" y1="54.2" x2="54.4" y2="54.2" stroke="${L}" stroke-width="0.82"/>`:`
      <path d="M49.2 52.2 L56.8 52.2 L55.8 57 L50.2 57 Z" fill="#cfa052" stroke="${L}" stroke-width="0.9" stroke-linejoin="round"/>
      <path d="M50.4 52.2 Q53 48 55.6 52.2" fill="none" stroke="#8c6226" stroke-width="0.95"/>`,`
    <g>
      <circle cx="53" cy="53" r="8.8" fill="#fcf6e9" stroke="${L}" stroke-width="1.2"/>
      <circle cx="53" cy="53" r="7.5" fill="none" stroke="#d8c39b" stroke-width="0.7" opacity="0.75"/>
      ${t}
    </g>`}(c.tool):``}
    <circle cx="32" cy="32" r="31.1" fill="none" stroke="${L}" stroke-width="1.1" opacity="0.2"/>
  </svg>`;return ut.set(m,w),w}var an={grain:`grain`,crop:`wheat`,good:`grain`,manure:`manure`,workpoints:`workpoints`,field_yield:`red-flag`,sown_fields:`plow`,fertility:`soil`};function V(e){return String(e??``).replace(/&/g,`&amp;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`).replace(/"/g,`&quot;`)}function t(e){return!e||!e.orderBoard?`orders:none`:`orders:${ie(e)}:${e.orderBoard.orders.length}`}function sn({state:e,mobile:t=!1}={}){if(!e||!e.orderBoard)return``;let n=ie(e),r=e.orderBoard.orders.length,i=n>0?`公社任务板：${n} 张任务单可交付`:`公社任务板（${r} 张在办）`;return`<button id="btn-orders" class="orders-hud-btn ${n>0?`has-ready`:``}" data-action="drawer" data-drawer="orders" title="${i}" aria-label="${i}">
    ${I(`dispatch-bell`,{size:15})}${t?``:`<span class="orders-hud-label">任务板</span>`}
    ${n>0?`<em class="orders-hud-badge tabular">${n}</em>`:``}
  </button>`}function n(e,t=!1){if(!e||!e.orderBoard)return`drawer|orders|none`;let n=e.orderBoard,r=e.goods||{};return[`drawer|orders`,t,Math.round(e.reputation||0),Math.floor(e.grain||0),Math.floor(e.workpoints||0),e.manure,`${Math.floor(r.flour||0)}:${Math.floor(r.oil||0)}:${Math.floor(r.baskets||0)}`,e.totalTermsElapsed,n.lastRerollTerm,n.completedCount,n.expiredCount,k(e),(e.tiles||[]).map(e=>e.kind===`field`?`${e.cropId||``}${Math.round(e.fertility||0)}`:``).join(``),n.orders.map(e=>`${e.id}:${Math.floor(e.progress||0)}:${e.best||0}`).join(`,`)].join(`|`)}function r({state:e,enterAnim:t=!1}={}){if(!e||!e.orderBoard)return``;let n=ee(e),r=Math.max(0,5-n.slots),a=`公社任务板 · 上级交办`,o=n.reputation.tierIndex>=1,s=n.slots-3-!!o>=1,c=[];return o||c.push(`评上「先进生产队」可多挂 1 张`),s||c.push(`完成 2 项跃迁里程碑可多挂 1 张`),`
    <section class="hud-drawer drawer-orders ${t?`enter-anim`:``}" aria-label="${a}">
      <header class="sheet-head drawer-sheet-head">
        <div class="sheet-handle" aria-hidden="true"></div>
        <div class="drawer-head">
          <div class="drawer-title-wrap">
            <span class="drawer-title-ico">${I(`dispatch-bell`,{size:17})}</span>
            <span class="drawer-title">${a}</span>
            <span class="drawer-pill tabular">${n.orders.length}/${n.slots}</span>
          </div>
          <button class="insp-close" data-action="close-drawer" title="关闭抽屉" aria-label="关闭抽屉">${I(`close`,{size:15})}</button>
        </div>
      </header>
      <div class="sheet-body drawer-body orders-body">
        <div class="orders-masthead">
          <div class="orders-masthead-org">红星人民公社革命委员会</div>
          <div class="orders-masthead-title">任 务 通 知</div>
          <div class="orders-masthead-rule"><span>公社发〔${e.year}〕${String(n.completedCount+n.expiredCount+1).padStart(2,`0`)}号</span></div>
        </div>
        ${function(e){let t=e.next?`再得 <strong class="tabular">${e.toNext}</strong> 点声望评为「${e.next.name}」`:`已是全公社学习的榜样`;return`
    <section class="orders-rep">
      <div class="orders-rep-seal tier-${e.tier.id}" aria-hidden="true">${e.tier.name.slice(0,2)}</div>
      <div class="orders-rep-body">
        <div class="orders-rep-top">
          <strong class="orders-rep-name">${e.tier.name}</strong>
          <span class="orders-rep-val tabular">声望 ${e.reputation}</span>
        </div>
        <div class="orders-rep-track" aria-label="声望档位">
          ${oe.map((t,n)=>`<span class="orders-rep-seg ${n<e.tierIndex?`done`:n===e.tierIndex?`cur`:``}">${n===e.tierIndex?`<i style="width:${Math.round(e.ratio*100)}%"></i>`:``}<b>${t.name}</b></span>`).join(``)}
        </div>
        <div class="orders-rep-hint">${t}</div>
        <div class="orders-rep-perks">${e.tier.perks.map(e=>`<span class="orders-perk">${V(e)}</span>`).join(``)}</div>
      </div>
    </section>`}(n.reputation)}
        <div class="orders-meta tabular">
          <span>已完成 ${n.completedCount} 张</span>
          <span>逾期 ${n.expiredCount} 张</span>
          <span class="${n.canReroll?``:`used`}">${n.canReroll?`本节气可免费换单 1 次`:`本节气换单已用`}</span>
        </div>
        <div class="orders-grid">
          ${n.orders.map((e,t)=>function(e,t,n){let{order:r,progress:a,remainingTerms:o,requirementText:s,template:c}=e,l=o<=1,u=r.req&&r.req.kind===`good`,d=r.req.kind===`crop`?function(e){let t=e.req&&e.req.cropIds||[];return t.some(e=>e===`rice`||e===`hybrid_rice`)?`rice`:t.includes(`soybean`)?`crop-soybean`:`wheat`}(r):u?function(e){let t=e&&e.req?i(e.req.goodId):null;return t&&t.icon||`grain`}(r):an[r.req.kind]||`detail`,f=Math.round(a.ratio*100),p=a.unit,m=[`grain`,`crop`,`good`,`manure`,`workpoints`].includes(r.req.kind),h=u?i(r.req.goodId):null,g=u&&c&&c.reward&&typeof c.reward.premium==`number`?Math.round((c.reward.premium-1)*100):0,_=u?`<div class="order-good-tags" style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin:-2px 0 1px"><span class="order-good-badge order-reward-pill wp">${I(`milestone`,{size:11})}${V(c&&c.featuredTag||`精加工高奖单`)}${g>0?` · 较统购 +${g}%`:``}</span>${h?`<span class="order-term-chip" style="font-size:10.5px">${V(h.name)}（${V(h.unit)}）</span>`:``}</div>`:``;return`
    <article class="order-card ${u?`order-good`:``} ${a.deliverable?`ready`:``} ${l?`urgent`:``}" style="--order-i:${n}${u&&!a.deliverable&&!l?`;border-top-color:var(--harvest-gold, #c88c22)`:``}">
      ${a.deliverable?`<div class="order-ready-stamp" aria-hidden="true">可交付</div>`:``}
      <header class="order-card-head">
        <span class="order-no tabular">第${String(n+1).padStart(2,`0`)}号</span>
        <span class="order-issuer">${V(r.issuer)}</span>
        <span class="order-term-chip tabular ${l?`urgent`:``}" title="到期后扣少量声望，不罚资源">${l?`本节气到期`:`剩 ${o} 节气`}</span>
      </header>
      <h3 class="order-title">${V(r.title)}</h3>
      ${_}
      ${c&&c.text?`<p class="order-text">${V(c.text)}</p>`:``}
      <div class="order-req">
        <span class="order-req-ico">${I(d,{size:14})}</span>
        <span class="order-req-text">${V(s)}${m?``:`<em class="order-req-note">（达标即可，不扣库存）</em>`}</span>
      </div>
      <div class="order-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${f}">
        <div class="order-progress-fill" style="width:${f}%"></div>
        <span class="order-progress-label tabular">${a.current}${p} / ${a.amount}${p}</span>
      </div>
      ${!a.deliverable&&a.reason?`<div class="order-reason">${V(a.reason)}</div>`:``}
      <footer class="order-foot">
        <div class="order-rewards">${function(e){let t=[];return e.workpoints&&t.push(`<span class="order-reward-pill wp tabular">${I(`workpoints`,{size:11})}工分 +${e.workpoints}</span>`),e.grain&&t.push(`<span class="order-reward-pill grain tabular">${I(`grain`,{size:11})}余粮 +${e.grain}</span>`),e.manure&&t.push(`<span class="order-reward-pill manure tabular">${I(`manure`,{size:11})}农家肥 +${e.manure}</span>`),e.reputation&&t.push(`<span class="order-reward-pill rep tabular">${I(`red-flag`,{size:11})}声望 +${e.reputation}</span>`),t.join(``)}(r.reward||{})}</div>
        <div class="order-actions">
          <button class="btn-ghost btn-sm order-reroll-btn" data-action="order-reroll" data-order="${r.id}" ${t?``:`disabled`} title="${t?`免费换一张新任务单（每节气限 1 次）`:`本节气换单机会已用`}">换单</button>
          <button class="btn-primary btn-sm order-deliver-btn" data-action="order-deliver" data-order="${r.id}" ${a.deliverable?``:`disabled`} title="${a.deliverable?`交付并领取奖励`:V(a.reason)}">交付</button>
        </div>
      </footer>
    </article>`}(e,n.canReroll,t)).join(``)}
          ${Array.from({length:r}).map(()=>`
            <div class="order-card locked">
              <span class="order-locked-ico">${I(`lock`,{size:16})}</span>
              <span class="order-locked-text">${c.join(`；`)}</span>
            </div>`).join(``)}
        </div>
        ${n.log.length?`
          <div class="chron-divider"><span>任务记录</span></div>
          <ul class="orders-log">${n.log.slice(0,6).map(e=>`<li>${V(e)}</li>`).join(``)}</ul>`:``}
        <p class="orders-foot-note">逾期未完成只扣少量声望，不罚口粮与工分；每节气交替时公社会补派新任务。</p>
      </div>
    </section>`}var un=[{id:`processing`,label:`集体工坊`,icon:`threshing`},{id:`automation`,label:`村委自动化`,icon:`workers`},{id:`village`,label:`村容评比`,icon:`red-flag`}],dn={running:`运转中`,paused:`已暂停`,no_workers:`缺在岗社员`,no_input:`待补原料`,constructing:`施工中`,idle:`待命`};function H(e){return String(e??``).replace(/&/g,`&amp;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`).replace(/"/g,`&quot;`)}function er(e){return un.some(t=>t.id===e)?e:`processing`}function tr(e){if(!e)return`p1:none`;let t=e.goods||{},n=e.automation&&e.automation.roles?e.automation.roles:{},r=[`captain`,`scorer`,`keeper`].map(e=>`${+!!n[e]?.unlocked}${+!!n[e]?.enabled}`).join(``),i=D(e);return`p1:${Math.floor(t.flour||0)}:${Math.floor(t.oil||0)}:${Math.floor(t.baskets||0)}:${r}:${i.score}:${i.tier}`}function nr({state:e,mobile:t=!1}={}){if(!e)return``;let n=D(e),r=ae(e).roles.filter(e=>e.canUnlock).length,i=e.goods||{},a=(i.flour||0)>0||(i.oil||0)>0||(i.baskets||0)>0,o=`集体工坊 · 村委自动化 · 村容评比（${n.tierLabel} ${n.score}分）`;return`<button id="btn-p1" class="p1-hud-btn ${r>0?`has-ready`:``}" data-action="drawer" data-drawer="p1" title="${H(o)}" aria-label="${H(o)}">
    ${I(`threshing`,{size:15})}${t?``:`<span class="p1-hud-label">工坊村务</span>`}
    ${r>0?`<em class="p1-hud-badge tabular">${r}</em>`:a?`<em class="p1-hud-badge soft tabular">${n.score}</em>`:``}
  </button>`}function rr(e,t=`processing`,n=!1){if(!e)return`drawer|p1|none`;let r=er(t),i=e.goods||{},a=e.processing||{},o=e.automation&&e.automation.roles?e.automation.roles:{},s=D(e),c=(e.tiles||[]).filter(e=>e&&(e.kind===`mill`||e.kind===`oil_press`||e.kind===`bamboo_shop`)).map(e=>`${e.id}:${e.fog}:${Math.round(e.processProgress||0)}:${+!!e.processPaused}:${e.processStatus||``}`).join(`,`),l=[`captain`,`scorer`,`keeper`].map(e=>{let t=o[e];if(!t)return`0`;let n=t.options?Object.values(t.options).map(e=>+!!e).join(``):``;return`${+!!t.unlocked}${+!!t.enabled}:${t.officerId||``}:${n}`}).join(`;`);return[`drawer|p1`,r,!!n,Math.floor(e.grain||0),Math.floor(e.workpoints||0),Math.floor(e.manure||0),Math.round(e.reputation||0),e.termIndex,Math.floor(i.flour||0),Math.floor(i.oil||0),Math.floor(i.baskets||0),a.autoEnabled?Object.values(a.autoEnabled).map(e=>+!!e).join(``):``,c,l,s.score,s.reviewCount,s.stats?`${+!!s.stats.canalOpen}:${s.stats.facilityKindCount||0}:${s.stats.fieldCount||0}:${s.stats.stoneRoads||0}`:``].join(`|`)}function ir(e,t={}){let n=e&&typeof e==`object`&&`state`in e&&!(`tiles`in e),r=n?e.state:e,i=n?e:t||{};if(!r)return``;let a=er(i.activeTab),o=!!i.mobile,s=!!i.enterAnim,c=a===`automation`?function(e){let t=ae(e);return`
    <div class="p1-section">
      <div class="p1-banner">
        <div class="p1-banner-main">
          <strong>生产队村委自动化岗位</strong>
          <span class="p1-banner-sub tabular">已设立 ${t.unlockedCount}/${t.totalCount} 岗 · 运行中 ${t.activeCount} 岗 · 里程碑 ${t.doneMilestones}</span>
        </div>
      </div>

      <div class="p1-role-list">
        ${t.roles.map(e=>`
          <article class="p1-role-card ${e.unlocked?e.enabled?`active`:`paused`:`locked`}" style="--role-accent:${e.color}">
            <header class="p1-role-head">
              <div class="p1-role-badge">${H(e.badge)}</div>
              <div class="p1-role-title-wrap">
                <div class="p1-role-name-row">
                  <h4>${H(e.name)}</h4>
                  <span class="p1-role-effect">${H(e.effectReadout)}</span>
                </div>
                <p class="p1-role-summary">${H(e.summary)}</p>
              </div>
              ${e.unlocked?`
                <button class="p1-toggle-btn ${e.enabled?`on`:``}" data-p1-action="toggle-auto-opt" data-role="${e.id}" data-key="enabled" aria-pressed="${e.enabled?`true`:`false`}">
                  ${e.enabled?`运行中`:`已暂停`}
                </button>`:`
                <button class="btn-primary btn-sm" data-p1-action="unlock-role" data-role="${e.id}" ${e.canUnlock?``:`disabled`} title="${H(e.unlockReason||e.unlockHint)}">
                  设立 (${e.unlockCostWorkpoints}工分)
                </button>`}
            </header>

            ${e.unlocked?`
              <div class="p1-officer-row">
                <span class="p1-officer-label">委任社员：</span>
                <select class="p1-officer-select" data-p1-action="assign-officer" data-role="${e.id}" aria-label="委任${H(e.name)}">
                  <option value="">暂未委任（基础运行）</option>
                  ${t.availableOfficers.map(t=>{let n=e.preferredSpecialties.includes(t.specId);return`<option value="${H(t.id)}" ${e.officerId===t.id?`selected`:``}>${H(t.name)} · ${H(t.specName)}${t.stars}★${n?`（对口）`:``}</option>`}).join(``)}
                </select>
                ${e.officer?`<button class="btn-ghost btn-xs" data-p1-action="assign-officer" data-role="${e.id}" data-villager="">卸任</button>`:``}
              </div>
              <div class="p1-opt-list">
                ${e.options.map(t=>`
                  <button class="p1-opt-row ${t.value?`on`:``}" data-p1-action="toggle-auto-opt" data-role="${e.id}" data-key="${t.key}" aria-pressed="${t.value?`true`:`false`}">
                    <span class="p1-opt-check">${t.value?`✓`:``}</span>
                    <span class="p1-opt-text"><strong>${H(t.label)}</strong><em>${H(t.desc)}</em></span>
                  </button>`).join(``)}
              </div>
            `:`
              <div class="p1-role-lock-hint">${I(`lock`,{size:12})}<span>${H(e.unlockReason||e.unlockHint)}</span></div>
            `}
          </article>`).join(``)}
      </div>

      ${t.log.length>0?`
        <div class="p1-subhead">近期岗位简报</div>
        <ul class="p1-log">${t.log.slice(0,6).map(e=>`<li>${H(e)}</li>`).join(``)}</ul>
      `:``}
    </div>`}(r):a===`village`?function(e){let t=D(e),n=Math.round(t.migrationBonus*100),r=Object.values(t.canteenDormBonusMap||{}).filter(e=>e>0).length,i=Object.keys(t.canteenDormBonusMap||{}).length,a=Object.keys(t.canalPaddyBonusMap||{}).length;return`
    <div class="p1-section">
      <div class="p1-score-hero tier-${t.tier}">
        <div class="p1-score-dial tabular">
          <strong>${t.score}</strong>
          <span>/ 100</span>
        </div>
        <div class="p1-score-meta">
          <div class="p1-score-tier-row">
            <span class="p1-tier-seal tier-${t.tier}">${H(t.tierLabel)}</span>
            <span class="p1-mig-pill tabular">自然迁入 +${n}%</span>
          </div>
          <p class="p1-score-desc">${H(t.tierDesc)}</p>
          <div class="p1-score-next tabular">
            下次季末评比：<b>${H(t.nextReviewTermName)}</b>（${t.nextReviewInTerms===0?`本节气评定`:`还有 ${t.nextReviewInTerms} 节气`}）· 历史最高 ${t.bestScore} 分
          </div>
        </div>
      </div>

      <div class="p1-tier-strip">
        ${t.tiers.map(e=>`
          <div class="p1-tier-step ${t.tier===e.id?`cur`:t.score>=e.min?`done`:``}">
            <strong>${H(e.label)}</strong>
            <span class="tabular">${e.min===0?`<45分`:`${e.min}+分`} · 迁入+${Math.round(e.migrationBonus*100)}%</span>
          </div>`).join(``)}
      </div>

      <div class="p1-subhead">村容四维拆解（满分 100 分）</div>
      <div class="p1-breakdown-list">
        ${t.breakdown.map(e=>{let t=Math.round(e.score/e.max*100);return`
            <article class="p1-dim-card">
              <div class="p1-dim-head">
                <strong>${H(e.label)}</strong>
                <span class="p1-dim-val tabular">${e.score} / ${e.max}</span>
              </div>
              <div class="p1-dim-bar"><i style="width:${t}%"></i></div>
              ${e.detail?`<p class="p1-dim-tip tabular">构成：${H(e.detail)}</p>`:``}
              <p class="p1-dim-tip">建议：${H(e.tip)}</p>
            </article>`}).join(``)}
      </div>

      <div class="p1-subhead">村落邻接与风貌要点</div>
      <div class="p1-synergy-box">
        <div class="p1-syn-item"><span>大队食堂覆盖民房</span><strong class="tabular">${r}/${i} 院（体力恢复 +25%）</strong></div>
        <div class="p1-syn-item"><span>临活水古渠水田</span><strong class="tabular">${a} 块（稻作增产 +8%）</strong></div>
        <div class="p1-syn-item"><span>畜圈卫生违章（&lt;6m）</span><strong class="tabular">${t.stats.hygieneViolations} 处</strong></div>
        <div class="p1-syn-item"><span>古渠活水绕村</span><strong class="tabular">${t.stats.canalOpen?`已通水（+6绿化/+1用水）`:`待疏通（通水+7分）`}</strong></div>
        <div class="p1-syn-item"><span>配套建筑多样性</span><strong class="tabular">${t.stats.facilityKindCount||0} 类（新增 ${t.stats.extraFacilityKinds||0}/6）</strong></div>
        <div class="p1-syn-item"><span>成片熟田与青石街</span><strong class="tabular">${t.stats.fieldCount||0} 块田 · 青石 ${t.stats.stoneRoads||0}/12 格</strong></div>
      </div>

      ${t.history.length>0?`
        <div class="p1-subhead">历季村容评比公榜</div>
        <ul class="p1-log">
          ${t.history.slice(0,6).map(e=>`
            <li>${H(e.stamp)}：<strong>${H(e.tierLabel)}</strong>（${e.score}分）${e.workpoints>0?` · 奖工分 +${e.workpoints}、声望 +${e.reputation}`:``}</li>`).join(``)}
        </ul>
      `:`<div class="p1-empty-hint">每逢季末（谷雨 / 大暑 / 霜降 / 大寒）公社将下村评比并发放工分与声望奖励。</div>`}
    </div>`}(r):function(e){let t=ue(e);return`
    <div class="p1-section">
      <div class="p1-banner">
        <div class="p1-banner-main">
          <strong>集体工坊 · 副业深加工库存</strong>
          <span class="p1-banner-sub">持箩筐享全场收获 <b class="tabular">+${t.basketBonus.bonusPct}%</b>（上限 +12%）${t.keeperBoostActive?` · 保管员补给提速 +15%`:``}</span>
        </div>
      </div>

      <div class="p1-goods-grid">
        ${t.goodsList.map(e=>{let t=e.count>0,n=e.id===`flour`&&e.count>0,r=Math.min(e.count,e.sellBatchSize||10);return`
            <article class="p1-good-card" style="--good-accent:${e.color}">
              <div class="p1-good-head">
                <span class="p1-good-ico">${I(e.icon,{size:15})}</span>
                <div class="p1-good-title">
                  <h4>${H(e.name)}</h4>
                  <span class="p1-good-stock tabular">${e.count}<em>${H(e.unit)}</em></span>
                </div>
              </div>
              <p class="p1-good-desc">${H(e.desc)}</p>
              <div class="p1-good-actions">
                ${e.id===`flour`?`
                  <button class="btn-primary btn-sm" data-p1-action="convert-flour" data-amount="${Math.min(e.count,10)||10}" ${n?``:`disabled`} title="1 斤面粉兑 2.2 斤集体口粮">
                    兑口粮${n?`(${Math.min(e.count,10)}斤)`:``}
                  </button>`:``}
                <button class="btn-ghost btn-sm" data-p1-action="sell-good" data-good="${e.id}" data-amount="${r||e.sellBatchSize}" ${t?``:`disabled`}>
                  统购${t?`(${r}${H(e.unit)})`:``}
                </button>
                <button class="btn-ghost btn-sm" data-p1-action="sell-good" data-good="${e.id}" data-amount="all" ${t?``:`disabled`}>
                  全售
                </button>
              </div>
            </article>`}).join(``)}
      </div>

      <div class="p1-subhead">工坊配方与运行开关</div>
      <div class="p1-workshop-list">
        ${t.recipes.map(e=>{let n=t.workshops.filter(t=>t.kind===e.buildingKind);return`
            <article class="p1-recipe-card">
              <div class="p1-recipe-top">
                <div class="p1-recipe-name">
                  <strong>${H(e.buildingName)}</strong>
                  <span class="p1-chip tabular">已建 ${e.builtCount}${e.buildingCount>0?`（在建 ${e.buildingCount}）`:``}</span>
                </div>
                <button class="p1-toggle-btn ${e.autoEnabled?`on`:``}" data-p1-action="toggle-workshop" data-target="${e.buildingKind}" aria-pressed="${e.autoEnabled?`true`:`false`}">
                  ${e.autoEnabled?`自动加工：开`:`自动加工：关`}
                </button>
              </div>
              <div class="p1-recipe-flow">
                <span class="p1-flow-in">${H(e.inputLabel)}</span>
                <span class="p1-flow-arrow">→</span>
                <span class="p1-flow-out">${H(e.outputLabel)}</span>
              </div>
              <p class="p1-recipe-usage">${H(e.usageLabel)}</p>
              ${n.length>0?`
                <div class="p1-instance-list">
                  ${n.map(e=>{let t=Math.round(e.ratio*100);return`
                      <div class="p1-instance-row">
                        <span class="p1-inst-name">${H(e.name)}</span>
                        <span class="p1-inst-meta tabular">在岗 ${e.workersCount}/${e.maxWorkers}${e.specBonusPct>0?` · 特长+${e.specBonusPct}%`:``}</span>
                        <span class="p1-inst-status status-${e.status}">${dn[e.status]||e.status}</span>
                        <div class="p1-mini-bar"><i style="width:${t}%"></i></div>
                        <button class="btn-ghost btn-xs" data-p1-action="toggle-workshop" data-target="${e.id}">${e.paused?`恢复`:`暂停`}</button>
                      </div>`}).join(``)}
                </div>`:`<div class="p1-empty-hint">尚未修建${H(e.buildingName)}，请前往底栏「营造」建造。</div>`}
            </article>`}).join(``)}
      </div>

      <div class="p1-subhead">农工生态闭环一览</div>
      <div class="p1-loops-grid">
        ${t.loops.map(e=>`
          <div class="p1-loop-card">
            <div class="p1-loop-title">${H(e.title)}</div>
            <div class="p1-loop-steps">${e.steps.map(e=>`<span>${H(e)}</span>`).join(`<em>→</em>`)}</div>
            <div class="p1-loop-hi">${H(e.highlight)}</div>
          </div>`).join(``)}
      </div>
    </div>`}(r);return`
    <section class="hud-drawer drawer-p1 ${o?`is-mobile`:``} ${s?`enter-anim`:``}" aria-label="集体工坊与村务建设">
      <header class="sheet-head drawer-sheet-head">
        <div class="sheet-handle" aria-hidden="true"></div>
        <div class="drawer-head">
          <div class="drawer-title-wrap">
            <span class="drawer-title-ico">${I(`threshing`,{size:17})}</span>
            <span class="drawer-title">工坊 · 村委 · 村容</span>
          </div>
          <button class="insp-close" data-action="close-drawer" title="关闭抽屉" aria-label="关闭抽屉">${I(`close`,{size:15})}</button>
        </div>
        <nav class="p1-tabs" role="tablist" aria-label="村务标签页">
          ${un.map(e=>`
            <button
              class="p1-tab-btn ${a===e.id?`active`:``}"
              role="tab"
              aria-selected="${a===e.id?`true`:`false`}"
              data-p1-action="switch-tab"
              data-tab="${e.id}"
            >${I(e.icon,{size:14})}<span>${H(e.label)}</span></button>`).join(``)}
        </nav>
      </header>
      <div class="sheet-body drawer-body p1-body">
        ${c}
      </div>
    </section>`}function ar(e,t,n={},{setTab:r}={}){if(!e||!t)return{ok:!1,handled:!1};switch(t){case`switch-tab`:{let e=er(n.tab);return typeof r==`function`&&r(e),{ok:!0,handled:!0,tab:e}}case`convert-flour`:return{...C(e,n.amount===`all`?`all`:Number(n.amount)||10),handled:!0};case`sell-good`:return{...T(e,n.good,n.amount===`all`?`all`:Number(n.amount)||1),handled:!0};case`toggle-workshop`:return{...ce(e,n.target),handled:!0};case`unlock-role`:return{...A(e,n.role),handled:!0};case`assign-officer`:return{...O(e,n.role,n.villager||null),handled:!0};case`toggle-auto-opt`:return{...te(e,n.role,n.key),handled:!0};default:return{ok:!1,handled:!1}}}var U=[{id:`almanac`,label:`节气农谚`,icon:`season-spring`},{id:`stories`,label:`社员故事`,icon:`workers`},{id:`legacy`,label:`时代传承`,icon:`tab-chronicle`}];function W(e){return String(e??``).replace(/&/g,`&amp;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`).replace(/"/g,`&quot;`)}function or(e){if(!e||typeof e!=`object`)return``;let t=[];return e.grain&&t.push(`<span class="p2-reward-pill grain tabular">${I(`grain`,{size:11})}余粮 +${e.grain}</span>`),e.workpoints&&t.push(`<span class="p2-reward-pill wp tabular">${I(`workpoints`,{size:11})}工分 +${e.workpoints}</span>`),e.manure&&t.push(`<span class="p2-reward-pill manure tabular">${I(`manure`,{size:11})}农家肥 +${e.manure}</span>`),e.reputation&&t.push(`<span class="p2-reward-pill rep tabular">${I(`red-flag`,{size:11})}声望 +${e.reputation}</span>`),e.morale&&t.push(`<span class="p2-reward-pill morale tabular">${I(`morale`,{size:11})}士气 +${e.morale}</span>`),t.join(``)}function G(e){if(!e||typeof e!=`object`)return{total:0,stories:0,almanac:0,legacy:0};let t=re(e),n=ne(e),r=S(e),i=t.totalClaimableCount,a=n.pendingCount;return{total:a+i+r,stories:a,almanac:i,legacy:r}}function sr(e,t=`almanac`){let n=U.some(e=>e.id===t)?t:`almanac`;if(!e||typeof e!=`object`)return n;let r=G(e);return r.stories>0?`stories`:r.almanac>0?`almanac`:r.legacy>0?`legacy`:n}function cr(e){if(!e||typeof e!=`object`)return`p2:none`;let t=G(e),n=e.almanac&&e.almanac.activeFestival,r=e.legacy&&e.legacy.generation||1;return`p2:${t.total}:${t.stories}:${t.almanac}:${t.legacy}:${n?`${n.id}.${n.completed}.${n.claimed}`:`nofest`}:g${r}`}function lr({state:e,mobile:t=!1}={}){if(!e||typeof e!=`object`)return``;let n=G(e),r=e.almanac&&e.almanac.activeFestival,i=[];n.stories>0&&i.push(`${n.stories} 篇待读社员故事`),n.almanac>0&&i.push(`${n.almanac} 项节气奖励可领`),n.legacy>0&&i.push(`${n.legacy} 项村志传承可升`);let a=i.length>0?`风物志：${i.join(`、`)}`:`风物志（节气农谚 · 社员故事 · 时代传承）`;return`<button id="btn-p2" class="p2-hud-btn ${n.total>0?`has-badge`:``} ${r&&!r.claimed?`has-festival`:``}" data-action="drawer" data-drawer="p2" data-p2-action="open-drawer" title="${W(a)}" aria-label="${W(a)}">
    ${I(`tab-chronicle`,{size:15})}${t?``:`<span class="p2-hud-label">风物志</span>`}
    ${n.total>0?`<em class="p2-hud-badge tabular">${n.total}</em>`:``}
  </button>`}function ur(e,t=`almanac`,n=!1){if(!e||typeof e!=`object`)return`drawer|p2|${t}|none`;let r=U.some(e=>e.id===t)?t:`almanac`,i=G(e),a=e.almanac||{},o=e.stories||{},c=e.legacy||{},l=a.activeFestival;return[`drawer|p2`,r,!!n,e.year,e.termIndex,Math.floor(e.grain||0),Math.floor(e.workpoints||0),Math.floor(e.seasonGrainHarvested||0),Math.floor(e.seasonWorkpoints||0),Math.round(e.reputation||0),Math.round(e.morale||0),e.redFlags||0,!!e.victoryAchieved,i.total,(a.collectedIds||[]).length,(a.claimedSeasons||[]).join(`,`),l?`${l.id}:${l.completed}:${l.claimed}`:`nf`,(o.pending||[]).map(e=>e.id).join(`,`),(o.unlockedIds||[]).length,o.migrationBoostTerms||0,c.generation||1,c.points||0,s.map(e=>c.perks&&c.perks[e.id]||0).join(`.`),Array.isArray(e.techs)?e.techs.join(`,`):``,Array.isArray(e.tiles)?e.tiles.filter(e=>e&&e.kind===`field`&&e.fog===`unlocked`).length:0].join(`|`)}function dr(e){let t=m[e.theme]||m.craft,n=e.partnerName?`${e.leadName}（${e.leadRole}） · ${e.partnerName}（${e.partnerRole}）`:`${e.leadName}（${e.leadRole}）`;return`
    <article class="p2-story-card" style="--p2-theme-color:${t.color}">
      <header class="p2-story-head">
        <span class="p2-story-theme-pill">${W(t.name)} · ${W(e.badge)}</span>
        <span class="p2-story-stamp">${W(e.stamp)}</span>
      </header>
      <h3 class="p2-story-title">${W(e.title)}</h3>
      <div class="p2-story-cast">${I(`workers`,{size:13})}<span>${W(n)}</span></div>
      <p class="p2-story-text">${W(e.text)}</p>
      <div class="p2-story-choices">
        ${e.choices.map(t=>`
          <button class="p2-choice-btn" data-p2-action="story-choice" data-p2-story="${W(e.id)}" data-p2-choice="${W(t.id)}">
            <span class="p2-choice-label">${W(t.label)}</span>
            <span class="p2-choice-hint">${W(t.hint)}</span>
          </button>
        `).join(``)}
      </div>
    </article>`}function ei(e,{activeTab:t=`almanac`,mobile:n=!1,enterAnim:r=!1}={}){if(!e||typeof e!=`object`)return``;let i=U.some(e=>e.id===t)?t:`almanac`,a=G(e),o={almanac:a.almanac,stories:a.stories,legacy:a.legacy},c=i===`stories`?function(e){let t=ne(e);return`
    <div class="p2-tab-pane p2-stories-pane">
      ${t.migrationBoost.active?`
        <div class="p2-boost-banner">
          ${I(`red-flag`,{size:14})}
          <span>喜事传十里：邻村投亲迁入概率 +${Math.round(t.migrationBoost.bonus*100)}%（余 ${t.migrationBoost.remainingTerms} 节气）</span>
        </div>
      `:``}

      <div class="p2-section-bar">
        <div class="p2-section-title">待阅社员小故事</div>
        <div class="p2-section-stat tabular">待回应 <strong>${t.pendingCount}</strong> 篇</div>
      </div>

      ${t.pending.length>0?`
        <div class="p2-story-list">
          ${t.pending.map(dr).join(``)}
        </div>
      `:`
        <div class="p2-empty-card">
          暂无待回应的村里故事。随着节气推进，老把式传艺、知青夜读、婚嫁添丁与邻里巧手革新会陆续悄悄记在册中，绝不打断你的排兵布阵。
        </div>
      `}

      ${t.resolvedHistory.length>0?`
        <div class="p2-section-bar">
          <div class="p2-section-title">近期佳话记录</div>
          <div class="p2-section-stat tabular">共 ${t.resolvedHistory.length} 篇</div>
        </div>
        <ul class="p2-story-log">
          ${t.resolvedHistory.slice(0,6).map(e=>`
            <li>
              <div class="p2-story-log-head">
                <strong>${W(e.title)}</strong>
                <span>${W(e.castNames.join(`、`))} · ${W(e.stamp)}</span>
              </div>
              <p>${W(e.outcomeText)}${e.effectsSummary?` <em>（${W(e.effectsSummary)}）</em>`:``}</p>
            </li>
          `).join(``)}
        </ul>
      `:``}

      <div class="p2-section-bar">
        <div class="p2-section-title">青禾人物志图鉴</div>
        <div class="p2-section-stat tabular">已收录 <strong>${t.unlockedCount}</strong> / ${t.totalTemplates}</div>
      </div>
      <div class="p2-theme-grid">
        ${t.themes.map(e=>`
          <section class="p2-theme-card" style="--p2-theme-color:${e.color}">
            <header class="p2-theme-head">
              <strong>${I(e.icon,{size:14})} ${W(e.name)}</strong>
              <span class="tabular">${e.unlockedCount}/${e.total}</span>
            </header>
            <div class="p2-theme-chips">
              ${e.items.map(e=>`
                <span class="p2-story-chip ${e.unlocked?`unlocked`:`locked`}" title="${e.unlocked?W(e.title):`尚未触发`}">
                  ${e.unlocked?W(e.title):`未收录`}
                </span>
              `).join(``)}
            </div>
          </section>
        `).join(``)}
      </div>
    </div>`}(e):i===`legacy`?function(e){let t=le(e,null),n=se(e),r=de(e),i=b(e);return`
    <div class="p2-tab-pane p2-legacy-pane">
      <section class="p2-legacy-hero">
        <div class="p2-legacy-seal" aria-hidden="true">第${t.generation}世</div>
        <div class="p2-legacy-hero-body">
          <div class="p2-legacy-hero-top">
            <h3>青禾村志 · 时代传承</h3>
            <span class="p2-points-pill tabular">可用村志点 <strong>${t.points}</strong></span>
          </div>
          <p class="p2-legacy-hero-sub">
            累计村志点 ${t.lifetimePoints} · 已保留农谚 ${t.archiveAlmanacIds.length}/24 · 已保留人物志 ${t.archiveStoryIds.length} 篇
          </p>
          ${i.activePerks.length>0?`
            <div class="p2-active-perks">
              ${i.activePerks.map(e=>`<span class="p2-active-perk-chip">${W(e.name)} Lv.${e.level}</span>`).join(``)}
            </div>
          `:`<div class="p2-active-perks-empty">尚无已生效传承天赋；完成本周目载入村志后可用村志点永久解锁。</div>`}
        </div>
      </section>

      <section class="p2-ascend-card ${r.ok?`ready`:`locked`}">
        <header class="p2-ascend-head">
          <div>
            <h4>本周目村志点预估结算</h4>
            <p>${W(r.reason)}</p>
          </div>
          <div class="p2-ascend-total tabular">+${n.total} 点</div>
        </header>
        <div class="p2-breakdown-grid">
          ${n.breakdown.map(e=>`
            <div class="p2-breakdown-row ${e.points>0?`has-pts`:``}">
              <span class="p2-bd-label">${W(e.label)}</span>
              <span class="p2-bd-detail tabular">${W(e.detail)}</span>
              <strong class="p2-bd-pts tabular">+${e.points}</strong>
            </div>
          `).join(``)}
        </div>
        <footer class="p2-ascend-foot">
          <span class="p2-ascend-note">载入村志将重置至 1965 惊蛰开启第 ${t.generation+1} 世，永久保留村志点、天赋、节气农谚与人物志图鉴。</span>
          <button class="btn-primary p2-ascend-btn" data-p2-action="ascend-era" ${r.ok?``:`disabled`}>
            载入村志 · 开启第 ${t.generation+1} 世
          </button>
        </footer>
      </section>

      <div class="p2-section-bar">
        <div class="p2-section-title">村志永久传承天赋（Lv.1–3）</div>
        <div class="p2-section-stat tabular">余额 <strong>${t.points}</strong> 点</div>
      </div>
      <div class="p2-perks-grid">
        ${s.map(e=>{let n=E(t,e.id),r=n.currentLevel,i=r>=e.maxLevel,a=i?e.levelSummary[e.maxLevel-1]:e.levelSummary[r];return`
            <article class="p2-perk-card ${r>0?`owned`:``} ${n.ok?`affordable`:``}">
              <header class="p2-perk-head">
                <span class="p2-perk-ico">${I(e.icon,{size:16})}</span>
                <div class="p2-perk-title-wrap">
                  <strong>${W(e.name)}</strong>
                  <span class="p2-perk-tag">${W(e.shortTag)}</span>
                </div>
                <div class="p2-perk-pips" aria-label="等级 ${r}/${e.maxLevel}">
                  ${Array.from({length:e.maxLevel}).map((e,t)=>`<i class="${t<r?`on`:``}"></i>`).join(``)}
                </div>
              </header>
              <p class="p2-perk-desc">${W(e.desc)}</p>
              <div class="p2-perk-effect">
                <span>${i?`满级效果：`:`Lv.${r+1} 效果：`}</span>${W(a)}
              </div>
              <footer class="p2-perk-foot">
                <span class="p2-perk-lv tabular">当前 Lv.${r}/${e.maxLevel}</span>
                <button class="btn-sm ${n.ok?`btn-primary`:`btn-ghost`}" data-p2-action="buy-perk" data-p2-perk="${W(e.id)}" ${n.ok?``:`disabled`}>
                  ${i?`已满级`:`升级（${n.cost} 点）`}
                </button>
              </footer>
            </article>`}).join(``)}
      </div>

      ${t.eraHistory.length>0?`
        <div class="p2-section-bar">
          <div class="p2-section-title">历代村志碑录</div>
          <div class="p2-section-stat tabular">已载 ${t.eraHistory.length} 世</div>
        </div>
        <div class="p2-history-list">
          ${t.eraHistory.slice(0,8).map(e=>`
            <div class="p2-history-row tabular">
              <strong>第 ${e.generation} 世</strong>
              <span>止于 ${e.endYear}年·${W(e.endTerm||``)}</span>
              <span>产粮 ${e.totalGrain} 斤 · ${e.population} 人 · 红旗 ${e.redFlags}</span>
              <em class="p2-history-pts">+${e.pointsEarned} 点${e.victory?` · 胜利`:``}</em>
            </div>
          `).join(``)}
        </div>
      `:``}

      ${function(e){let{meta:t,pillars:n,crops:r,bridgeTechs:i,carryover:a,market:o,spotlightMarket:s}=_(e),c=a.carryoverAssets;return`
    <div class="p2-section-bar p2-era2-bar">
      <div class="p2-section-title">第二时代前瞻 · ${W(t.years)} ${W(t.title)}</div>
      <div class="p2-section-stat tabular">就绪度 <strong>${a.readinessPct}%</strong> · ${W(a.tier)}</div>
    </div>
    <section class="p2-era2-card" aria-label="第二时代前瞻路线图">
      <header class="p2-era2-head">
        <div class="p2-era2-seal" aria-hidden="true">
          <strong>${W(t.code)}</strong>
          <span>${W(t.years)}</span>
        </div>
        <div class="p2-era2-head-body">
          <div class="p2-era2-title-row">
            <h4>${W(t.title)}</h4>
            <span class="p2-era2-tier tabular">${W(a.tier)} ${a.metCount}/${a.totalChecks}</span>
          </div>
          <p class="p2-era2-tagline">「${W(t.tagline)}」 · 二世接棒：${W(t.protagonist.name)}（${W(t.protagonist.relation)}）</p>
          <div class="p2-progress p2-era2-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${a.readinessPct}">
            <div class="p2-progress-fill" style="width:${a.readinessPct}%"></div>
          </div>
        </div>
      </header>

      <div class="p2-era2-pillars">
        ${n.map(e=>`
          <article class="p2-era2-pillar">
            <div class="p2-era2-pillar-head">
              ${I(e.icon,{size:13})}
              <strong>${W(e.title)}</strong>
              <span class="p2-era2-tag">${W(e.shortTag)}</span>
            </div>
            <p>${W(e.summary)}</p>
          </article>
        `).join(``)}
      </div>

      <div class="p2-era2-subhead">
        <span>新经济作物与过渡农技</span>
        <span class="tabular">过渡农技已研 ${i.filter(e=>e.unlocked).length}/${i.length}</span>
      </div>
      <div class="p2-era2-crops">
        ${r.map(e=>{let t=e.unlockedNow?`live`:e.status===`playable_bridge`?`bridge`:`planned`,n=e.unlockedNow?`本周目可种`:e.status===`playable_bridge`?`农技站可研`:`S2 解锁`;return`
            <div class="p2-era2-crop ${t}">
              <div class="p2-era2-crop-top">
                <strong>${W(e.name)}</strong>
                <span class="p2-era2-pill ${t}">${n}</span>
              </div>
              <div class="p2-era2-crop-meta tabular">基准价 ¥${e.basePriceYuanPerJin.toFixed(2)}/斤 · 旺季 ${e.peakMultiplier.toFixed(2)}x</div>
              <p>${W(e.highlight)}</p>
            </div>`}).join(``)}
      </div>

      <div class="p2-era2-market">
        <div class="p2-era2-market-head">
          <span>镇上自由市集行情预演（${W(o.termName)} · ${o.isMarketDay?`逢集大市`:`平日小市`}）</span>
          <span class="p2-era2-mood">${W(o.marketMood)}</span>
        </div>
        <div class="p2-era2-quotes">
          ${s.map(e=>`
            <div class="p2-era2-quote trend-${W(e.trend)} tabular">
              <span class="q-name">${W(e.name)}</span>
              <strong class="q-price">¥${e.marketPrice.toFixed(2)}/${W(e.unit)}</strong>
              <span class="q-spread">计划价 ¥${e.planPrice.toFixed(2)} · 溢价 +${e.spreadPct}%</span>
            </div>
          `).join(``)}
        </div>
      </div>

      <div class="p2-era2-subhead">
        <span>跨时代传承继承率与起步资产预估</span>
        <span class="tabular">熟田 ${c.contractPlotCount} 块 · 农技先机 ${c.techJumpstartCount} 项</span>
      </div>
      <div class="p2-era2-assets tabular">
        <span>启动现金 <strong>¥${c.startingCashYuan}</strong></span>
        <span>家庭底粮 <strong>${c.retainedGrain} 斤</strong></span>
        <span>平价农资票 <strong>${c.fertilizerCoupons} 张</strong></span>
        <span>信用社授信 <strong>¥${c.creditLimitYuan}</strong></span>
      </div>
      <div class="p2-era2-rates">
        ${a.rates.map(e=>`
          <div class="p2-era2-rate-row">
            <span class="p2-era2-rate-pct tabular">${e.ratePct}%</span>
            <strong>${W(e.label)}</strong>
            <span>${W(e.ruleText)}</span>
          </div>
        `).join(``)}
      </div>
      <div class="p2-era2-checks">
        ${a.checks.map(e=>`
          <div class="p2-era2-check ${e.met?`met`:``}">
            ${I(e.met?`check-seal`:`circle-open`,{size:12})}
            <span class="ck-label">${W(e.label)}</span>
            <span class="ck-detail tabular">${W(e.detail)}</span>
          </div>
        `).join(``)}
      </div>
    </section>`}(e)}
    </div>`}(e):function(e){let t=re(e);return`
    <div class="p2-tab-pane p2-almanac-pane">
      ${function(e){if(!e)return`
      <section class="p2-festival-card idle">
        <div class="p2-festival-head">
          <span class="p2-festival-tag">节气盛事</span>
          <span class="p2-festival-sub">本节气暂无限时盛事</span>
        </div>
        <p class="p2-festival-desc">到达清明「抢种大会战」、谷雨「育秧比武」、芒种「双抢突击」、大暑「抗旱护苗」、秋分「丰收庆典」、冬至「冬修水利节」时自动开启盛事增益与限时嘉奖。</p>
      </section>`;let t=Math.round((e.ratio||0)*100),n=e.claimed?`已领嘉奖`:e.canClaim?`领取盛事嘉奖`:`进行中`;return`
    <section class="p2-festival-card active ${e.canClaim?`ready`:``} ${e.claimed?`claimed`:``}">
      <div class="p2-festival-head">
        <div class="p2-festival-title-row">
          <span class="p2-festival-ico">${I(e.def.icon||`red-flag`,{size:16})}</span>
          <h3 class="p2-festival-title">${W(e.name)}</h3>
        </div>
        <span class="p2-festival-atmo">${W(e.atmosphereTag)}</span>
      </div>
      <p class="p2-festival-desc">${W(e.desc)}</p>
      <div class="p2-festival-buff">
        <strong>节气增益：</strong>${W(e.buffLabel)}
      </div>
      <div class="p2-festival-goal">
        <div class="p2-festival-goal-row">
          <span>限时目标：${W(e.goalLabel)}</span>
          <span class="tabular">${W(e.detail)}</span>
        </div>
        <div class="p2-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${t}">
          <div class="p2-progress-fill" style="width:${t}%"></div>
        </div>
      </div>
      <footer class="p2-festival-foot">
        <div class="p2-reward-list">${or(e.reward)}</div>
        <button class="btn-primary btn-sm p2-claim-btn" data-p2-action="claim-festival" ${e.canClaim?``:`disabled`}>${n}</button>
      </footer>
    </section>`}(t.activeFestival)}
      <div class="p2-section-bar">
        <div class="p2-section-title">二十四节气农谚图鉴</div>
        <div class="p2-section-stat tabular">已点亮 <strong>${t.collectedCount}</strong> / ${t.totalCount}</div>
      </div>
      <div class="p2-season-groups">
        ${t.seasons.map(e=>`
          <section class="p2-season-block season-${e.key}" style="--p2-season-color:${e.color};--p2-season-tint:${e.tint}">
            <header class="p2-season-head">
              <div class="p2-season-info">
                <span class="p2-season-seal">${W(e.seal)}</span>
                <div>
                  <div class="p2-season-name">${W(e.title)}</div>
                  <div class="p2-season-progress tabular">集齐进度 ${e.litCount}/${e.total} 张 · 奖励：${or(e.reward)}</div>
                </div>
              </div>
              <button class="btn-sm ${e.canClaim?`btn-primary`:`btn-ghost`} p2-season-claim" data-p2-action="claim-season" data-p2-season="${W(e.season)}" ${e.canClaim?``:`disabled`}>
                ${e.claimed?`已领取`:e.canClaim?`领季节奖`:`差 ${e.total-e.litCount} 张`}
              </button>
            </header>
            <div class="p2-almanac-grid">
              ${e.cards.map(e=>`
                <article class="p2-almanac-card ${e.collected?`lit`:`locked`} ${e.isCurrent?`current`:``}">
                  <div class="p2-almanac-top">
                    <span class="p2-almanac-emblem" aria-hidden="true">${e.collected?e.emblem:`？`}</span>
                    <strong class="p2-almanac-name">${W(e.name)}</strong>
                    ${e.isCurrent?`<span class="p2-now-pill">今节</span>`:``}
                    ${e.festival?`<span class="p2-fest-dot" title="${W(e.festival.name)}">盛</span>`:``}
                  </div>
                  ${e.collected?`
                    <div class="p2-almanac-pheno">${W(e.phenology)}</div>
                    <p class="p2-almanac-proverb">「${W(e.proverb)}」</p>
                    <p class="p2-almanac-tip"><strong>农事：</strong>${W(e.farmingTip)}</p>
                    <p class="p2-almanac-hist">${W(e.historyNote)}</p>
                  `:`
                    <p class="p2-almanac-locked-hint">随节气自然推进经过「${W(e.name)}」即可自动点亮收藏卡。</p>
                  `}
                </article>
              `).join(``)}
            </div>
          </section>
        `).join(``)}
      </div>
    </div>`}(e);return`
    <section class="hud-drawer drawer-p2 ${n?`is-mobile`:``} ${r?`enter-anim`:``}" aria-label="风物图鉴与时代传承">
      <header class="sheet-head drawer-sheet-head">
        <div class="sheet-handle" aria-hidden="true"></div>
        <div class="drawer-head">
          <div class="drawer-title-wrap">
            <span class="drawer-title-ico">${I(`tab-chronicle`,{size:17})}</span>
            <span class="drawer-title">青禾风物志 · 时代传承</span>
            ${a.total>0?`<span class="drawer-pill p2-pill-hot tabular">${a.total} 待办</span>`:``}
          </div>
          <button class="insp-close" data-action="close-drawer" data-p2-action="close-drawer" title="关闭抽屉" aria-label="关闭抽屉">${I(`close`,{size:15})}</button>
        </div>
        <nav class="p2-tabbar" role="tablist" aria-label="风物与传承分页">
          ${U.map(e=>{let t=o[e.id]||0,n=e.id===i;return`
              <button class="p2-tab-btn ${n?`active`:``}" role="tab" aria-selected="${n?`true`:`false`}" data-p2-action="switch-tab" data-p2-tab="${e.id}">
                ${I(e.icon,{size:14})}
                <span>${e.label}</span>
                ${t>0?`<em class="p2-tab-badge tabular">${t}</em>`:``}
              </button>`}).join(``)}
        </nav>
      </header>
      <div class="sheet-body drawer-body p2-body">
        ${c}
      </div>
    </section>`}var ti={strong:`青壮劳力`,tech:`农技专才`,half:`半劳力`,elder:`老把式`},ni={youth:`青年`,adult:`壮年`,elder:`长者`};function K(e){return String(e??``).replace(/&/g,`&amp;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`).replace(/"/g,`&quot;`)}function ri(e){return String(e||``).replace(/（.*）/,``)}function ii(e=1){let t=Math.max(1,Math.min(3,Math.floor(Number(e)||1)));return t===3?{cap:12,restBonus:.28,title:`二层新村小楼`}:t===2?{cap:7,restBonus:.18,title:`青砖瓦房院`}:{cap:4,restBonus:.1,title:`土坯民房`}}var ai={orders:`公社任务板`,p1:`工坊村务`,p2:`风物志`};function oi(e,t,n){return!e||!n||t!==n?e:e.replace(/\bclass="([^"]*)"/,(e,t)=>/\bguide-pulse\b/.test(t)?`class="${t}"`:`class="${t.trim()} guide-pulse"`)}function si(e,{mobile:t=!1,storedPref:n=null}={}){if(n===`1`||n===!0)return!0;if(n===`0`||n===!1||!t)return!1;let r=e&&e.legacy&&Number(e.legacy.generation)||1,i=e&&Number(e.totalTermsElapsed)||0;return!(r===1&&i<2)}function ci({topAreaBottom:e=0,subStackBottom:t=0,tiredChipBottom:n=0,mobile:r=!1,landscapeShort:i=!1}={}){let a=Math.ceil(Math.max(Number(e)||0,Number(t)||0,Number(n)||0));return a<=0?{chromeBottom:i?52:r?156:76,topSafeY:i?56:r?194:88}:{chromeBottom:a,topSafeY:Math.max(i?52:r?148:68,a+(i?12:r?38:14))}}function li({state:e,term:t,inMode:n,inTile:r,mobile:i,idleCount:a,msDone:o,forecast:s,popSummary:c=null,muted:l,grainDanger:u,weatherClass:d,resBump:f={},highlightBtnId:p=null}){var m;let h=s||{runwayTerms:1/0,burnPerTerm:0},g=(m=h.runwayTerms,Number.isFinite(m)?`约${m>=10?Math.floor(m):Math.max(0,Number(m.toFixed(1)))}节`:`充裕`),_=Number.isFinite(h.runwayTerms)&&h.runwayTerms<=4,v=Math.max(0,Math.min(100,Math.round((e.dayInTerm-1)/15*100))),y=Math.floor(e.grain),b=Math.floor(e.workpoints),x=Math.round(e.morale),S=at(t?.season),C=function(e,t,n){return t===`drought`||n||/旱/.test(e||``)?`weather-drought`:t===`rain`||/雨/.test(e||``)?`weather-rain`:t===`snow`||/雪/.test(e||``)?`weather-snow`:`weather-sun`}(e.weather,d,e.droughtActive),w=function(e,t,n){return t||(n||/旱/.test(e||``)?`drought`:/雨/.test(e||``)?`rain`:/雪/.test(e||``)?`snow`:``)}(e.weather,d,e.droughtActive),T=c?.count??(Array.isArray(e?.villagers)?e.villagers.length:0),E=c?.cap??Math.max(T,10),D=c?.vacant??Math.max(0,E-T),O=Math.round(c?.burnPerTerm??h.burnPerTerm??T*9),k=i?u||_?`粮·${g}`:`口粮`:`口粮 · ${g}`,A=a>0?i?`人·闲${a}`:`人口·闲${a}`:`人口`,ee=i?`肥·气${x}`:`农家肥·气${x}`,te=i?`红旗`:`红旗·跃迁`;return`
    <header class="hud-top">
      <div class="hud-pill hud-brand-pill">
        <div class="seal-mini" aria-hidden="true">禾</div>
        <div class="brand-txt">
          <h1 class="hud-title">青禾村编年史</h1>
          <div class="hud-sub">${n===`interior`&&r?`室内场景 · ${r.name}`:`1965–1978 · 红星三小队`}</div>
        </div>
        <div class="term-box">
          <div class="term-line tabular">
            <span class="season-ico" aria-hidden="true">${I(`season-${S}`,{size:i?13:14})}</span>
            <span class="term-date">${e.year}·${t.name}</span>
            <span class="w-chip ${w}">${I(C,{size:11})}<span>${e.weather}</span></span>
          </div>
          <div class="thin-bar" aria-hidden="true"><div class="thin-fill" style="width:${v}%"></div></div>
        </div>
        <div class="speed-row" role="group" aria-label="时间流速">
          <button id="btn-speed-0" class="speed-btn ${e.speed===0?`active`:``}" data-action="speed" data-val="0" title="暂停 (Space)" aria-label="暂停">${i?I(`pause`,{size:14}):`${I(`pause`,{size:12})}<span>暂停</span>`}</button>
          <button id="btn-speed-1" class="speed-btn tabular ${e.speed===1?`active`:``}" data-action="speed" data-val="1" title="1倍速 (1)">1×</button>
          <button id="btn-speed-2" class="speed-btn tabular ${e.speed===2?`active`:``}" data-action="speed" data-val="2" title="2倍速 (2)">2×</button>
          <button id="btn-speed-4" class="speed-btn tabular ${e.speed===4?`active`:``}" data-action="speed" data-val="4" title="4倍速 (4)">4×</button>
        </div>
        <div class="hud-quick-btns" role="group" aria-label="公社快捷功能">
          ${oi(sn({state:e,mobile:i}),`btn-orders`,p)}
          ${oi(nr({state:e,mobile:i}),`btn-p1`,p)}
          ${oi(lr({state:e,mobile:i}),`btn-p2`,p)}
          <button id="btn-mute" class="mute-btn ${l?`muted`:``}" data-action="toggle-mute" title="${l?`开启音效`:`静音`}" aria-label="${l?`开启音效`:`静音`}">${I(l?`sound-off`:`sound-on`,{size:16})}</button>
        </div>
      </div>

      <div class="hud-pill res-group">
        <div class="res-item ${u?`danger`:``}" title="每节气 ${T}人×9斤=${O}斤，底线 ${e.grainWarningLine} 斤">
          <span class="res-k">${I(`grain`,{size:13,className:`res-ico grain`})}<span>${k}</span></span>
          <span id="res-val-grain" class="res-val tabular ${f.grain||``}">${y}斤</span>
        </div>
        <div id="btn-pop-ledger" class="res-item res-pop ${D>0?`has-vacant`:``}" role="button" tabindex="0" data-action="open-drawer" data-drawer="ledger" title="全村人口 ${T}/${E}（空余 ${D} 床位，闲置 ${a} 人）· 点击打开社员与人口账本">
          <span class="res-k">${I(`workers`,{size:13,className:`res-ico pop`})}<span>${A}</span>${D>0?`<em class="pop-vacant-badge tabular">空${D}</em>`:``}</span>
          <span id="res-val-pop" class="res-val tabular ${f.pop||``}">${T}/${E}</span>
        </div>
        <div class="res-item ${a>0?`clickable`:``}" ${a>0?`id="btn-auto-assign" role="button" tabindex="0" data-action="auto-assign" title="点击一键智能派工"`:``}>
          <span class="res-k">${I(`workpoints`,{size:13,className:`res-ico wp`})}<span>工分</span>${a>0?`<em class="idle-cta">派</em>`:``}</span>
          <span id="res-val-workpoints" class="res-val tabular ${f.workpoints||``}">${b}分</span>
        </div>
        <div class="res-item">
          <span class="res-k">${I(`manure`,{size:13,className:`res-ico manure`})}<span>${ee}</span></span>
          <span id="res-val-manure" class="res-val tabular ${f.manure||``}">${e.manure}份</span>
        </div>
        <div class="res-item">
          <span class="res-k">${I(`red-flag`,{size:13,className:`res-ico flag`})}<span>${te}</span></span>
          <span id="res-val-redFlags" class="res-val tabular ${f.redFlags||``}">${e.redFlags}·${o}/4</span>
        </div>
      </div>
    </header>`}function ui({state:e,inMode:t,inTile:n,guide:r,guideCollapsed:i,tiredCount:a}){let o=``;if(t===`interior`){let t=n?n.name.replace(/（.*）/,``):`室内场景`,r=n&&e?.buildingLevels&&e.buildingLevels[n.id]||1;o=`
      <div class="interior-banner">
        <button id="btn-exit-interior" class="btn-primary btn-sm interior-exit-btn" data-action="exit-interior">${I(`arrow-left`,{size:14})}<span>返回村庄</span></button>
        <div class="interior-meta">
          <span class="interior-room-chip"><strong>${t}</strong><em class="tabular">Lv.${r}</em></span>
          <span class="interior-hint">单指旋转 · 双指缩放</span>
        </div>
      </div>`}else if(r){let e=r.actionDrawer?String(r.actionDrawer):``,t=ai[e]||`对应面板`,n=r.actionLabel||(e===`orders`?`查看`:`前往`),a=r.actionTab?` data-guide-tab="${K(r.actionTab)}"`:``,s=e?`<button class="btn-sm guide-locate-btn guide-drawer-btn" data-action="drawer" data-drawer="${K(e)}"${a} title="前往${K(t)}"><span>${K(n)}</span>${I(`arrow-right`,{size:12})}</button>`:`<button class="btn-sm guide-locate-btn" data-action="focus-tile" data-tile="${K(r.focusTileId)}" title="定位至任务地块">${I(`locate`,{size:12})}<span>定位</span></button>`,c=e?` is-context ctx-${K(e)}`:``;o=`
      <div class="guide-chip ${i?`collapsed`:`expanded`}${c}">
        <div class="guide-head">
          <button type="button" class="guide-toggle" data-action="toggle-guide" aria-expanded="${!i}" title="${K(r.title)}">
            <span class="guide-seal-dot" aria-hidden="true"></span>
            <span class="guide-tag">${K(r.title)}</span>
            <span class="guide-chev" aria-hidden="true">${I(i?`chevron-down`:`chevron-up`,{size:12})}</span>
          </button>
          ${s}
        </div>
        <div class="guide-msg">${K(r.text)}</div>
      </div>`}let s=a>0?`
      <button id="btn-rest-tired" class="tired-chip" data-action="rest-tired" title="一键调回体力过低社员休整，防止劳累病倒">
        <span class="tired-dot" aria-hidden="true"></span>
        ${I(`tired-alert`,{size:14,className:`tired-ico`})}
        <span class="tabular">劳累(${a}) · 一键休整</span>
      </button>`:``;return`<div class="hud-sub-stack">${o}${s}</div>`}function di({toastText:e,toastTone:t=``,toastShake:n=!1}){return e?`<div class="${[`toast-float`,t||``,n?`shake`:``].filter(Boolean).join(` `)}" role="status" aria-live="polite">${e}</div>`:``}function ea({inMode:e}){let t=e===`interior`?`拖拽旋转室内 · 滚轮缩放`:`左键拖动地图 · 右键旋转 · WASD / R重置`,n=e===`interior`?`拖拽旋转 · 滚轮缩放`:`左拖 · 右旋 · WASD · R重置`;return`
    <div class="cam-chip" aria-label="镜头快捷操控">
      <div class="cam-chip-btns">
        <button class="cam-icon-btn" data-action="cam-rot-l" title="绕当前屏幕中心左转 (Q)" aria-label="左转">${I(`cam-rot-l`,{size:14})}</button>
        <button class="cam-icon-btn" data-action="cam-rot-r" title="绕当前屏幕中心右转 (E)" aria-label="右转">${I(`cam-rot-r`,{size:14})}</button>
        <button class="cam-icon-btn" data-action="cam-zoom-in" title="拉近 (+)" aria-label="拉近">${I(`zoom-in`,{size:14})}</button>
        <button class="cam-icon-btn" data-action="cam-zoom-out" title="拉远 (-)" aria-label="拉远">${I(`zoom-out`,{size:14})}</button>
        <button class="cam-reset-btn" data-action="cam-reset" title="重置视角 (R)" aria-label="重置视角">${I(`cam-reset`,{size:14})}<span>全景</span></button>
      </div>
      <span class="cam-hint" title="${t}">${n}</span>
    </div>`}function ta({panelMode:e,openDrawer:t,cropPickerOpen:n,inMode:r,touchMode:i,placementActive:a=!1,villagerCardOpen:o=!1}){return e===`detail`||t||o?``:`
    <div class="${[`mobile-thumb-pad`,a?`with-build-bar`:e===`quick`?`with-quick-bar`:``,n?`hidden-by-pop`:``].filter(Boolean).join(` `)}" aria-label="手机单手镜头操控">
      ${r===`outdoor`?`
        <button id="btn-touch-mode" class="thumb-btn ${i===`orbit`?`mode-orbit`:``}" data-action="toggle-touch-mode" title="切换单指平移或绕屏心旋转">
          <span class="thumb-btn-icon">${I(i===`orbit`?`cam-orbit`:`cam-pan`,{size:18})}</span>
          <span class="thumb-btn-lbl">${i===`orbit`?`旋转`:`拖动`}</span>
        </button>
      `:``}
      <button class="thumb-btn" data-action="cam-rot-r" title="绕屏心顺时针转45°">
        <span class="thumb-btn-icon">${I(`cam-rot-r`,{size:18})}</span>
        <span class="thumb-btn-lbl">转角</span>
      </button>
      <button class="thumb-btn" data-action="cam-reset" title="重置全景">
        <span class="thumb-btn-icon">${I(`cam-reset`,{size:18})}</span>
        <span class="thumb-btn-lbl">全景</span>
      </button>
    </div>`}function na({placement:e,catalogItem:t,mobile:n=!1}={}){if(!e)return``;let r=e.mode;if(r!==`build`&&r!==`move`&&r!==`road_erase`)return``;let i=r===`road_erase`,a=r===`move`,o=!!e.valid,s=i?`拆路模式`:a?`搬迁中`:`建造中`,c=i?`trash`:a?`move`:`tab-build`,l=t&&t.name?t.name:e.name||(i?`铲除道路`:`选址建造`),u=!!(t&&(t.isRoad||t.w===1&&t.d===1)),d=!i&&t&&t.w&&t.d?`<span class="bb-dim tabular">${t.w}×${t.d}</span>`:``,f=``,p=``;if(i)f=`<span class="bb-status erase">${I(`road`,{size:12})}<span>点路铲除</span></span>`;else if(o){f=`<span class="bb-status valid">${I(`check`,{size:12})}<span>可落子</span></span>`;let n=Array.isArray(e.terrainTags)?e.terrainTags.filter(Boolean):[],r=new Set(n),i=function(e,t){if(e&&typeof e==`object`){let t=e.radius||0;if(e.kind===`well`&&t>0)return`${t}m灌溉圈`;if(e.kind===`granary`&&t>0)return`${t}m粮仓+6%`;if(e.kind===`livestock`&&t>0)return`${t}m畜圈护地`;if(e.kind===`research`&&t>0)return`${t}m农技+10%`;if(e.kind===`threshing`&&t>0)return`${t}m碾场+15%`;if(e.kind===`dorm`)return`民房扩人口·休整`;if(e.label)return e.label}return t||``}(t?.aura,e.auraLabel),a=[...n];i&&!r.has(i)&&a.push(i),a.length>0&&(p=a.slice(0,3).map(e=>`<span class="bb-bonus-tag" title="${e}">${e}</span>`).join(``))}else{let t=e.reason||`此处不可落子`;f=`<span class="bb-status invalid">${I(`tired-alert`,{size:12})}<span>${t}</span></span>`}let m=i?`
      <div class="bb-erase-hint">${I(`road`,{size:14})}<span>轻点任意已铺道路即可铲除</span></div>
      <button id="btn-build-cancel" class="bb-btn bb-done-btn btn-primary" data-action="build-cancel">
        ${I(`check`,{size:14})}<span>完成退出</span>
      </button>`:`
      ${u?``:`
        <button id="btn-build-rotate" class="bb-btn bb-rotate-btn" data-action="build-rotate" title="顺时针旋转 90° (R)">
          ${I(`rotate`,{size:15})}<span>旋转</span>
        </button>`}
      <button id="btn-build-confirm" class="bb-btn bb-confirm-btn btn-green" data-action="build-confirm" ${o?``:`disabled`}>
        ${I(`check`,{size:15})}<span>${a?`确认搬迁`:`确认摆放`}</span>
      </button>
      <button id="btn-build-cancel" class="bb-btn bb-cancel-btn" data-action="build-cancel" title="取消退出 (Esc)">
        ${I(`close`,{size:14})}<span>取消</span>
      </button>`,h=i?n?`轻点道路格即可铲除，拖空白处移动地图`:`左键点选道路铲除 · 右键旋转视角 · Esc退出`:n?`拖虚影或移地图选址，点 ✓ 落子`:`鼠标选址 · R旋转 · 左键落子 · Esc退出`;return`
    <div id="build-bar" class="build-bar mode-${r} ${o||i?`is-valid`:`is-invalid`} enter-anim" role="region" aria-label="${s} · ${l}">
      <div class="bb-row-top">
        <div class="bb-title-wrap">
          <span class="bb-mode-badge mode-${r}">${I(c,{size:12})}<span>${s}</span></span>
          <strong class="bb-name">${l}</strong>
          ${d}
        </div>
        <div class="bb-status-wrap">
          ${f}
          ${p}
        </div>
      </div>
      <div class="bb-row-actions">
        ${m}
      </div>
      <div class="bb-tip">${h}</div>
    </div>`}function ra({state:e,tile:t,pos:n,workers:r,idleCount:i,unlockedCrops:a,winterNow:o,cropPickerOpen:s,mobile:c,enterAnim:l,nextUp:u,curLv:d,popSummary:f=null,dormStats:p=null,computeCropYieldBreakdown:m}){if(!t)return``;let h=t.name.replace(/（.*）/,``),g=!!(n&&n.enterable&&t.fog===`unlocked`),_=t.movable!==!1&&t.fog!==`shrouded`&&t.kind!==`canal`,v=``,b=``;if(t.fog===`shrouded`)v=`<span class="qb-pill">未探索</span>`;else if(t.fog===`preview`){let e=Math.round(t.projectProgress/Math.max(1,t.projectRequired||1)*100);v=`
      <span class="qb-pill accent tabular">${t.projectName} ${e}%</span>
      <span class="qb-pill tabular">耗粮${t.projectGrainCost}</span>`,b=`<div class="qb-prog"><div class="qb-prog-fill project" style="width:${Math.min(100,e)}%"></div></div>`}else if(t.kind===`field`){let e=t.fertility<48?`warn`:``,n=t.moisture<36?`warn`:``;v=`
      <span class="qb-pill tabular ${e}" title="土壤地力">${I(`soil`,{size:12})}${c?``:`<span>地力</span>`}<span>${Math.round(t.fertility)}</span></span>
      <span class="qb-pill tabular ${n}" title="土壤墒情">${I(`water-drop`,{size:12})}${c?``:`<span>墒情</span>`}<span>${Math.round(t.moisture)}${t.irrigated?`·渠`:``}</span></span>`,t.cropId&&(b=`<div class="qb-prog"><div class="qb-prog-fill crop" style="width:${Math.min(100,Math.round(t.cropProgress||0))}%"></div></div>`)}else if(t.kind===`livestock`)v=`
      <span class="qb-pill tabular">Lv.${d}</span>
      <span class="qb-pill tabular" title="黄牛健康">${I(`ox`,{size:12})}<span>${t.oxHealth}%</span></span>
      <span class="qb-pill tabular" title="沤肥进度">${I(`manure`,{size:12})}<span>${Math.round(t.manureProgress)}%</span></span>`;else if(t.kind===`self_plot`){let e=Math.min(100,Math.round(t.harvestProgress||0));v=`<span class="qb-pill tabular">自留 ${e}%</span>`,b=`<div class="qb-prog"><div class="qb-prog-fill crop" style="width:${e}%"></div></div>`}else if(t.kind===`granary`)v=`
      <span class="qb-pill tabular">Lv.${d}</span>
      <span class="qb-pill tabular">${I(`grain`,{size:12})}<span>${Math.floor(e.grain)}斤</span></span>`;else if(t.kind===`research`||t.kind===`hq`)v=`<span class="qb-pill tabular">Lv.${d}</span>`;else if(t.kind===`well`)v=`<span class="qb-pill syn-water">${I(`well`,{size:12})}<span>12m灌溉圈</span></span>`;else if(t.kind===`dorm`){let t=p||ii(d),n=f?.count??(Array.isArray(e?.villagers)?e.villagers.length:0),r=f?.cap??Math.max(n,10),i=Math.round((t.restBonus??.1)*100);v=`
      <span class="qb-pill tabular">Lv.${d}</span>
      <span class="qb-pill syn-green tabular">${I(`dorm`,{size:12})}<span>床位 +${t.cap}</span></span>
      <span class="qb-pill tabular">${I(`workers`,{size:12})}<span>人口 ${n}/${r}</span></span>
      <span class="qb-pill syn-green tabular">休整+${i}%</span>`}else t.kind===`threshing`?v=`<span class="qb-pill syn-gold">${I(`threshing`,{size:12})}<span>12m工分+15%</span></span>`:t.kind===`outpost`&&(v=`<span class="qb-pill">${I(`tractor`,{size:12})}<span>农机联络点</span></span>`);let S=function(e){if(!e||e.fog!==`unlocked`||e.kind!==`field`)return[];let t=[];e.irrigated&&t.push({cls:`syn-water`,label:`渠灌`,title:`受古渠或电灌机井覆盖，保墒抗旱`}),e.soilType===`paddy`?t.push({cls:`syn-water`,label:`水田+15%`,title:`湿滩/水田稻作产量天然 +15%`}):e.soilType===`terrace`&&t.push({cls:`syn-green`,label:`梯田抗旱`,title:`北岭梯田自带抗旱保水`});let n=e.synergies;return n&&typeof n==`object`&&(n.granary&&t.push({cls:`syn-gold`,label:`粮仓+6%`,title:`14m内有分粮仓，产粮 +6%`}),n.livestock&&t.push({cls:`syn-green`,label:`畜圈护地`,title:`12m内有集体畜圈，地力衰减 -20%`}),n.research&&t.push({cls:`syn-blue`,label:`农技+10%`,title:`14m内有赤脚农技站，作物长势 +10%`}),n.threshing&&t.push({cls:`syn-gold`,label:`碾场+15%`,title:`12m内有晒谷石碾场，收获工分 +15%`})),t}(t),C=S.length>0?`<div class="qb-synergies" aria-label="空间协同加成">${S.map(e=>`<span class="qb-syn-pill ${e.cls}" title="${e.title}">${e.label}</span>`).join(``)}</div>`:``,w=``;if(t.fog!==`shrouded`&&t.maxWorkers>0){let n=r.length>=t.maxWorkers,a=!n&&i>0,o=j(t),s=x(e,t),l=o.slice(0,c?1:2).map(e=>e.name).join(`/`),u=o.map(e=>e.name).join(`、`),d=u?`派驻一人（对口：${u}${s.length>0?`，闲置对口${s.length}人`:``}）`:`派驻一人`,f=l?`<span class="qb-spec-hint ${s.length>0?`has-match`:``}" title="${`对口特长：${u}${s.length>0?`（当前有 ${s.length} 名闲置对口社员，点 + 优先派入）`:``}`.replace(/"/g,`&quot;`)}">对口：${l}</span>`:``,p=r.length>0?`<span class="qb-pips qb-avatars" aria-label="在岗社员">${r.map(e=>{let t=e.sickTerms>0?`sick`:e.stamina<28?`low`:e.stamina<55?`mid`:`high`,n=y(e),r=n?` · ${n.name}★${n.stars}`:``;return`<span class="qb-avatar-ring ${t}" title="${`${e.name||`社员`} (${e.role||`社员`}${r}) 体力${Math.round(e.stamina)}`.replace(/"/g,`&quot;`)}">${B(e,{size:22,className:`qb-avatar-svg`})}</span>`}).join(``)}</span>`:``;w=`
      <div class="qb-stepper" aria-label="快捷派工">
        <button id="qb-minus" class="qb-step-btn" data-action="quick-unassign" data-tile="${t.id}" ${r.length===0?`disabled`:``} title="调回一人" aria-label="调回一人">${I(`zoom-out`,{size:14})}</button>
        <div class="qb-step-center">
          <span class="qb-step-val tabular">${r.length}/${t.maxWorkers}${c?``:`人`}</span>
          ${p}
        </div>
        <button id="qb-plus" class="qb-step-btn ${a?`primary`:``}" data-action="quick-assign" data-tile="${t.id}" ${n||i===0?`disabled`:``} title="${d.replace(/"/g,`&quot;`)}" aria-label="${d.replace(/"/g,`&quot;`)}">${I(`zoom-in`,{size:14})}</button>
        ${f}
        ${a&&t.maxWorkers-r.length>1?`<button id="qb-fill" class="qb-chip-btn" data-action="fill-tile" data-tile="${t.id}" title="一键派满">${c?`满`:`${I(`fill-all`,{size:12})}<span>满员</span>`}</button>`:``}
      </div>`}let T=``,E=``;if(t.fog===`shrouded`)T=`<span class="qb-hint">${t.requiresTile?`需先完成节点「${t.requiresTile}」解锁`:t.requiresEvent?`开垦至 3 块熟田或 1966 年惊蛰后显露`:`需累计拥有至少 ${t.requiresUnlockedFields} 块熟田`}</span>`;else if(t.fog===`unlocked`&&t.kind===`field`){let n=t.cropId?rt[t.cropId]:null,i=n?c?n.shortName.slice(0,2):n.shortName:``,l=n?`${i} ${Math.round(t.cropProgress)}%`:`选种`,u=t.fertility<55&&e.manure>0,d=t.moisture<42&&r.length>0;T=`
      <button id="qb-crop-toggle" class="qb-act-btn qb-crop-toggle ${s?`active`:``}" data-action="toggle-crop-picker" title="快捷换种">
        <span class="qb-btn-txt tabular">${l}</span>
        ${I(s?`chevron-up`:`chevron-down`,{size:12})}
      </button>
      <button id="qb-manure" class="qb-act-btn ${u?`btn-green`:``}" data-action="manure" data-tile="${t.id}" ${e.manure<1?`disabled`:``} title="施农家肥 (+18地力)">
        ${I(`manure-apply`,{size:13})}
        <span class="tabular">${c?`肥${e.manure}`:`肥(${e.manure})`}</span>
      </button>
      <button id="qb-water" class="qb-act-btn ${d?`btn-water`:``}" data-action="water" data-tile="${t.id}" ${r.length===0?`disabled`:``} title="挑水灌溉 (+24墒情)">
        ${I(`water-drop`,{size:13})}
        <span>浇水</span>
      </button>`,s&&(E=`
        <div class="quick-crop-pop" aria-label="快捷换种">
          ${a.map(n=>{let r=m(e,t,n),i=Array.isArray(n.idealSowTerms)&&n.idealSowTerms.includes(e.termIndex),a=o&&!n.isWinterHardy,s=[`qcrop-btn`,t.cropId===n.id?`active`:``,i&&!a?`ideal`:``,a?`winter-locked`:``].filter(Boolean).join(` `),c=a?`<em class="qcrop-badge winter">冬闲</em>`:i?`<em class="qcrop-badge ideal">适期+15%</em>`:``,l=n.fertilityDelta>0?`+${n.fertilityDelta}`:`${n.fertilityDelta}`,u=n.fertilityDelta>0?`pos`:`neg`;return`
              <button class="${s}" style="--crop-color:${n.color||`#6b9454`}" data-action="plant" data-tile="${t.id}" data-crop="${n.id}" ${a?`disabled`:``}>
                <span class="qcrop-top">
                  <span class="qcrop-ico" aria-hidden="true">${I(`crop-${n.id}`,{size:14})}</span>
                  <span class="qcrop-name">${n.shortName}</span>
                </span>
                ${c?`<span class="qcrop-badge-row">${c}</span>`:``}
                <span class="qcrop-meta tabular">
                  <span>预产${r.total}</span>
                  <span class="qcrop-fert ${u}">力${l}</span>
                </span>
              </button>`}).join(``)}
        </div>`)}else{let n=[];if(g&&n.push(`<button id="btn-enter-interior" class="qb-act-btn btn-water" data-action="enter-interior" data-tile="${t.id}">${I(`enter-door`,{size:14})}<span>进室内</span></button>`),t.kind===`dorm`&&t.fog===`unlocked`){let r=f||{count:e.villagers.length,cap:e.villagers.length,vacant:0,canRecruitNow:!1,recruitCostGrain:55,recruitOnCooldown:!1},i=r.recruitCostGrain??55,a=!!r.canRecruitNow,o=r.vacant<=0?`床位已满`:r.recruitOnCooldown?`本节已招`:`招募(-${i}斤)`;n.push(`<button id="qb-recruit" class="qb-act-btn ${a?`btn-green`:``}" data-action="recruit-villager" data-tile="${t.id}" ${a?``:`disabled`} title="花 ${i} 斤口粮立即招募 1 名新社员（每节气限 1 次）">${I(`workers`,{size:13})}<span>${o}</span></button>`)}if(u){let r=e.grain>=u.costGrain&&e.workpoints>=u.costWorkpoints;n.push(`<button id="btn-upgrade-building" class="qb-act-btn btn-primary" data-action="upgrade-building" data-tile="${t.id}" ${r?``:`disabled`} title="需粮${u.costGrain}·分${u.costWorkpoints}">${I(`upgrade`,{size:14})}<span class="tabular">升Lv.${u.nextLevel}</span></button>`)}t.kind===`hq`&&i>0&&n.push(`<button class="qb-act-btn btn-primary" data-action="auto-assign">${I(`workers`,{size:14})}<span class="tabular">全队派工(${i})</span></button>`),T=n.join(``)}return`
    <div id="quick-bar" class="quick-bar ${l?`enter-anim`:``}" aria-label="地块快捷操控">
      ${E}
      <div class="qb-head">
        <div class="qb-title-group">
          <span class="qb-name">${h}</span>
          ${v}
        </div>
        <div class="qb-head-btns">
          ${_?`<button id="qb-move-btn" class="qb-link-btn qb-move-btn" data-action="start-move" data-tile="${t.id}" title="免费搬迁位置" aria-label="搬迁">${I(`move`,{size:13})}<span>搬迁</span></button>`:``}
          <button id="qb-detail-btn" class="qb-link-btn" data-action="open-detail" title="展开完整详情">${I(`detail`,{size:13})}<span>详情</span></button>
          <button class="qb-close-btn" data-action="close-panel" title="关闭" aria-label="关闭">${I(`close`,{size:14})}</button>
        </div>
      </div>
      ${C}
      ${b}
      <div class="qb-actions">
        ${w}
        <div class="qb-extra">${T}</div>
      </div>
    </div>`}function ia({tile:e,shortName:t,stat:n,warn:r,canEnter:i,workers:a,mobile:o}){let s=i?`<span class="wt-enter" data-action="enter-interior" data-tile="${e.id}" title="一键进入室内">${I(`enter-door`,{size:11})}<span>${o?`进`:`可进入`}</span></span>`:``,c=e.maxWorkers>0&&e.fog!==`shrouded`?`<span class="wt-workers tabular">${I(`workers`,{size:11})}<span>${a}/${e.maxWorkers}</span></span>`:``;return`<span class="wt-code">${e.id}</span><span class="wt-name">${t}</span><span class="wt-stat tabular ${r?`warn`:``}">${n}</span>${s}${c}`}function aa({spot:e,ready:t,isAction:n}){let r=e?e.kind===`indoor_feed_ox`?`ox`:e.kind===`indoor_manure`?`manure-apply`:e.kind===`indoor_bonus`?e.tileId===`A2`?`grain`:`crop-hybrid_rice`:e.kind===`upgrade_building`?`upgrade`:e.kind===`open_drawer`?e.drawer===`tech`?`tab-tech`:e.drawer===`ledger`?`tab-ledger`:e.drawer===`contest`?`tab-contest`:`detail`:`locate`:`locate`,i=n?t?`<span class="wt-badge ready">可照料</span>`:`<span class="wt-badge done">${I(`check-seal`,{size:11})}<span>已照料</span></span>`:``;return`<span class="ihot-ico" aria-hidden="true">${I(r,{size:14})}</span><span class="wt-name">${e.label}</span>${i}`}function oa({villager:e,assignedTile:t=null,screenX:n=0,screenY:r=0}={}){if(!e)return``;let i=y(e),a=i?Math.max(1,Math.min(5,i.stars||1)):0,o=a>0?`★`.repeat(a):``,s=(e.sickTerms||0)>0,c=Math.round(e.stamina??100),l=!s&&c<28,u=`idle`,d=l?`待命·劳累`:`闲置待命`;s?(u=`sick`,d=`病休(${e.sickTerms}节)`):t?(u=l?`tired`:`busy`,d=`在岗·${ri(t.name)}${l?`·乏`:``}`):e.assignedTileId&&(u=l?`tired`:`busy`,d=`在岗·${e.assignedTileId}`);let f=Number.isFinite(n)?n.toFixed(1):`0`,p=Number.isFinite(r)?r.toFixed(1):`0`,m=i&&i.def?`<span class="vh-spec" style="--spec-c:${i.def.color}"><span class="vh-spec-ico" aria-hidden="true">${i.def.icon}</span><span>${K(i.name)}</span></span><span class="vh-stars tabular" aria-label="${a}星">${o}</span>`:``;return`
    <div id="villager-hover-tag" class="villager-hover-tag status-${u}" style="left:${f}px;top:${p}px;" role="tooltip" aria-hidden="true">
      <span class="vh-seal-dot" aria-hidden="true"></span>
      <span class="vh-name">${K(e.name||`社员`)}</span>
      ${m}
      <span class="vh-status ${u}">${K(d)}</span>
    </div>`}function sa({state:e=null,villager:t,assignedTile:n=null,selectedTile:r=null,selectedTileWorkersCount:i=null,mobile:a=!1,enterAnim:o=!1}={}){if(!t)return``;let s=v(t),c=t.tier||s&&s.tier||`strong`,l=ti[c]||`社员`,u=ni[t.ageGroup||s&&s.ageGroup||(c===`elder`?`elder`:`adult`)]||`壮年`,d=t.role||s&&s.role||l,f=t.bio||s&&s.bio||``,p=y(t),m=p?Math.max(1,Math.min(5,p.stars||1)):1,h=m>=5,g=`${`★`.repeat(m)}${`☆`.repeat(Math.max(0,5-m))}`,_=h?100:Math.max(0,Math.min(100,Math.round((p&&p.progress||0)*100))),b=h?`满星`:`${p?p.exp:0}/${p?p.need:1}`,x=(t.sickTerms||0)>0,S=Math.max(0,Math.min(100,Math.round(t.stamina??100))),C=x?`sick`:S<28?`low`:S<55?`mid`:`high`,w=Math.floor(t.workpoints||0),T=t.efficiency==null?``:`×${t.efficiency}`,E=n||t.assignedTileId&&Array.isArray(e&&e.tiles)&&e.tiles.find(e=>e.id===t.assignedTileId)||null,D=!!(E||t.assignedTileId),O=`idle`,k=`闲置待命`;x?(O=`sick`,k=`病休调养（余 ${t.sickTerms} 节）`):E?(O=`busy`,k=`在岗 · ${E.id} ${ri(E.name)}`):t.assignedTileId&&(O=`busy`,k=`在岗 · ${t.assignedTileId}`);let A=r||e&&e.selectedTileId&&Array.isArray(e.tiles)&&e.tiles.find(t=>t.id===e.selectedTileId)||null,ee=typeof i==`number`?i:A&&Array.isArray(e&&e.villagers)?e.villagers.filter(e=>e.assignedTileId===A.id).length:0,te=!!(A&&A.fog!==`shrouded`&&(A.maxWorkers||0)>0&&ee<A.maxWorkers&&!x&&t.assignedTileId!==A.id),ne=p&&p.def?`
      <div class="vc-spec-row">
        <span class="vc-spec-badge" style="--spec-c:${p.def.color}" title="${K(`${p.name}（${p.def.effectLabel}）· ${p.def.desc}`)}">
          <span class="vc-spec-ico" aria-hidden="true">${p.def.icon}</span>
          <span>${K(p.name)}</span>
        </span>
        <span class="vc-spec-stars tabular" title="${K(`${m}星·${p.title}，系数 ×${p.mult.toFixed(2)}`)}">${g}</span>
        <div class="vc-spec-exp-wrap" title="${K(h?`已达 5 星满级熟练度`:`对口岗位每干满 1 节气 +1 经验（${b}）`)}">
          <div class="vc-spec-exp-track"><div class="vc-spec-exp-fill ${h?`maxed`:``}" style="width:${_}%"></div></div>
          <span class="vc-spec-exp-val tabular">${b}</span>
        </div>
      </div>`:``,j=[];D?(j.push(`<button id="vc-btn-unassign" class="vc-act-btn btn-primary" data-action="unassign" data-villager="${K(t.id)}">${I(`zoom-out`,{size:13})}<span>调回休整</span></button>`),te&&j.push(`<button id="vc-btn-assign" class="vc-act-btn" data-action="assign" data-villager="${K(t.id)}" data-tile="${K(A.id)}">${I(`workers`,{size:13})}<span>调往 ${K(A.id)}</span></button>`),j.push(`<button id="vc-btn-ledger" class="vc-act-btn" data-action="open-drawer" data-drawer="ledger">${I(`tab-ledger`,{size:13})}<span>打开账本</span></button>`)):te?(j.push(`<button id="vc-btn-assign" class="vc-act-btn btn-green" data-action="assign" data-villager="${K(t.id)}" data-tile="${K(A.id)}">${I(`workers`,{size:13})}<span>派往 ${K(A.id)} ${K(ri(A.name))}</span></button>`),j.push(`<button id="vc-btn-ledger" class="vc-act-btn" data-action="open-drawer" data-drawer="ledger">${I(`tab-ledger`,{size:13})}<span>打开账本派工</span></button>`)):j.push(`<button id="vc-btn-ledger" class="vc-act-btn btn-primary" data-action="open-drawer" data-drawer="ledger">${I(`tab-ledger`,{size:13})}<span>打开账本派工</span></button>`),j.push(`<button id="vc-btn-close" class="vc-act-btn vc-act-close" data-action="close-villager-card"><span>关闭</span></button>`);let re=B(t,{size:a?52:58,className:`vc-portrait-svg`});return`
    <div id="villager-card" class="${[`villager-card`,o?`enter-anim`:``,C===`sick`?`is-sick`:C===`low`?`is-low-stam`:``].filter(Boolean).join(` `)}" data-villager-id="${K(t.id)}" role="region" aria-label="社员人物卡片 · ${K(t.name||`社员`)}">
      <div class="vc-head">
        <div class="vc-portrait-frame tier-${K(c)}" aria-hidden="true">
          ${re}
        </div>
        <div class="vc-identity">
          <div class="vc-title-row">
            <strong class="vc-name">${K(t.name||`社员`)}</strong>
            <span class="vc-role-pill tier-${K(c)}">${K(d)}</span>
            <span class="vc-age-pill">${K(u)}</span>
            ${T?`<span class="vc-eff tabular" title="劳动效率">${T}</span>`:``}
          </div>
          ${ne}
          ${f?`<p class="vc-bio" title="${K(f)}">${K(f)}</p>`:``}
        </div>
        <button id="vc-btn-close-x" class="vc-close-btn" data-action="close-villager-card" title="关闭" aria-label="关闭">${I(`close`,{size:14})}</button>
      </div>
      <div class="vc-metrics">
        <div class="vc-stam-wrap" title="当前体力">
          <span class="vc-metric-k">体力</span>
          <div class="vc-stam-track"><div class="vc-stam-fill ${C}" style="width:${x?100:S}%"></div></div>
          <span class="vc-stam-val tabular ${C}">${x?`${I(`status-sick`,{size:11})}病休`:`${S}%`}</span>
        </div>
        <div class="vc-meta-pills">
          <span class="vc-duty-pill ${O}">${K(k)}</span>
          <span class="vc-wp-pill tabular" title="累计工分">${I(`workpoints`,{size:11})}<span>${w}分</span></span>
        </div>
      </div>
      <div class="vc-actions">
        ${j.join(``)}
      </div>
    </div>`}var ca=[`一`,`二`,`三`,`四`,`五`,`六`],la={strong:`青壮劳力`,tech:`农技专才`,half:`半劳力`,elder:`老把式`},q=null,J=null;function ua(e){return function(){if(!q&&(q=new Map,J=new Map,Array.isArray(c)))for(let e of c)e.rosterId&&q.set(e.rosterId,e),e.name&&J.set(e.name,e)}(),e?e.rosterId&&q.has(e.rosterId)?q.get(e.rosterId):e.name&&J.has(e.name)?J.get(e.name):null:null}function Y(e){return String(e??``).replace(/&/g,`&amp;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`).replace(/"/g,`&quot;`)}function da(e){if(!e||!e.def)return``;let t=`${`★`.repeat(e.stars)}${`☆`.repeat(Math.max(0,5-e.stars))}`,n=e.stars>=5,r=n?100:Math.max(0,Math.min(100,Math.round((e.progress||0)*100))),i=n?`满星`:`${e.exp}/${e.need}`,a=`${e.name}（${e.def.effectLabel}）· 对口：${e.def.duty} — ${e.def.desc}`,o=`${e.stars}星·${e.title}，当前特长系数 ×${e.mult.toFixed(2)}`,s=n?`已达 5 星满级熟练度`:`对口岗位每干满 1 节气 +1 经验（当前 ${e.exp}/${e.need}）`;return`
    <div class="v-spec-row">
      <span class="v-spec-tag" style="--spec-c:${e.def.color}" title="${Y(a)}"><span class="v-spec-ico" aria-hidden="true">${e.def.icon}</span><span>${Y(e.name)}</span></span>
      <span class="v-spec-stars tabular" title="${Y(o)}">${t}</span>
      <div class="v-spec-exp-wrap" title="${Y(s)}">
        <div class="v-spec-exp-track"><div class="v-spec-exp-fill ${n?`maxed`:``}" style="width:${r}%"></div></div>
        <span class="v-spec-exp-val tabular">${i}</span>
      </div>
    </div>`}function eo(e,{rosterFilter:t=`all`,rosterSpecFilter:n=`all`,rosterSearch:r=``}={}){let i=Array.isArray(c)?c:[],a=new Map,o=new Map;for(let t of e&&Array.isArray(e.villagers)?e.villagers:[])t.rosterId&&a.set(t.rosterId,t),t.name&&o.set(t.name,t);let s=String(r||``).trim().toLowerCase(),l=i.filter(e=>{if(t!==`all`&&e.tier!==t)return!1;let r=e.rosterId&&a.get(e.rosterId)||o.get(e.name)||null,i=y(r||e);if(n!==`all`&&(!i||i.id!==n))return!1;if(!s)return!0;let c=ln[g(e).tool]||``,l=la[e.tier]||``,u=i?i.name:``;return`${e.name||``} ${e.role||``} ${e.bio||``} ${c} ${l} ${u}`.toLowerCase().includes(s)});if(l.length===0){let e=r?`符合「${Y(r)}」`:`符合当前筛选条件`;return{matchCount:0,totalCount:i.length,html:`<div class="roster-empty">未找到${e}的社员档案，试试清空筛选条件。</div>`}}let u=l.map(e=>{let t=e.tier||`strong`,n=la[t]||`社员`,r=g(e),i=ln[r.tool]||`农具`,s=e.rosterId&&a.get(e.rosterId)||o.get(e.name)||null,c=!!s,l=y(s||e);return`
      <article class="roster-card ${c?`in-team`:``}" data-roster-id="${Y(e.rosterId||e.name)}">
        <div class="roster-card-head">
          <div class="roster-portrait-wrap tier-${t}" title="${Y(e.name)} · ${Y(e.role)}">
            ${B(e,{size:56,className:`roster-portrait-svg`})}
            <span class="v-tier-badge tier-${t}" title="${n}">${I(io(t),{size:10})}</span>
          </div>
          <div class="roster-card-meta">
            <div class="roster-name-row">
              <strong class="roster-name">${Y(e.name)}</strong>
              <span class="roster-status ${c?`in-team`:`available`}">${c?`已在队`:`待招募`}</span>
            </div>
            <div class="roster-role-row">
              <span class="v-role-tag tier-${t}">${Y(e.role||n)}</span>
              <span class="roster-eff tabular">×${e.efficiency}</span>
            </div>
            <div class="roster-tags-row">
              <span class="roster-tier-pill tier-${t}">${n}</span>
              <span class="v-tool-tag">${Y(i)}</span>
            </div>
          </div>
        </div>
        ${da(l)}
        ${e.bio?`<p class="roster-bio" title="${Y(e.bio)}">${Y(e.bio)}</p>`:``}
      </article>`}).join(``);return{matchCount:l.length,totalCount:i.length,html:u}}var to={hq:`村口大队部`,granary:`分粮仓`,livestock:`集体畜圈`,research:`赤脚农技站`,outpost:`农机驿棚`,canal:`古渠水闸`,well:`电灌机井`,dorm:`社员民房`,threshing:`晒谷石碾场`};function no(e=1){let t=Math.max(1,Math.min(3,Math.floor(Number(e)||1)));return t===3?{cap:12,restBonus:.28,title:`二层新村小楼`}:t===2?{cap:7,restBonus:.18,title:`青砖瓦房院`}:{cap:4,restBonus:.1,title:`土坯民房`}}function X(e){return String(e||``).replace(/（.*）/,``)}function ro(e){return e.sickTerms>0?`sick`:e.stamina<28?`low`:e.stamina<55?`mid`:`high`}function io(e){switch(e){case`tech`:return`tier-tech`;case`elder`:return`tier-elder`;case`half`:return`tier-half`;default:return`tier-strong`}}function ao(e){return`crop-${e}`}function oo({openDrawer:e=null,mobile:t=!1,techCount:n=0,techTotal:r=h.length,msDone:i=0,villagerCount:a=10,popSummary:o=null,ledgerAlert:s=!1,contestActive:c=!1,techReady:l=!1}={}){let u=t?17:16,d=o?.count??a,f=o?.cap??null,p=f?`${d}/${f}`:String(d);return`
    <nav class="hud-dock" aria-label="核心工作台">
      ${[{id:`tab-build`,drawer:`build`,ico:`tab-build`,label:t?`营造`:`营造图鉴`,shortLabel:`营造`,badge:``,extraCls:`dock-btn-build`,dotCls:``},{id:`tab-ledger`,drawer:`ledger`,ico:`tab-ledger`,label:t?`账本`:`账本派工`,shortLabel:`账本`,badge:p,dotCls:s?`warn`:``},{id:`tab-contest`,drawer:`contest`,ico:`tab-contest`,label:t?`竞赛`:`劳动竞赛`,shortLabel:`竞赛`,badge:c?`赛中`:``,badgeCls:c?`live`:``,dotCls:c?`active`:``},{id:`tab-tech`,drawer:`tech`,ico:`tab-tech`,label:t?`农技`:`土法农技`,shortLabel:`农技`,badge:`${n}/${r}`,dotCls:l?`ready`:``},{id:`tab-chronicle`,drawer:`chronicle`,ico:`tab-chronicle`,label:t?`村志`:`村志跃迁`,shortLabel:`村志`,badge:`${i}/4`,dotCls:``}].map(t=>{let n=e===t.drawer,r=[`dock-btn`,t.extraCls||``,n?`active`:``].filter(Boolean).join(` `);return`
          <button
            id="${t.id}"
            class="${r}"
            data-action="drawer"
            data-drawer="${t.drawer}"
            aria-pressed="${n?`true`:`false`}"
          >
            <span class="dock-ico-wrap">
              ${I(t.ico,{size:u,className:`dock-ico`})}
              ${t.dotCls?`<span class="dock-dot ${t.dotCls}" aria-hidden="true"></span>`:``}
            </span>
            <span class="dock-text">
              <span class="dock-label">${t.label}</span>
              <span class="dock-label-short" aria-hidden="true">${t.shortLabel}</span>
              ${t.badge?`<span class="dock-badge tabular ${t.badgeCls||``}">${t.badge}</span>`:``}
            </span>
          </button>`}).join(``)}
    </nav>`}function so({state:e,tile:t,pos:n,workers:r=[],unlockedCrops:i=[],term:a,canEnter:o=!1,nextUp:s=null,curLv:c=1,enterAnim:l=!1,popSummary:u=null,dormStats:d=null,computeCropYieldBreakdown:f}={}){if(!e||!t)return``;let p=on(e.termIndex),m=X(t.name),h=t.kind===`livestock`?`牧场饲养日志`:t.kind===`research`?`科技屋试验簿`:t.kind===`dorm`?`民房安置簿`:t.fog===`preview`?`勘探工程簿`:t.fog===`shrouded`?`未探明地界`:`农活日记页`,g=``,_=t.kind===`dorm`&&t.fog===`unlocked`&&!s&&c>=3;if(o||s||_){let n=s?e.grain>=s.costGrain:!1,r=s?e.workpoints>=s.costWorkpoints:!1,i=!!(s&&n&&r);g=`
      <div class="building-ops-box">
        ${o?`
          <button id="btn-enter-interior" class="btn-water insp-enter-btn" data-action="enter-interior" data-tile="${t.id}">
            ${I(`enter-door`,{size:16})}
            <span>进入「${m}」独立 3D 室内</span>
            ${I(`arrow-right`,{size:14,className:`insp-enter-arrow`})}
          </button>`:``}
        ${s?`
          <div class="upgrade-card">
            <div class="upgrade-head">
              <span class="upgrade-lv-pill tabular">Lv.${c} ${I(`arrow-right`,{size:11})} Lv.${s.nextLevel}</span>
              <span class="cost-pills">
                <span class="cost-pill tabular ${n?``:`short`}">${I(`grain`,{size:11})}粮 ${s.costGrain}</span>
                <span class="cost-pill tabular ${r?``:`short`}">${I(`workpoints`,{size:11})}分 ${s.costWorkpoints}</span>
              </span>
            </div>
            <div class="upgrade-desc"><strong>${s.name}</strong>：${s.desc}</div>
            <button id="btn-upgrade-building" class="btn-primary btn-sm insp-upgrade-btn" data-action="upgrade-building" data-tile="${t.id}" ${i?``:`disabled`}>
              ${I(`upgrade`,{size:14})}
              <span>扩建蜕变至 Lv.${s.nextLevel}</span>
            </button>
          </div>`:o||_?`
          <div class="maxed-seal-strip">
            ${I(`check-seal`,{size:15})}
            <span>${t.kind===`dorm`?`已扩建为最高级 Lv.3 二层新村小楼`:`已蜕变为最高级 Lv.3 现代 3D 建筑形态`}</span>
          </div>`:``}
      </div>`}let v=``;if(t.fog===`shrouded`)v=`
      <div class="stat-box shrouded-box">
        <div class="stat-top"><span>驱雾前置条件</span><span class="stat-tag">未探明</span></div>
        <div class="shrouded-cond">${t.requiresTile?`需先疏通地图节点「${t.requiresTile}」`:t.requiresEvent?`开垦至 3 块熟田或 1966 年惊蛰触发「修梯田运动」后显露`:`需累计拥有至少 ${t.requiresUnlockedFields} 块熟田`}</div>
      </div>`;else if(t.fog===`preview`){let e=Math.min(100,Math.round(t.projectProgress/Math.max(1,t.projectRequired)*100));v=`
      <div class="stat-box">
        <div class="stat-top"><span>${t.projectName}</span><span class="stat-v tabular">${e}%</span></div>
        <div class="mini-track tall"><div class="mini-fill project" style="width:${e}%"></div></div>
      </div>
      <div class="stat-grid">
        <div class="stat-box">
          <div class="stat-top"><span>${I(`grain`,{size:12})} 预计耗粮</span><span class="stat-v tabular">${t.projectGrainCost} 斤</span></div>
        </div>
        <div class="stat-box">
          <div class="stat-top"><span>落成变为</span><span class="stat-v">${X(t.unlockTargetName)}</span></div>
        </div>
      </div>`}else if(t.kind===`field`){let n=t.cropId?rt[t.cropId]:null,a=Math.round(t.fertility||0),o=Math.round(t.moisture||0),s=a<48,c=o<36,l=Math.round(t.cropProgress||0),u=[];t.irrigated&&u.push({cls:`syn-water`,ico:`water-drop`,label:`渠灌保墒`}),t.soilType===`paddy`?u.push({cls:`syn-water`,ico:`crop-rice`,label:`水田稻作+15%`}):t.soilType===`terrace`&&u.push({cls:`syn-green`,ico:`soil`,label:`梯田抗旱保水`});let d=t.synergies;d&&typeof d==`object`&&(d.granary&&u.push({cls:`syn-gold`,ico:`granary`,label:`分粮仓 · 产粮+6%`}),d.livestock&&u.push({cls:`syn-green`,ico:`ox`,label:`畜圈 · 地力衰减-20%`}),d.research&&u.push({cls:`syn-blue`,ico:`tab-tech`,label:`农技站 · 长势+10%`}),d.threshing&&u.push({cls:`syn-gold`,ico:`threshing`,label:`石碾场 · 工分+15%`}));let m=u.length>0?`
        <div class="insp-synergy-box" aria-label="空间协同加成">
          <span class="insp-syn-title">空间加成</span>
          <div class="insp-syn-chips">
            ${u.map(e=>`<span class="syn-chip ${e.cls}">${I(e.ico,{size:11})}<span>${e.label}</span></span>`).join(``)}
          </div>
        </div>`:``;v=`
      <div class="stat-grid">
        <div class="stat-box ${s?`warn-box`:``}">
          <div class="stat-top">
            <span class="stat-k">${I(`soil`,{size:12})}土壤地力</span>
            <span class="stat-v tabular ${s?`txt-warn`:``}">${a}</span>
          </div>
          <div class="mini-track"><div class="mini-fill fert ${s?`low`:``}" style="width:${a}%"></div></div>
        </div>
        <div class="stat-box ${c?`warn-box`:``}">
          <div class="stat-top">
            <span class="stat-k">${I(`water-drop`,{size:12})}墒情${t.irrigated?`<em class="canal-tag">渠灌</em>`:``}</span>
            <span class="stat-v tabular ${c?`txt-warn`:``}">${o}</span>
          </div>
          <div class="mini-track"><div class="mini-fill water ${c?`low`:``}" style="width:${o}%"></div></div>
        </div>
      </div>
      ${m}

      <div class="insp-crop-block">
        <div class="stat-top insp-crop-head">
          <span class="stat-k">${n?`${I(ao(n.id),{size:13})}${n.name}`:`休耕待播 · 择种下秧`}</span>
          <span class="stat-v tabular">${n?`${l}%`:``}</span>
        </div>
        ${n?`<div class="mini-track tall" style="margin-bottom:8px"><div class="mini-fill crop" style="width:${l}%"></div></div>`:``}
        <div class="crop-grid">
          ${i.map(n=>{let r=f?f(e,t,n):{total:n.baseYield},i=Array.isArray(n.idealSowTerms)&&n.idealSowTerms.includes(e.termIndex),a=p&&!n.isWinterHardy,o=[`crop-btn`,t.cropId===n.id?`active`:``,i&&!a?`ideal`:``,a?`winter-locked`:``].filter(Boolean).join(` `),s=a?`<em class="qcrop-badge winter">冬闲</em>`:i?`<em class="qcrop-badge ideal">适期+15%</em>`:``,c=n.fertilityDelta>0?`+${n.fertilityDelta}`:`${n.fertilityDelta}`;return`
              <button class="${o}" style="--crop-accent:${n.color}" data-action="plant" data-tile="${t.id}" data-crop="${n.id}" ${a?`disabled`:``}>
                <span class="crop-btn-top">
                  <span class="crop-n">${I(ao(n.id),{size:13})}${n.shortName}</span>
                  ${s}
                </span>
                <span class="crop-btn-meta">
                  <span class="crop-m tabular">预产 ${r.total}斤</span>
                  <span class="crop-fert-pill tabular ${n.fertilityDelta>0?`pos`:`neg`}">地力${c}</span>
                </span>
              </button>`}).join(``)}
        </div>
      </div>

      <div class="row-wrap insp-field-ops">
        <button class="btn-green btn-sm" data-action="manure" data-tile="${t.id}" ${e.manure<1?`disabled`:``}>
          ${I(`manure-apply`,{size:14})}
          <span>施农家肥 +18 (剩${e.manure})</span>
        </button>
        <button class="btn-water btn-sm" data-action="water" data-tile="${t.id}" ${r.length===0?`disabled`:``}>
          ${I(`water-drop`,{size:14})}
          <span>挑水灌溉 +24</span>
        </button>
      </div>`}else if(t.kind===`livestock`){let e=Math.max(0,Math.min(100,Math.round(t.oxHealth||0))),n=Math.max(0,Math.min(100,Math.round(t.manureProgress||0))),r=e<50;v=`
      <div class="stat-grid">
        <div class="stat-box ${r?`warn-box`:``}">
          <div class="stat-top">
            <span class="stat-k">${I(`ox`,{size:12})}黄牛健康</span>
            <span class="stat-v tabular ${r?`txt-warn`:``}">${e}%</span>
          </div>
          <div class="mini-track"><div class="mini-fill ox ${r?`low`:``}" style="width:${e}%"></div></div>
        </div>
        <div class="stat-box">
          <div class="stat-top">
            <span class="stat-k">${I(`manure`,{size:12})}沤肥进度</span>
            <span class="stat-v tabular">${n}%</span>
          </div>
          <div class="mini-track"><div class="mini-fill fert" style="width:${n}%"></div></div>
        </div>
      </div>`}else if(t.kind===`self_plot`){let e=Math.max(0,Math.min(100,Math.round(t.harvestProgress||0)));v=`
      <div class="stat-box">
        <div class="stat-top"><span>自留地收成</span><span class="stat-v tabular">${e}%</span></div>
        <div class="mini-track tall"><div class="mini-fill crop" style="width:${e}%"></div></div>
      </div>`}else if(t.kind===`research`)v=`
      <div class="stat-box info-box">
        ${I(`tab-tech`,{size:15})}
        <span>点击上方进入 <strong>科技屋 3D 室内场景</strong>，或在底栏「农技」研发矮秆小麦与三系杂交水稻。14m 内农田长势 +10%。</span>
      </div>`;else if(t.kind===`well`)v=`
      <div class="stat-box info-box">
        ${I(`well`,{size:15})}
        <span><strong>12m 电灌圈</strong>持续为周边农田提供自动渠灌保墒，抵御伏旱缺水。</span>
      </div>`;else if(t.kind===`dorm`){let n=d||no(c),r=u||{count:e.villagers.length,cap:Math.max(e.villagers.length,10),vacant:Math.max(0,Math.max(e.villagers.length,10)-e.villagers.length),hasDorm:!0,burnPerTerm:e.villagers.length*9,canRecruitNow:!1,recruitCostGrain:55,recruitOnCooldown:!1,migrationReady:!1,migrationChance:0,migrationReason:`需空余床位与充足口粮`},i=Math.round((n.restBonus??.1)*100),a=Math.min(100,Math.round(r.count/Math.max(1,r.cap)*100)),o=r.recruitCostGrain??55,s=!!r.canRecruitNow,l=s?``:r.vacant<=0?`全村床位已满，请升级本院或加建民房扩充床位`:r.recruitOnCooldown?`本节气已完成招募（每节气限 1 次），下个节气可再招`:e.grain<o?`集体口粮不足（需 ${o} 斤，当前 ${Math.floor(e.grain)} 斤）`:`暂不满足招募条件`;v=`
      <div class="stat-grid">
        <div class="stat-box">
          <div class="stat-top">
            <span class="stat-k">${I(`dorm`,{size:12})}本院等级与床位</span>
            <span class="stat-v tabular">Lv.${c}</span>
          </div>
          <div class="dorm-stat-main tabular">+${n.cap} 床位 · ${n.title}</div>
          <div class="dorm-stat-sub tabular">休整体力恢复 +${i}%</div>
        </div>
        <div class="stat-box ${r.vacant<=0?`warn-box`:``}">
          <div class="stat-top">
            <span class="stat-k">${I(`workers`,{size:12})}全村人口</span>
            <span class="stat-v tabular ${r.vacant<=0?`txt-warn`:``}">${r.count}/${r.cap}人</span>
          </div>
          <div class="dorm-stat-main tabular">${r.vacant>0?`空余 ${r.vacant} 床位`:`床位已满`}</div>
          <div class="mini-track" style="margin-top:5px"><div class="mini-fill ${r.vacant<=0?`project`:`crop`}" style="width:${a}%"></div></div>
        </div>
      </div>
      <div class="dorm-recruit-card">
        <div class="dorm-recruit-head">
          <span class="dorm-recruit-title">${I(`workers`,{size:14})}<span>人口招募与自然迁入</span></span>
          <span class="migration-badge ${r.migrationReady?`ready`:`blocked`}">${r.migrationReady?`自然迁入就绪`:`暂未触发迁入`}</span>
        </div>
        <div class="dorm-migration-note">${r.migrationReason||`满足空床与口粮条件后每节气有概率自然迁入新社员`}</div>
        <button id="insp-recruit-btn" class="btn-green btn-sm dorm-recruit-btn" data-action="recruit-villager" data-tile="${t.id}" ${s?``:`disabled`}>
          ${I(`workers`,{size:14})}
          <span class="tabular">招募新社员（-${o} 斤口粮）</span>
        </button>
        ${l?`<div class="dorm-recruit-reason">${l}</div>`:``}
      </div>`}else t.kind===`threshing`?v=`
      <div class="stat-box info-box">
        ${I(`threshing`,{size:15})}
        <span>就近碾谷脱粒，<strong>12m 范围内</strong>所有熟田收获工分额外 <strong>+15%</strong>。</span>
      </div>`:t.kind===`outpost`?v=`
      <div class="stat-box info-box">
        ${I(`tractor`,{size:15})}
        <span>已修通公社农机联络点，可在底栏「农技」立项研发 <strong>机井灌溉</strong> 与 <strong>手扶拖拉机</strong>。</span>
      </div>`:t.kind===`hq`&&(v=`
      <div class="stat-box proverb-box">
        <strong>${a?a.name:``}农谚：</strong>${a?a.proverb:``}
      </div>
      <div class="row-wrap insp-hq-ops">
        <button class="btn-sm" data-action="toggle-autopause">事件自动暂停：${e.autoPause?`开`:`关`}</button>
        <button class="btn-sm" data-action="reset">重新开局</button>
      </div>`);let y=``;if(t.fog!==`shrouded`&&t.maxWorkers>0){let n=!e.contest.active&&e.contest.cooldownTerms===0&&r.length>0,i=e.contest.active&&e.contest.targetTileId===t.id,a=i?`竞赛中`:e.contest.cooldownTerms>0?`冷却(${e.contest.cooldownTerms})`:`插红旗竞赛`;y=`
      <div class="insp-labor-section">
        <div class="stat-top">
          <span class="stat-k">${I(`workers`,{size:13})}劳力派驻（工分池）</span>
          <span class="stat-v tabular">${r.length}/${t.maxWorkers}人</span>
        </div>
        <div class="row-wrap">
          ${r.length?r.map(e=>`
              <span class="w-pill">
                <span class="w-pill-avatar ${ro(e)}" title="${Y(e.name)} (${Y(e.role||``)}) 体力${Math.round(e.stamina)}">
                  ${B(e,{size:24,className:`w-pill-svg`})}
                </span>
                <span class="w-pill-name">${Y(e.name)}</span>
                <span class="w-pill-stam tabular">体${Math.round(e.stamina)}</span>
                <button class="w-pill-x" data-action="unassign" data-villager="${e.id}" aria-label="调回${Y(e.name)}">${I(`close`,{size:11})}</button>
              </span>`).join(``):`<span class="empty-hint">暂未派驻社员</span>`}
        </div>
        <div class="row-wrap insp-labor-btns">
          <button id="btn-quick-assign" class="btn-primary btn-sm" data-action="quick-assign" data-tile="${t.id}" ${r.length>=t.maxWorkers?`disabled`:``}>+ 速派社员</button>
          <button class="btn-sm" data-action="quick-unassign" data-tile="${t.id}" ${r.length===0?`disabled`:``}>- 调回一人</button>
          <button class="btn-sm insp-contest-btn ${i?`active`:``}" data-action="contest" data-tile="${t.id}" ${n?``:`disabled`}>
            ${I(`red-flag`,{size:13})}
            <span>${a}</span>
          </button>
        </div>
      </div>`}let b=t.fog!==`shrouded`&&t.movable!==!1&&t.kind!==`canal`,x=t.fog!==`shrouded`&&t.demolishable!==!1&&t.kind!==`hq`&&t.kind!==`canal`,S=b||x?`
      <div class="insp-manage-bar" aria-label="地块布局管理">
        ${b?`
          <button id="insp-move-btn" class="btn-sm insp-move-btn" data-action="start-move" data-tile="${t.id}" title="免费搬迁建筑位置并重新布局">
            ${I(`move`,{size:13})}<span>免费搬迁</span>
          </button>`:``}
        ${x?`
          <button id="insp-demolish-btn" class="btn-sm insp-demolish-btn" data-action="demolish-tile" data-tile="${t.id}" title="拆除并返还部分建造消耗">
            ${I(`trash`,{size:13})}<span>拆除</span>
          </button>`:``}
      </div>`:``;return`
    <aside class="inspector-card ${l?`enter-anim`:``}" aria-label="建筑与农活详情">
      <header class="sheet-head insp-sheet-head">
        <div class="sheet-handle" aria-hidden="true"></div>
        <div class="insp-head">
          <div class="insp-head-left">
            <span class="tile-stamp kind-${t.kind}">${t.id}</span>
            <div class="insp-head-txt">
              <div class="insp-kicker">
                <span>${h}</span>
                ${a?`<span class="insp-term-chip">${a.name}</span>`:``}
              </div>
              <h2 class="insp-title">${t.name}</h2>
            </div>
          </div>
          <div class="insp-head-actions">
            <button class="qb-link-btn" data-action="back-quick" title="切回快捷条">精简</button>
            <button class="insp-close" data-action="close-panel" title="收起面板" aria-label="收起面板">${I(`close`,{size:15})}</button>
          </div>
        </div>
      </header>
      <div class="sheet-body insp-body">
        ${t.diaryNote?`<blockquote class="diary-note">${t.diaryNote}</blockquote>`:``}
        ${g}
        ${v}
        ${y}
        ${S}
      </div>
    </aside>`}function co({state:e,openDrawer:t,selectedTile:n=null,enterAnim:r=!1,buildCategory:i=`all`,ledgerTab:o=`team`,rosterFilter:s=`all`,rosterSpecFilter:d=`all`,rosterSearch:m=``,popSummary:_=null,isBlueprintUnlocked:v,getPlacedCount:b,getTileWorkers:x,getIdleVillagers:S,getTiredVillagers:C,hasTech:w,getMilestones:T}={}){if(!e||!t)return``;let E=``,D=`tab-ledger`,O=``,k=``,A=``;if(t===`build`){D=`tab-build`,E=`营造图鉴 · 自由规划青禾村`;let t=Array.isArray(a)?a:Object.keys(u||{}),n=(t,n)=>{if(typeof v==`function`){let r=v(e,t);return r&&typeof r==`object`?r:{unlocked:!!r,reason:n?.unlock?.label||``}}return{unlocked:!n?.unlock||n.unlock.kind===`always`,reason:n?.unlock?.label||`未解锁`}},r=(t,n)=>typeof b==`function`?b(e,t):n&&n.isRoad?Array.isArray(e.roads)?e.roads.filter(e=>e.kind===n.roadKind).length:0:Array.isArray(e.tiles)?e.tiles.filter(e=>e.type===t||!e.type&&e.kind===n?.kind).length:0;O=`<span class="drawer-pill tabular">${t.filter(e=>{let t=u[e];return t&&n(e,t).unlocked}).length}/${t.length}</span>`,k=`
      <div class="build-toolbar" role="toolbar" aria-label="营造分类筛选">
        <div class="build-cats" role="tablist" aria-label="建筑分类">
          ${l.map(e=>`
            <button
              class="build-cat-btn ${i===e.id?`active`:``}"
              data-action="build-cat"
              data-cat="${e.id}"
              role="tab"
              aria-selected="${i===e.id?`true`:`false`}"
            >${e.label}</button>`).join(``)}
        </div>
        <button id="btn-road-erase" class="btn-sm build-erase-btn" data-action="start-road-erase" title="进入拆路模式，点击已铺道路即可铲除">
          ${I(`trash`,{size:13})}<span>铲路</span>
        </button>
      </div>`,A=`
      <div class="build-grid">
        ${t.filter(e=>{let t=u[e];return t?i===`all`||t.category===i:!1}).map(t=>{let i=u[t],a=n(t,i),o=!!a.unlocked,s=a.reason||i.unlock?.label||`暂未解锁`,c=r(t,i),l=i.maxCount||99,d=c>=l,f=i.costGrain||0,p=i.costWorkpoints||0,m=e.grain>=f,h=e.workpoints>=p,g=o&&!d&&m&&h,_=t===`dorm`?`dorm`:t===`threshing`?`threshing`:i&&i.isRoad?`road`:i&&i.icon||`tab-build`,v=i.buildMode===`construct`,y=[`bp-card`,o?``:`locked`,o&&d?`maxed`:``,g?`affordable`:``].filter(Boolean).join(` `),b=f===0&&p===0?`<span class="cost-pill">免费</span>`:`${f>0?`<span class="cost-pill tabular ${m?``:`short`}">${I(`grain`,{size:11})}粮${f}</span>`:``}${p>0?`<span class="cost-pill tabular ${h?``:`short`}">${I(`workpoints`,{size:11})}分${p}</span>`:``}`,x=d?`已满`:i.isRoad?`铺设`:`摆放`;return`
            <article class="${y}" data-bp="${t}">
              <div class="bp-top">
                <span class="bp-ico-box cat-${i.category||`village`}" aria-hidden="true">
                  ${I(_,{size:18})}
                </span>
                <div class="bp-head-meta">
                  <div class="bp-title-row">
                    <h3 class="bp-name">${i.name}</h3>
                    <span class="bp-dim tabular">${i.w}×${i.d}</span>
                  </div>
                  <div class="bp-sub-row">
                    <span class="bp-mode-tag ${v?`construct`:`instant`}">${v?`需派工施工`:`瞬间落成`}</span>
                    <span class="bp-count tabular ${d?`maxed`:``}">${c}/${l}</span>
                  </div>
                </div>
              </div>
              ${i.aura&&i.aura.label?`<div class="bp-aura-chip">${i.aura.label}</div>`:``}
              <p class="bp-desc">${i.desc||``}</p>
              <div class="bp-foot">
                ${o?`
                  <span class="cost-pills bp-costs">${b}</span>
                  <button
                    class="btn-primary btn-sm bp-place-btn"
                    data-action="start-build"
                    data-type="${t}"
                    ${g?``:`disabled`}
                  >${x}</button>
                `:`
                  <span class="bp-lock-badge" title="${s}">
                    ${I(`lock`,{size:12})}<span>${s}</span>
                  </span>
                `}
              </div>
            </article>`}).join(``)}
      </div>`}else if(t===`ledger`){D=`tab-ledger`;let t=o===`roster`,r=Array.isArray(c)?c.length:120;E=t?`青禾村百人名录 · 社员图鉴`:`生产大队账本 · 社员工分池`;let i=S?S(e):[],a=C?C(e):[],l=e.villagers.filter(e=>e.sickTerms>0).length,u=_||{count:e.villagers.length,cap:Math.max(e.villagers.length,10),vacant:Math.max(0,Math.max(e.villagers.length,10)-e.villagers.length),hasDorm:e.tiles.some(e=>e.kind===`dorm`&&e.fog===`unlocked`),burnPerTerm:e.villagers.length*9,canRecruitNow:!1,recruitCostGrain:55,recruitOnCooldown:!1,migrationReady:!1,migrationChance:0,migrationReason:`需空余床位与充足口粮`};O=`<span class="drawer-pill tabular">${u.count}/${u.cap}人</span>${u.vacant>0?`<span class="drawer-pill pop-vacant tabular">空${u.vacant}</span>`:``}`;let h=`
      <div class="ledger-tabs" role="tablist" aria-label="社员账本视图切换">
        <button
          id="ledger-tab-team"
          class="ledger-tab-btn ${t?``:`active`}"
          data-action="ledger-tab"
          data-tab="team"
          role="tab"
          aria-selected="${t?`false`:`true`}"
        >
          ${I(`workers`,{size:13})}
          <span class="tabular">本队社员 (${u.count}/${u.cap})</span>
        </button>
        <button
          id="ledger-tab-roster"
          class="ledger-tab-btn ${t?`active`:``}"
          data-action="ledger-tab"
          data-tab="roster"
          role="tab"
          aria-selected="${t?`true`:`false`}"
        >
          ${I(`tab-ledger`,{size:13})}
          <span class="tabular">百人名录 (${r}人)</span>
        </button>
      </div>`;if(t){let t={all:r,strong:0,tech:0,half:0,elder:0},n=Object.fromEntries(f.map(e=>[e,0])),i=new Map,a=new Map;for(let t of e&&Array.isArray(e.villagers)?e.villagers:[])t.rosterId&&i.set(t.rosterId,t),t.name&&a.set(t.name,t);if(Array.isArray(c))for(let e of c){e.tier&&Object.prototype.hasOwnProperty.call(t,e.tier)&&(t[e.tier]+=1);let r=e.rosterId&&i.get(e.rosterId)||a.get(e.name)||null,o=y(r||e);o&&Object.prototype.hasOwnProperty.call(n,o.id)&&(n[o.id]+=1)}let o=eo(e,{rosterFilter:s,rosterSpecFilter:d,rosterSearch:m});k=`
        ${h}
        <div class="roster-toolbar" role="toolbar" aria-label="百人名录筛选与搜索">
          <div class="roster-filters" role="group" aria-label="劳力档位筛选">
            ${[{id:`all`,label:`全部 ${t.all}`},{id:`strong`,label:`青壮劳力 (${t.strong})`},{id:`tech`,label:`农技专才 (${t.tech})`},{id:`half`,label:`半劳力 (${t.half})`},{id:`elder`,label:`老把式 (${t.elder})`}].map(e=>`
              <button
                class="roster-filter-btn ${s===e.id?`active`:``}"
                data-action="roster-filter"
                data-filter="${e.id}"
                aria-pressed="${s===e.id?`true`:`false`}"
              >${e.label}</button>`).join(``)}
          </div>
          <div class="roster-search-wrap">
            <input
              id="roster-search-input"
              class="roster-search-input"
              type="search"
              data-action="roster-search"
              value="${Y(m)}"
              placeholder="搜姓名 / 工种 / 特长…"
              aria-label="搜索百人名录"
              autocomplete="off"
              spellcheck="false"
            />
            <span id="roster-match-count" class="roster-match-count tabular">共 ${o.matchCount}/${o.totalCount}</span>
          </div>
          <div class="roster-spec-filters" role="group" aria-label="社员特长筛选">
            <button
              class="roster-filter-btn spec-filter-btn ${d===`all`?`active`:``}"
              data-action="roster-spec-filter"
              data-spec="all"
              aria-pressed="${d===`all`?`true`:`false`}"
            >全部特长</button>
            ${f.map(e=>{let t=p[e];return`
                <button
                  class="roster-filter-btn spec-filter-btn ${d===e?`active`:``}"
                  data-action="roster-spec-filter"
                  data-spec="${e}"
                  style="--spec-c:${t.color}"
                  aria-pressed="${d===e?`true`:`false`}"
                >${t.icon}${Y(t.name)} (${n[e]||0})</button>`}).join(``)}
          </div>
        </div>`,A=`
        <div id="roster-grid" class="roster-grid">
          ${o.html}
        </div>`}else{let t=!!(n&&n.fog!==`shrouded`&&n.maxWorkers>0),r=t&&x?x(e,n.id).length:0;k=`
        ${h}
        <div class="ledger-toolbar">
          <div class="ledger-target">
            ${t?`
              <span class="toolbar-k">当前目标</span>
              <span class="tile-stamp mini kind-${n.kind}">${n.id}</span>
              <strong class="toolbar-tname">${X(n.name)}</strong>
              <span class="toolbar-cap tabular">${r}/${n.maxWorkers}</span>
            `:`<span class="toolbar-hint">点选地图可派工地块即可定向派遣</span>`}
          </div>
          <div class="ledger-toolbar-right">
            <span class="toolbar-stat tabular">闲 ${i.length}${a.length>0?` · 累 ${a.length}`:``}${l>0?` · 病 ${l}`:``}</span>
            ${i.length>0?`
              <button class="btn-primary btn-sm toolbar-act" data-action="auto-assign">
                ${I(`fill-all`,{size:13})}
                <span>一键派工</span>
              </button>`:``}
            ${a.length>0?`
              <button class="btn-sm toolbar-act warn-act" data-action="rest-tired">
                ${I(`tired-alert`,{size:13})}
                <span>休整(${a.length})</span>
              </button>`:``}
          </div>
        </div>`;let o=u.recruitCostGrain??55,s=!!u.canRecruitNow,c=``;if(u.vacant>0&&u.hasDorm){let e=u.recruitOnCooldown?`本节已招`:`招募 (-${o}斤)`;c=`
          <button id="ledger-recruit-btn" class="${s?`btn-green`:``} btn-sm pop-cta-btn" data-action="recruit-villager" ${s?``:`disabled`} title="${s?`花 ${o} 斤口粮立即招募 1 名新社员（每节气限 1 次）`:u.recruitOnCooldown?`本节气已完成招募`:`集体口粮需满 ${o} 斤`}">
            ${I(`workers`,{size:13})}
            <span class="tabular">${e}</span>
          </button>`}else c=`
          <button id="ledger-build-dorm-btn" class="btn-primary btn-sm pop-cta-btn" data-action="open-build-dorm" title="选址建造社员民房扩充床位">
            ${I(`dorm`,{size:13})}
            <span>建民房扩床位</span>
          </button>`;A=`
        
        <div class="pop-summary-bar">
          <div class="pop-summary-info">
            <div class="pop-summary-metrics tabular">
              <span class="pop-metric"><strong>全村人口</strong> ${u.count}/${u.cap}</span>
              <span class="pop-sep" aria-hidden="true">·</span>
              <span class="pop-metric">每节气耗粮 <strong>${Math.round(u.burnPerTerm||0)}斤</strong></span>
            </div>
            <div class="pop-migration-line">
              <span class="migration-dot ${u.migrationReady?`ready`:`blocked`}" aria-hidden="true"></span>
              <span>迁入状态：${u.migrationReason||`需空余床位与充足口粮`}</span>
            </div>
          </div>
          <div class="pop-summary-cta">
            ${c}
          </div>
        </div>
        <div class="ledger-grid">
          ${e.villagers.map(r=>{let i=r.assignedTileId?e.tiles.find(e=>e.id===r.assignedTileId):null,a=t&&r.sickTerms<=0&&r.assignedTileId!==n.id,o=ro(r),s=Math.max(0,Math.min(100,Math.round(r.stamina))),c=r.tier||`strong`,l=la[c]||`社员`,u=ua(r),d=g(r),f=ln[d.tool]||`农具`,p=r.bio||u&&u.bio||``,m=y(r);return`
              <div class="v-card ${o===`sick`?`sick`:o===`low`?`low-stam`:``}">
                <div class="v-portrait-wrap tier-${c}" title="${Y(r.name)} · ${Y(r.role||l)}">
                  ${B(r,{size:52,className:`v-portrait-svg`})}
                  <span class="v-tier-badge tier-${c}" title="${l}">${I(io(c),{size:10})}</span>
                </div>
                <div class="v-main">
                  <div class="v-top-row">
                    <span class="v-name">${Y(r.name)}</span>
                    <span class="v-role-tag tier-${c}">${Y(r.role||l)}</span>
                    <span class="v-tool-tag">${Y(f)}</span>
                    <span class="v-eff tabular">×${r.efficiency}</span>
                  </div>
                  ${da(m)}
                  ${p?`<div class="v-bio" title="${Y(p)}">${Y(p)}</div>`:``}
                  <div class="v-stam-row">
                    <div class="v-stam-track">
                      <div class="v-stam-fill ${o}" style="width:${o===`sick`?100:s}%"></div>
                    </div>
                    <span class="v-stam-val tabular ${o}">
                      ${r.sickTerms>0?`${I(`status-sick`,{size:11})}病休(${r.sickTerms}节)`:`${s}%`}
                    </span>
                    ${o===`low`?`<span class="v-alert-pill">疲劳</span>`:``}
                  </div>
                  <div class="v-foot-row">
                    <span class="v-status-pill ${r.sickTerms>0?`sick`:i?`busy`:`idle`}">
                      ${r.sickTerms>0?`病休调养`:i?`在岗·${i.id} ${X(i.name)}`:`村口闲置`}
                    </span>
                    <span class="v-wp tabular">${I(`workpoints`,{size:11})}${Math.floor(r.workpoints)}分</span>
                  </div>
                </div>
                <div class="v-actions">
                  ${a?`<button class="btn-primary btn-sm v-act-btn" data-action="assign" data-villager="${r.id}" data-tile="${n.id}">派往 ${n.id}</button>`:``}
                  ${i?`<button class="btn-sm v-act-btn" data-action="unassign" data-villager="${r.id}">调回</button>`:``}
                </div>
              </div>`}).join(``)}
        </div>`}}else if(t===`contest`){D=`tab-contest`,E=`全队劳动竞赛 & 流动红旗`;let t=e.tiles.filter(t=>t.fog!==`shrouded`&&t.maxWorkers>0&&(x?x(e,t.id).length:0)>0),n=!e.contest.active&&e.contest.cooldownTerms===0,r=e.contest.active?e.tiles.find(t=>t.id===e.contest.targetTileId):null,i=Math.floor(e.grain),a=e.grainWarningLine,o=e.grain>=a,s=Math.min(100,Math.round(e.grain/Math.max(1,a)*100)),c=Math.floor(e.seasonWorkpoints),l=e.seasonWorkpoints>=160,u=Math.min(100,Math.round(e.seasonWorkpoints/160*100)),d=!e.hadSickThisSeason,f=e.contest.active?`<span class="sprint-status active tabular">${r?`${r.id} ${X(r.name)}`:e.contest.targetTileId} · 剩 ${e.contest.remainingTerms} 节气</span>`:e.contest.cooldownTerms>0?`<span class="sprint-status cool tabular">冷却中 · 剩 ${e.contest.cooldownTerms} 节气</span>`:`<span class="sprint-status ready">已就绪 · 持续 2 节气</span>`;A=`
      <div class="contest-grid">
        <div class="redflag-hero">
          <div class="redflag-banner">
            <div class="redflag-emblem">${I(`red-flag`,{size:22})}</div>
            <div class="redflag-banner-txt">
              <div class="redflag-title">流动红旗评优榜</div>
              <div class="redflag-sub">秋分 · 大寒双季公社考评</div>
            </div>
            <div class="redflag-counter tabular">
              <span class="rf-num">${e.redFlags}</span>
              <span class="rf-unit">面红旗</span>
            </div>
          </div>
          <div class="rf-criteria">
            <div class="rf-row ${o?`pass`:``}">
              <div class="rf-row-head">
                <span class="rf-check">${I(o?`check-seal`:`circle-open`,{size:14})}<span>存粮 ≥ ${a} 斤</span></span>
                <span class="rf-val tabular">${i} / ${a} 斤</span>
              </div>
              <div class="mini-track"><div class="mini-fill ${o?`crop`:`project`}" style="width:${s}%"></div></div>
            </div>
            <div class="rf-row ${l?`pass`:``}">
              <div class="rf-row-head">
                <span class="rf-check">${I(l?`check-seal`:`circle-open`,{size:14})}<span>本季工分 ≥ 160 分</span></span>
                <span class="rf-val tabular">${c} / 160 分</span>
              </div>
              <div class="mini-track"><div class="mini-fill ${l?`crop`:`project`}" style="width:${u}%"></div></div>
            </div>
            <div class="rf-row ${d?`pass`:`fail`}">
              <div class="rf-row-head">
                <span class="rf-check">${I(d?`check-seal`:`tired-alert`,{size:14})}<span>全员健康无病倒</span></span>
                <span class="rf-val">${d?`全员健康`:`本季有病倒`}</span>
              </div>
              <div class="mini-track"><div class="mini-fill ${d?`crop`:`low`}" style="width:${d?100:18}%"></div></div>
            </div>
          </div>
        </div>

        <div class="sprint-card">
          <div class="sprint-head">
            <span class="sprint-title">${I(`dispatch-bell`,{size:15})}发起劳动竞赛</span>
            ${f}
          </div>
          <div class="sprint-chips">
            <span class="sprint-chip gain">效率 +35%</span>
            <span class="sprint-chip gold">工分 +20%</span>
            <span class="sprint-chip cost">体力耗 +40%</span>
            <span class="sprint-chip cost">口粮耗 +15%</span>
          </div>
          <div class="sprint-targets-label">选择插红旗冲刺地块（需已派驻社员）</div>
          <div class="sprint-targets">
            ${t.length?t.map(t=>{let r=x?x(e,t.id).length:0;return`
                <button class="sprint-tile-btn ${e.contest.active&&e.contest.targetTileId===t.id?`is-target`:``}" data-action="contest" data-tile="${t.id}" ${n?``:`disabled`}>
                  <span class="tile-stamp mini kind-${t.kind}">${t.id}</span>
                  <span class="sprint-tname">${X(t.name)}</span>
                  <span class="sprint-tw tabular">${r}人</span>
                  ${I(`red-flag`,{size:13,className:`sprint-flag-ico`})}
                </button>`}).join(``):`<div class="empty-box">暂无在岗地块，请先在地图或账本派驻社员。</div>`}
          </div>
        </div>
      </div>`}else if(t===`tech`){D=`tab-tech`,E=`土法农技与良种革命`;let t=e.techs.length,n=h.length,r=Math.round(t/Math.max(1,n)*100);O=`<span class="drawer-pill tabular">${t}/${n}</span>`,k=`
      <div class="tech-progress-strip">
        <div class="mini-track tall"><div class="mini-fill crop" style="width:${r}%"></div></div>
        <span class="tech-prog-pct tabular">推广进度 ${r}%</span>
      </div>`,A=`
      <div class="tech-grid">
        ${h.map(t=>{let n=w?w(e,t.id):e.techs.includes(t.id),r=t.requiresKind||null,i=r?e.tiles.find(e=>e.kind===r&&e.fog===`unlocked`):t.requiresTile?e.tiles.find(e=>e.id===t.requiresTile):null,a=r?!!i:!i||i.fog===`unlocked`,o=r?to[r]||r:i?`${i.id} ${X(i.name)}`:``,s=t.requiresTech?h.find(e=>e.id===t.requiresTech):null,c=!t.requiresTech||(w?w(e,t.requiresTech):e.techs.includes(t.requiresTech)),l=e.grain>=t.costGrain,u=e.workpoints>=t.costWorkpoints,d=!n&&a&&c&&l&&u,f=function(e){switch(e){case`动力与农具`:return{cls:`branch-forge`,label:e};case`仓储与后勤`:return{cls:`branch-grain`,label:e};case`良种革命`:return{cls:`branch-seed`,label:e};case`农田水利`:return{cls:`branch-water`,label:e};default:return{cls:`branch-grain`,label:e||`农技`}}}(t.branch),p=a?c?`立项研发`:`需「${s?s.name:t.requiresTech}」`:r?`需建「${o}」`:`需解锁 ${i.id}`,m=[];return(r||i)&&m.push(`<span class="prereq-pill ${a?`met`:`locked`}">${I(a?`check-seal`:`circle-open`,{size:11})}${o}</span>`),s&&m.push(`<span class="prereq-pill ${c?`met`:`locked`}">${I(c?`check-seal`:`circle-open`,{size:11})}前置：${s.name}</span>`),`
            <article class="tech-card ${n?`done`:d?`affordable`:``}">
              ${n?`<div class="tech-seal-stamp" aria-label="已推广">已推广</div>`:``}
              <div class="tech-card-head">
                <span class="tech-branch-tag ${f.cls}">${I(t.icon,{size:13})}<span>${f.label}</span></span>
                <span class="tech-era">${t.eraHint}</span>
              </div>
              <h3 class="tech-name">${t.name}</h3>
              <p class="tech-desc">${t.effectText}</p>
              ${m.length?`<div class="tech-prereqs">${m.join(``)}</div>`:``}
              <div class="tech-foot">
                ${n?`
                  <span class="tech-done-label">${I(`check-seal`,{size:14})}<span>全队已生效</span></span>
                `:`
                  <span class="cost-pills">
                    <span class="cost-pill tabular ${l?``:`short`}">${I(`grain`,{size:11})}粮 ${t.costGrain}</span>
                    <span class="cost-pill tabular ${u?``:`short`}">${I(`workpoints`,{size:11})}分 ${t.costWorkpoints}</span>
                  </span>
                  <button class="btn-primary btn-sm tech-buy-btn" data-action="tech" data-tech="${t.id}" ${d?``:`disabled`}>${p}</button>
                `}
              </div>
            </article>`}).join(``)}
      </div>`}else{D=`tab-chronicle`,E=`青禾村志 · 时代跃迁`;let t=T?T(e):[],n=t.filter(e=>e.done).length;O=`<span class="drawer-pill tabular">${n}/${t.length}</span>`,A=`
      <div class="chron-hero">
        <div class="chron-hero-top">
          <div class="chron-hero-title">${I(`milestone`,{size:16})}<span>第一阶段跃迁进度 (1965–1978)</span></div>
          <span class="chron-counter tabular">${n} / ${t.length} 达成</span>
        </div>
        <div class="chron-seg-bar" aria-label="跃迁里程碑进度">
          ${t.map(e=>`<span class="chron-seg ${e.done?`done`:``}"></span>`).join(``)}
        </div>
        <div class="chron-stats tabular">
          <span>第 ${Math.max(1,e.year-1964)} 年</span>
          <span>存粮 ${Math.floor(e.grain)} 斤</span>
          <span>红旗 ${e.redFlags} 面</span>
          <span>农技 ${e.techs.length}/${h.length}</span>
        </div>
      </div>

      <div class="ms-grid">
        ${t.map((e,t)=>`
          <div class="ms-card ${e.done?`done`:``}">
            <div class="ms-index">${e.done?I(`check-seal`,{size:16}):ca[t]||t+1}</div>
            <div class="ms-body">
              <div class="ms-top">
                <strong class="ms-title">${e.title}</strong>
                <span class="ms-state ${e.done?`done`:``}">${e.done?`已达成`:`进行中`}</span>
              </div>
              <div class="ms-detail">${e.detail}</div>
            </div>
          </div>`).join(``)}
      </div>

      <div class="chron-divider"><span>大队纪事录</span></div>
      <div class="chron-timeline">
        ${e.chronicle.slice(0,12).map((e,t)=>`
          <div class="chron-item ${t===0?`latest`:``}">
            <span class="chron-dot" aria-hidden="true"></span>
            <div class="chron-entry">
              <div class="chron-entry-head">
                <span class="chron-stamp tabular">${e.stamp}</span>
                <strong class="chron-entry-title">${e.title}</strong>
              </div>
              <div class="chron-entry-text">${e.text}</div>
            </div>
          </div>`).join(``)}
      </div>`}return`
    <section class="hud-drawer drawer-${t} ${r?`enter-anim`:``}" aria-label="${E}">
      <header class="sheet-head drawer-sheet-head">
        <div class="sheet-handle" aria-hidden="true"></div>
        <div class="drawer-head">
          <div class="drawer-title-wrap">
            <span class="drawer-title-ico">${I(D,{size:17})}</span>
            <span class="drawer-title">${E}</span>
            ${O}
          </div>
          <button class="insp-close" data-action="close-drawer" title="关闭抽屉" aria-label="关闭抽屉">${I(`close`,{size:15})}</button>
        </div>
        ${k}
      </header>
      <div class="sheet-body drawer-body">
        ${A}
      </div>
    </section>`}function lo({state:e}={}){if(!e||!e.activeModal)return``;let{kind:t,payload:n={}}=e.activeModal;if(t===`event`){let t=d[n.eventId];if(!t)return``;let r=function(e){let t=String(e||`队部干部`),n=t.match(/^([^（(]+)(?:[（(]([^）)]+)[）)])?/),r=(n&&n[1]?n[1]:t).trim(),i=(n&&n[2]?n[2]:``).trim(),a=`strong`;return/农技|育种|专家/.test(i)?a=`tech`:/老把式|饲养|长者/.test(i)?a=`elder`:/半劳力/.test(i)&&(a=`half`),{name:r,role:i,tier:a,surname:r.slice(0,1)||`队`}}(t.speaker),i=Array.isArray(e.villagers)&&e.villagers.find(e=>e.name===r.name)||ua(r)||r;return`
      <div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="${t.title}">
        <div class="modal-sheet modal-event">
          <header class="modal-masthead">
            <div class="masthead-top">
              <span class="masthead-org">${I(`dispatch-bell`,{size:15})}<span>红星生产大队 · 农事通报</span></span>
              <span class="modal-type">${t.type}</span>
            </div>
            <div class="masthead-rule" aria-hidden="true"></div>
            <h2 class="modal-title">${t.title}</h2>
          </header>
          <div class="modal-scroll">
            <div class="speaker-strip">
              <div class="v-portrait-wrap speaker-portrait-wrap tier-${r.tier}">
                ${B(i,{size:46,className:`speaker-portrait-svg`})}
                <span class="v-tier-badge tier-${r.tier}">${I(io(r.tier),{size:10})}</span>
              </div>
              <div class="speaker-meta">
                <span class="speaker-k">${I(`speaker-badge`,{size:12})}汇报人</span>
                <div class="speaker-name-row">
                  <strong class="speaker-name">${r.name}</strong>
                  ${r.role?`<span class="v-role-tag tier-${r.tier}">${r.role}</span>`:``}
                </div>
              </div>
            </div>

            <div class="modal-body">${t.desc}</div>

            <div class="choice-list">
              ${t.choices.map(e=>{let t=function(e,t){let n=String(e||``),r=n.match(/^分支\s*([A-Z])\s*[：:]\s*(.+)$/);return r?{letter:r[1],headline:r[2].trim()}:{letter:String(t||`A`),headline:n}}(e.label,e.id),n=function(e){let t=String(e||``),n=[],r=new Set,i=(e,t)=>{let i=`${e}:${t}`;r.has(i)||n.length>=4||(r.add(i),n.push({tone:e,label:t}))},a=/(墒情|蓄墒|工分|声望|体力|口粮|农家肥|士气|地力|生长进度)\s*([+-]\d+%?)/g,o;for(;(o=a.exec(t))!==null;){let e=o[1]===`蓄墒`?`墒情`:o[1]===`生长进度`?`长势`:o[1],t=o[2];i(t.startsWith(`+`)?`pos`:`neg`,`${e}${t}`)}let s=t.match(/推进\s*(\d+%)\s*(?:工程)?进度/);s&&i(`pos`,`工程+${s[1]}`);let c=t.match(/获得\s*(\d+)\s*工分/);c&&i(`pos`,`工分+${c[1]}`);let l=t.match(/(?:应急补贴|补贴)\s*(\d+)\s*斤/);l&&i(`pos`,`口粮+${l[1]}斤`),/免除全部冻害|免冻害/.test(t)&&i(`pos`,`免冻害`),/零粮损/.test(t)&&i(`pos`,`零粮损`);let u=t.match(/(?:消耗(?:集体)?口粮|口粮消耗|口粮受损|损失口粮)\s*(\d+)\s*斤/);u&&i(`neg`,`口粮-${u[1]}斤`);let d=t.match(/消耗(?:农家肥)?\s*(\d+)\s*份/);d&&i(`neg`,`农家肥-${d[1]}份`);let f=t.match(/倒退\s*(\d+%)/);return f&&i(`neg`,`长势-${f[1]}`),/自留地.*暂缓/.test(t)&&i(`neg`,`自留地暂缓`),/显露\s*D1|山地层叠梯田|梯田.*解锁/.test(t)&&i(`info`,`解锁梯田蓝图`),/不耗(?:社员)?体力|不消耗口粮和体力/.test(t)&&i(`info`,`不耗体力`),/不耗农家肥/.test(t)&&i(`info`,`不耗农家肥`),/若.*农家肥/.test(t)&&i(`info`,`视农家肥存量`),/若\s*A2\s*粮仓|粮仓/.test(t)&&i(`info`,`视防潮粮仓/科技`),n}(e.hint);return`
                  <button class="choice-btn" data-action="resolve" data-choice="${e.id}">
                    <span class="choice-head">
                      <span class="choice-seal">${t.letter}</span>
                      <strong class="choice-headline">${t.headline}</strong>
                    </span>
                    ${n.length?`
                      <span class="choice-chips">
                        ${n.map(e=>`<span class="effect-chip ${e.tone} tabular">${e.label}</span>`).join(``)}
                      </span>`:``}
                    <span class="choice-hint">${e.hint}</span>
                  </button>`}).join(``)}
            </div>
          </div>
        </div>
      </div>`}return t===`settlement`?`
      <div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="季度工分结算">
        <div class="modal-sheet modal-settlement ${n.wonRedFlag?`has-redflag`:``}">
          <header class="modal-masthead">
            <div class="masthead-top">
              <span class="masthead-org">${I(`abacus`,{size:15})}<span>公社季度核算榜</span></span>
              <span class="modal-type tabular">${n.year}年 · ${n.termName}</span>
            </div>
            <div class="masthead-rule" aria-hidden="true"></div>
            <h2 class="modal-title">${n.wonRedFlag?`喜获「流动红旗」· 按工分粮！`:`生产大队季度工分盘点`}</h2>
          </header>
          <div class="modal-scroll">
            ${n.wonRedFlag?`
              <div class="modal-honor-ribbon">
                <span class="honor-flag-ico">${I(`red-flag`,{size:20})}</span>
                <span>全队口粮稳固、全员健康，公社特授「流动红旗」一面！</span>
              </div>`:``}
            <div class="modal-kpi-grid">
              <div class="kpi-cell">
                <span class="kpi-k">${I(`grain`,{size:12})}本季收获</span>
                <span class="kpi-v tabular">${n.seasonHarvested} 斤</span>
              </div>
              <div class="kpi-cell">
                <span class="kpi-k">${I(`granary`,{size:12})}当前存粮</span>
                <span class="kpi-v tabular">${n.currentGrain} 斤</span>
              </div>
              <div class="kpi-cell">
                <span class="kpi-k">${I(`workpoints`,{size:12})}本季工分</span>
                <span class="kpi-v tabular">${n.seasonWorkpoints} 分</span>
              </div>
              <div class="kpi-cell">
                <span class="kpi-k">${I(`abacus`,{size:12})}每10分折粮</span>
                <span class="kpi-v tabular">${n.workpointValue} 斤</span>
              </div>
            </div>
            <div class="modal-body">
              ${n.wonRedFlag?`全队口粮稳固且全员健康，公社授予「流动红旗」一面！`:`账本已核清，下季稳住口粮与社员体力，力争流动红旗！`}
            </div>
            <button class="btn-primary modal-cta" data-action="resolve" data-choice="ok">合上账本，继续生产</button>
          </div>
        </div>
      </div>`:t===`rescue`?`
      <div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="返销粮紧急调拨">
        <div class="modal-sheet modal-rescue">
          <header class="modal-masthead">
            <div class="masthead-top">
              <span class="masthead-org">${I(`relief-sack`,{size:15})}<span>紧急救荒调令</span></span>
              <span class="modal-type urgent">软失败兜底</span>
            </div>
            <div class="masthead-rule" aria-hidden="true"></div>
            <h2 class="modal-title">上级紧急调拨「返销粮」</h2>
          </header>
          <div class="modal-scroll">
            <div class="rescue-callout">
              <div class="rescue-callout-main">
                <span class="rescue-ico">${I(`relief-sack`,{size:22})}</span>
                <div>
                  <div class="rescue-k">公社急调救荒口粮</div>
                  <div class="rescue-v tabular">+${n.grainAdded} 斤返销粮</div>
                </div>
              </div>
              <div class="rescue-tags tabular">
                <span class="effect-chip neg">声望 -${n.reputationLost}</span>
                <span class="effect-chip neg">次年口粮指标 +15%</span>
              </div>
            </div>
            <div class="modal-body">
              粮仓告罄！公社紧急调拨 <strong>+${n.grainAdded} 斤返销粮</strong> 渡过难关。声望 -${n.reputationLost}，次年口粮指标上浮 15%。
            </div>
            <button class="btn-primary modal-cta" data-action="resolve" data-choice="ok">领粮救荒，重整旗鼓</button>
          </div>
        </div>
      </div>`:t===`victory`?`
      <div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="阶段跃迁纪念状">
        <div class="modal-sheet modal-victory">
          <header class="modal-masthead">
            <div class="masthead-top">
              <span class="masthead-org">${I(`milestone`,{size:15})}<span>时代跃迁纪念状</span></span>
              <span class="modal-type gold tabular">1978–1979</span>
            </div>
            <div class="masthead-rule" aria-hidden="true"></div>
            <h2 class="modal-title">按下红手印 · 迈向联产承包新时代！</h2>
          </header>
          <div class="modal-scroll">
            <div class="victory-emblem-bar">
              <div class="victory-seal">${I(`red-handprint`,{size:30})}</div>
              <div class="victory-emblem-txt">
                <strong>青禾村第一阶段圆满达成</strong>
                <span>十余载战天斗地，终于迎来丰衣足食的新篇章</span>
              </div>
            </div>
            <div class="modal-kpi-grid">
              <div class="kpi-cell">
                <span class="kpi-k">历时年份</span>
                <span class="kpi-v tabular">${n.yearsSpent} 年</span>
              </div>
              <div class="kpi-cell">
                <span class="kpi-k">${I(`grain`,{size:12})}集体存粮</span>
                <span class="kpi-v tabular">${n.grain} 斤</span>
              </div>
              <div class="kpi-cell">
                <span class="kpi-k">${I(`red-flag`,{size:12})}流动红旗</span>
                <span class="kpi-v tabular">${n.redFlags} 面</span>
              </div>
              <div class="kpi-cell">
                <span class="kpi-k">${I(`crop-hybrid_rice`,{size:12})}杂交稻丰收</span>
                <span class="kpi-v tabular">${n.hybridRiceHarvested} 季</span>
              </div>
            </div>
            <div class="modal-body">
              第一阶段全部里程碑圆满达成！你可以继续在 3D 青禾村体验建筑升级与室内互动。
            </div>
            <div class="modal-cta-row">
              <button class="btn-primary modal-cta" data-action="resolve" data-choice="ok">继续留在 3D 青禾村</button>
              <button class="modal-cta-sec" data-action="reset">重新开局（1965）</button>
            </div>
          </div>
        </div>
      </div>`:``}var uo=new WeakMap,es=null,ts=null,ns=null;function rs(){return typeof document>`u`?null:document.getElementById(`fx-layer`)||document.body}function is(){return typeof window<`u`&&typeof window.matchMedia==`function`&&window.matchMedia(`(prefers-reduced-motion: reduce)`).matches}function as(e,t){return String(e||``).trim().replace(/[^a-z0-9_-]/gi,``)||t}function os(e,t){let n=e&&document.querySelector(e)||t;if(!n||!n.isConnected)return null;let r=uo.get(n);r&&clearTimeout(r),n.classList.remove(`fx-target-glow`),n.offsetWidth,n.classList.add(`fx-target-glow`);let i=setTimeout(()=>{n.classList.remove(`fx-target-glow`),uo.get(n)===i&&uo.delete(n)},320);return uo.set(n,i),n}function ss({fromX:e,fromY:t,targetSelector:n,count:r=6,kind:i=`grain`,onArrive:a}={}){let o=n?document.querySelector(n):null;if(!o||is()){a?.();return}let s=o.getBoundingClientRect();if(s.width===0&&s.height===0){a?.();return}let c=rs();if(!c){a?.();return}let l=c===document.body?{left:0,top:0}:c.getBoundingClientRect(),u=Number.isFinite(e)?e:window.innerWidth*.5,d=Number.isFinite(t)?t:window.innerHeight*.45,f=u-l.left,p=d-l.top,m=s.left+s.width*.5-l.left,h=s.top+s.height*.5-l.top,g=Math.min(10,Math.max(1,Math.round(Number(r)||1))),_=as(i,`grain`),v=m-f,y=h-p,b=Math.hypot(v,y),x=b>1?-y/b:0,S=b>1?v/b:-1,C=Math.min(58,Math.max(20,b*.17)),w=Math.min(54,Math.max(18,b*.14)),T=[];for(let e=0;e<g;e++){let t=document.createElement(`span`);t.className=`fx-fly-token kind-${_}`,t.setAttribute(`aria-hidden`,`true`);let n=e/g*Math.PI*2+(Math.random()-.5)*.45,r=g===1?0:7+Math.random()*11,i=f+Math.cos(n)*r,a=p+Math.sin(n)*r,o=(g===1?.35:(e/(g-1)-.5)*2)*C+(Math.random()-.5)*14,s=(i+m)*.5+x*o,l=(a+h)*.5+S*o-w;t.style.opacity=`0`,t.style.transform=`translate3d(${i.toFixed(1)}px, ${a.toFixed(1)}px, 0) scale(0.55)`,c.appendChild(t),T.push({el:t,sx:i,sy:a,ctrlX:s,ctrlY:l,delay:e*36,done:!1})}let E=performance.now(),D=g,O=e=>{let t=e-E;for(let e=0;e<T.length;e++){let n=T[e];if(n.done)continue;let r=t-n.delay;if(r<0)continue;let i=Math.min(1,r/540);if(i>=1){n.done=!0,--D,n.el.parentNode&&n.el.parentNode.removeChild(n.el);continue}if(!n.el.isConnected)continue;let a=1-(1-i)**2.35,o=1-a,s=o*o*n.sx+2*o*a*n.ctrlX+a*a*m,c=o*o*n.sy+2*o*a*n.ctrlY+a*a*h,l=i<.25?.55+i/.25*.57:1.12-(i-.25)/.75*.44,u=i<.12?i/.12:i>.88?Math.max(.15,(1-i)/.12):1;n.el.style.opacity=u.toFixed(3),n.el.style.transform=`translate3d(${s.toFixed(1)}px, ${c.toFixed(1)}px, 0) scale(${l.toFixed(3)})`}if(D>0)requestAnimationFrame(O);else{let e=os(n,o);a?.(),e&&!e.isConnected&&n&&os(n,null)}};requestAnimationFrame(O)}function cs({label:e,sub:t=``,tone:n=`red`}={}){let r=String(e||``).trim();if(!r)return;let i=rs();if(!i)return;ts&&=(clearTimeout(ts),null),es&&=(clearTimeout(es),null);for(let e of i.querySelectorAll(`.fx-seal-overlay`))e.remove();let a=as(n,`red`),o=document.createElement(`div`);o.className=`fx-seal-overlay tone-${a}`,o.setAttribute(`aria-hidden`,`true`);let s=document.createElement(`div`);s.className=`fx-seal-ring`;let c=document.createElement(`div`);c.className=`fx-seal-box`;let l=document.createElement(`div`);l.className=`fx-seal-inner`;let u=document.createElement(`span`);u.className=`fx-seal-label`,u.textContent=r,l.appendChild(u);let d=String(t||``).trim();if(d){let e=document.createElement(`span`);e.className=`fx-seal-sub`,e.textContent=d,l.appendChild(e)}c.appendChild(l),o.appendChild(s),o.appendChild(c),i.appendChild(o);let f=is();ts=setTimeout(()=>{ts=null,o.isConnected&&o.classList.add(`is-fading`)},1150),es=setTimeout(()=>{es=null,o.parentNode&&o.parentNode.removeChild(o)},f?1160:1410)}function ls({year:e,termName:t,seasonKey:n=`spring`,keyNode:r=``,proverb:i=``}={}){let a=String(t||``).trim();if(!a)return;let o=rs();if(!o)return;ns&&=(clearTimeout(ns),null);for(let e of o.querySelectorAll(`.fx-term-banner`))e.remove();let s=function(e){let t=String(e||``).trim().toLowerCase();return t===`spring`||t===`春`?`spring`:t===`summer`||t===`夏`?`summer`:t===`autumn`||t===`fall`||t===`秋`?`autumn`:t===`winter`||t===`冬`?`winter`:`spring`}(n),c=document.createElement(`div`);c.className=`fx-term-banner season-${s}`,c.setAttribute(`aria-hidden`,`true`);let l=document.createElement(`span`);l.className=`fx-term-rule fx-term-rule-l`;let u=document.createElement(`div`);u.className=`fx-term-content`;let d=document.createElement(`div`);d.className=`fx-term-head`;let f=document.createElement(`span`);f.className=`fx-term-title`,f.textContent=e!=null&&String(e).trim()!==``?`${e}年 · ${a}`:a,d.appendChild(f);let p=String(r||``).trim();if(p){let e=document.createElement(`span`);e.className=`fx-term-seal`,e.textContent=p,d.appendChild(e)}u.appendChild(d);let m=String(i||``).trim();if(m){let e=document.createElement(`div`);e.className=`fx-term-proverb`,e.textContent=m,u.appendChild(e)}let h=document.createElement(`span`);h.className=`fx-term-rule fx-term-rule-r`,c.appendChild(l),c.appendChild(u),c.appendChild(h),o.appendChild(c),ns=setTimeout(()=>{ns=null,c.parentNode&&c.parentNode.removeChild(c)},1580)}function us(e,t){if(!e||typeof e.addEventListener!=`function`)return()=>{};let n=`.inspector-card, .hud-drawer`,r=null,i=null,a=()=>{i&&=(clearTimeout(i),null)},o=e=>{e&&(e.classList.remove(`is-swiping`),e.style.transform=``,e.style.transition=``,e.style.opacity=``,e.style.willChange=``,delete e.dataset.fxDismissing)},s=(e,t)=>{for(let n=0;n<e.length;n++)if(e[n].identifier===t)return e[n];return null},c=t=>{if(!(typeof window<`u`&&window.innerWidth<=768&&window.innerHeight>=window.innerWidth)||!t.touches||t.touches.length!==1)return;let i=t.target instanceof Element?t.target:null;if(!i)return;let a=i.closest(n);if(!a||!e.contains(a)||a.dataset.fxDismissing===`1`)return;let o=!!i.closest(`.sheet-head, .sheet-handle`),s=i.closest(`.sheet-body`);if(!o&&(!s||s.scrollTop>0))return;let c=t.touches[0],l=performance.now();r={touchId:c.identifier,sheet:a,fromHead:o,sheetBody:s,startX:c.clientX,startY:c.clientY,startTime:l,lastY:c.clientY,lastTime:l,velocity:0,dy:0,mode:`pending`}},l=t=>{if(!r)return;if(!t.touches||t.touches.length!==1){r.mode===`swiping`&&o(r.sheet),r=null;return}let i=s(t.touches,r.touchId);if(!i)return;if(!r.sheet.isConnected){let t=e.querySelector(n);if(!t){r=null;return}r.sheet=t,r.mode===`swiping`&&t.classList.add(`is-swiping`)}let c=i.clientX-r.startX,l=i.clientY-r.startY;if(r.mode===`pending`){if(!r.fromHead&&r.sheetBody&&r.sheetBody.scrollTop>0){r.mode=`scrolling`;return}if(Math.abs(c)<6&&Math.abs(l)<6)return;if(l<=0||Math.abs(c)>l*1.15){r.mode=`scrolling`;return}r.mode=`swiping`,a(),r.sheet.style.transition=``,r.sheet.style.willChange=`transform`,r.sheet.classList.add(`is-swiping`)}if(r.mode!==`swiping`)return;let u=Math.max(0,l),d=performance.now(),f=d-r.lastTime;if(f>0){let e=(i.clientY-r.lastY)/f;r.velocity=r.velocity*.4+e*.6,r.lastY=i.clientY,r.lastTime=d}r.dy=u,r.sheet.style.transform=`translate3d(0, ${u.toFixed(1)}px, 0)`},u=s=>{if(!r)return;let c=r;if(r=null,c.mode!==`swiping`)return;let l=c.sheet.isConnected?c.sheet:e.querySelector(n);if(!l)return;let u=Math.max(1,performance.now()-c.startTime),d=c.dy/u,f=c.velocity<-.15?c.velocity:Math.max(c.velocity,d);if(!s&&(c.dy>68||f>.55)){if(is()){o(l),t?.();return}l.dataset.fxDismissing=`1`,l.classList.remove(`is-swiping`),l.style.transition=`transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease-out`,l.style.transform=`translate3d(0, 100%, 0)`,l.style.opacity=`0.25`,a(),i=setTimeout(()=>{i=null,o(l),t?.()},160)}else{if(l.classList.remove(`is-swiping`),is()){o(l);return}l.style.transition=`transform 220ms cubic-bezier(0.22, 1, 0.36, 1)`,l.style.transform=`translate3d(0, 0, 0)`,a(),i=setTimeout(()=>{i=null,o(l)},230)}},d=()=>u(!1),f=()=>u(!0);return e.addEventListener(`touchstart`,c,{passive:!0}),e.addEventListener(`touchmove`,l,{passive:!0}),e.addEventListener(`touchend`,d,{passive:!0}),e.addEventListener(`touchcancel`,f,{passive:!0}),()=>{a(),e.removeEventListener(`touchstart`,c),e.removeEventListener(`touchmove`,l),e.removeEventListener(`touchend`,d),e.removeEventListener(`touchcancel`,f)}}var Z=null;function ds(){return!!(Z&&Z.isConnected)}function Q(e){return String(e??``).replace(/[&<>"']/g,e=>({"&":`&amp;`,"<":`&lt;`,">":`&gt;`,'"':`&quot;`,"'":`&#39;`})[e])}var $=e=>Math.round(Number(e)||0).toLocaleString(`zh-CN`);function ec({report:e,pendingBonus:t={grain:0,workpoints:0},superviseCost:n=0,canSupervise:r=!1}={}){if(!e)return``;let i=Math.round((e.efficiency??.6)*100),a=Math.round(t.grain||0),o=Math.round(t.workpoints||0),s=a>0||o>0,c=e.fields&&e.fields.length?e.fields.map(e=>`
        <li class="ofl-row">
          <span class="ofl-row-name">${I(`wheat`,{size:13})}${Q(e.name)}<em>${Q((e.crops||[]).join(`、`))} · 收 ${e.times} 茬</em></span>
          <span class="ofl-row-val tabular">${$(e.keptGrain)} 斤<s>${$(e.grossGrain)}</s></span>
        </li>`).join(``):`<li class="ofl-empty">这段日子没有大田开镰（作物尚未成熟或冬闲停播）。</li>`,l=e.events&&e.events.length?e.events.map(e=>`
        <li class="ofl-event">
          <span class="ofl-event-stamp tabular">${Q(e.stamp)}</span>
          <strong>${Q(e.title)}</strong>
          <span class="ofl-event-choice">${Q(e.choice)}</span>
          ${e.text?`<span class="ofl-event-text">${Q(e.text)}</span>`:``}
        </li>`).join(``):`<li class="ofl-empty">风调雨顺，队里没出什么岔子。</li>`,u=[];return e.capped&&u.push(`离队超过 8 小时，只按 8 小时记工。`),e.truncated&&u.push(`账目太多，会计先记到这里，剩下的日子算作歇工。`),e.floorTopUp>0&&u.push(`口粮守住了 ${$(e.grainFloor)} 斤保底线，没让社员饿肚子。`),e.stoppedByVictory&&u.push(`期间迎来了时代转折，请队长亲自主持大会！`),`
    <div class="modal-backdrop ofl-backdrop" role="dialog" aria-modal="true" aria-label="出工日志">
      <div class="modal-sheet ofl-sheet">
        <header class="modal-masthead">
          <div class="masthead-top">
            <span class="masthead-org">${I(`tab-chronicle`,{size:15})}<span>红星三小队 · 出工日志</span></span>
            <span class="modal-type tabular">离队 ${Q(w(e.awayMs))}</span>
          </div>
          <div class="masthead-rule" aria-hidden="true"></div>
          <h2 class="modal-title">队长不在，社员照常出工</h2>
        </header>
        <div class="modal-scroll">
          <div class="modal-body ofl-lead">
            从 <strong>${Q(e.startStamp)}</strong> 到 <strong>${Q(e.endStamp)}</strong>，
            社员们自觉下地 <strong class="tabular">${$(e.simulatedDays)}</strong> 天，
            推进 <strong class="tabular">${$(e.termsAdvanced)}</strong> 个节气。
            没有队长盯着，干劲只有平日的 <strong class="tabular">${i}%</strong>。
          </div>

          <div class="modal-kpi-grid">
            <div class="kpi-cell">
              <span class="kpi-k">${I(`grain`,{size:12})}大田收成</span>
              <span class="kpi-v tabular">${$(e.keptGrain)} 斤</span>
            </div>
            <div class="kpi-cell">
              <span class="kpi-k">${I(`workpoints`,{size:12})}记工分</span>
              <span class="kpi-v tabular">${$(e.keptWorkpoints)} 分</span>
            </div>
            <div class="kpi-cell">
              <span class="kpi-k">${I(`granary`,{size:12})}口粮消耗</span>
              <span class="kpi-v tabular">${$(e.grainEaten)} 斤</span>
            </div>
            <div class="kpi-cell">
              <span class="kpi-k">${I(`season-spring`,{size:12})}推进节气</span>
              <span class="kpi-v tabular">${$(e.termsAdvanced)} 个</span>
            </div>
          </div>

          <section class="ofl-section">
            <h3 class="ofl-h">各田收成<small>实收 / <s>应收</s></small></h3>
            <ul class="ofl-list">${c}</ul>
          </section>

          <section class="ofl-section">
            <h3 class="ofl-h">期间大事<small>队委会按最稳妥的办法处理</small></h3>
            <ul class="ofl-list">${l}</ul>
          </section>

          ${u.length?`<div class="ofl-notes">${u.map(e=>`<p>${Q(e)}</p>`).join(``)}</div>`:``}

          ${s?`
            <div class="ofl-bonus">
              ${I(`dispatch-bell`,{size:16})}
              <span>松劲少收：口粮 <strong class="tabular">${$(a)}</strong> 斤、工分 <strong class="tabular">${$(o)}</strong> 分。队长亲自督工可补回。</span>
            </div>`:``}

          <div class="modal-cta-row">
            <button class="btn-primary modal-cta" data-offline-action="accept">收下</button>
            ${s?`
              <button class="modal-cta-sec ofl-supervise" data-offline-action="supervise" ${r?``:`disabled`}>
                队长亲自督工<span class="tabular">（花 ${$(n)} 工分）</span>
              </button>`:``}
          </div>
          ${s&&!r?`<p class="ofl-hint">工分不够督工，先收下吧。</p>`:``}
        </div>
      </div>
    </div>`}function tc(e={}){typeof document<`u`&&e.report&&(nc(),Z=document.createElement(`div`),Z.className=`ofl-layer`,Z.innerHTML=ec(e),Z.addEventListener(`click`,t=>{let n=t.target.closest(`[data-offline-action]`);if(!n||n.disabled)return;t.stopPropagation();let r=n.dataset.offlineAction,i=typeof e.onChoose==`function`?e.onChoose(r):null;i&&i.ok===!1||nc()}),(document.getElementById(`hud-root`)||document.body).appendChild(Z))}function nc(){Z&&Z.remove(),Z=null}export{rr as A,ia as C,ei as D,ur as E,r as F,at as I,e as L,ir as M,t as N,sr as O,n as P,oa as S,cr as T,ui as _,cs as a,li as b,co as c,eo as d,ci as f,ra as g,aa as h,ss as i,ar as j,tr as k,so as l,ea as m,tc as n,ls as o,na as p,us as r,oo as s,ds as t,lo as u,ta as v,si as w,sa as x,di as y};