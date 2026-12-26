// Snapshot only. The native reader does not acquire a microphone, player or audio focus.
// The system percentage is the route's current volume index, not a sound pressure level.
export function btLevels(bridge){
 let text;
 try{text=bridge?.btAudioLevels?.()}catch{return {}}
 if(typeof text!=='string'||!/^\d{1,3},(-1|\d{1,3}),(-1|[0-2])$/.test(text))return {};
 const [app,system,effect]=text.split(',').map(Number);
 if(app>100||system>100)return {};
 return {bAppVol:app,...system>=0&&{bSysVol:system},...effect>=0&&{bLift:effect}}
}
export function btLimitHint(bridge){
 const system=btLevels(bridge).bSysVol;
 return system<100?'视频已满，系统媒体 '+system+'% · 按音量＋调高':''
}
