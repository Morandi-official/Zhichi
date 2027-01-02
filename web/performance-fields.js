// No strings or arbitrary nested objects are accepted as measurements.
// 0 = unknown, 1 = preference only, 2 = verified hardware, 3 = software.
const limits=new Map();
function allow(names,max=60000){
 for(const name of names.split(' '))limits.set(name,max)
}
allow('cPath',2);allow('cTier',5);
allow('pressure cHot cLoad bStall eco',1);allow('detail bMode',3);
allow('span',15000);allow('cLost',1000);
allow('cTxHw cRxHw bHw gHw',3);
allow('cTxCodec cRxCodec bCodec gCodec',6);
allow('cTxW cTxH cRxW cRxH cCamW cCamH gW gH bW bH',8192);
allow('bTarget cCamFps cTxFps cRxFps cViewFps gDrawFps gSnapFps gTxFps gRxFps bFps',480);
allow('cTxKbps cRxKbps gKbps bKbps',200000);
allow('rtt cTxMs cRxMs cRtt cJitter cViewP95 cViewMax gAckMs gAckMax gEncodeMs gDecodeMs gGapMs bAck bAge bDraw bDrift');
allow('cCap60',1080);allow('cWantFps',60);allow('cIce',2);
allow('cGlass cGlass95 cJbuf cDispMs gInputMs gInputP95 gInputMax bBridge bAgeP95 bDrawP95 bAckP95 bDriftP95');
allow('gInputN',65535);allow('bMotionFps bCap',480);allow('bBinary',1);
// Paired player windows only. Deliberately omit media ids, URLs and decoder names.
export const playbackFields=['bSrcFps','bDropN','bSkipN','bBufferMs','bRunMs','bSource'];
export const volumeFields=['bAppVol','bSysVol','bLift'];
allow('bAppVol bSysVol',100);allow('bLift',2);
allow('bSrcFps',480);allow('bDropN bSkipN',65535);
allow('bBufferMs bRunMs',15000);allow('bSource',3);
// Firmware, network addresses and raw RTP records are intentionally absent.
export const rtcFields=['cJgoal','cJmin','cQMs','cLimit','cSrcFps','cNackN','cPliN','cFreezeN','cAJbuf','cRepair','cLens60','cWebMax'];
allow('cLens60',3);allow('cWebMax',480);
allow('cJgoal cJmin cQMs cAJbuf');
allow('cNackN cPliN cFreezeN',65535);
allow('cSrcFps',480);allow('cRepair',1);allow('cLimit',3);
export const raceFields=['gSnapGap','gLateN','gBurstN','gStopMs'];
allow('gSnapGap');allow('gStopMs',15000);allow('gLateN gBurstN',65535);
export const reserveFields=['gMainGap','gSkipN','gAltN','gHelpN','gOldN','gPingMax','gBusyMs'];
allow('gMainGap gPingMax gBusyMs');allow('gSkipN gAltN gHelpN gOldN',65535);
export const udpFields=['gUdpMode','gUdpN','gUdpWinN','gUdpGap','gUdpHelpN'];
allow('gUdpMode',4);allow('gUdpN gUdpWinN gUdpHelpN',65535);allow('gUdpGap');
export function metric(k,v){
 const max=limits.get(k);
 return !!max&&Number.isFinite(v)&&v>=0&&v<=max&&(max>6&&!volumeFields.includes(k)||Number.isInteger(v))
}
