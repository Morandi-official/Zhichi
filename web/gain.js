// Store slider positions, map once at the local output. Unit slope where
// the two curves join keeps high settings intact and quiet sounds adjustable.
export function playbackGain(value){
 const x=Number.isFinite(value)?Math.max(0,Math.min(1,value)):0;
 return x<.5?x*(2*x)*(2-2*x):x
}
