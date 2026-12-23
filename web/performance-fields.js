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
export function metric(k,v){
 const max=limits.get(k);
 return !!max&&Number.isFinite(v)&&v>=0&&v<=max&&(max>6||Number.isInteger(v))
}
