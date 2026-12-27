// All launch URLs open the same 2,500-level recovery board.
import('./gallery.js').then(m=>m.boot()).catch(error=>{
 console.error(error);window.dispatchEvent(new Event('sand-error'))
});
