'use strict';
/* v146: probeCodec reports format, never determines actual WebView playback. */
const fs=require('fs'),assert=require('assert'),path=require('path');
const ui=fs.readFileSync(path.join(__dirname,'../www/av-ui.js'),'utf8');
const play=ui.slice(ui.indexOf('function playCurrent(keepPaused) {'),ui.indexOf('function showCodecBlocked(',ui.indexOf('function playCurrent(keepPaused) {')));
assert(play.length>1000);
assert(/videoEl\.src = wantSrc;[\s\S]*?videoEl\.load\(\)/.test(play));
assert(/probeCodec\(f\)\.then/.test(play));
assert(/CODEC-PROBE/.test(play));
assert(!/CODEC-BLOCK|playCurrent skip blocked|showCodecBlocked\(f, info\)|S\.codecBlocked = true/.test(play));
assert(!/S\.codec\[f\.name\]\.decodable === false/.test(play));
assert(/videoEl\.addEventListener\('error'/.test(ui));
assert(!/10bit（yuv420p10le、High 10）一律解不了/.test(ui));
console.log('v146 codec probe informational, real video error remains: PASS');
