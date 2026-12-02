/**
 * Shrink-to-fit for the TV board.
 *
 * The board is designed at fixed sizes (menu-board.module.css: names and
 * prices 47px, detail text 34px at 1080p, all through one unit, --u). Drinks
 * are added from /admin/menu, and the board cannot scroll, so a longer menu
 * would run off the bottom. When it would, this lowers --fit, which scales
 * EVERY type size and vertical spacing on the board together -- one
 * board-wide step, never per column -- to the largest value at which
 * everything fits. It never raises --fit above 1: the designed sizes are the
 * ceiling. The QR code and the safe margins are not scaled.
 *
 * NO FLASH, NO JUMP. This runs as an inline script, the first child of the
 * board, so it executes while the page is still being parsed -- before
 * anything is painted and long before React hydrates. It hides the board
 * (data-fit="pending" -> visibility: hidden), waits for the whole board to
 * be parsed and the web fonts to load (sizes measured with fallback fonts
 * would be wrong), searches for the fit while the board is still hidden, and
 * only then shows it, already at its final size. The 5-minute refresh is a
 * full reload, so every load goes through the same path.
 *
 * Fails open: if the fonts never report loaded, it fits anyway after
 * FONT_TIMEOUT_MS and refits once if they arrive later; if anything throws,
 * the board is shown at the designed sizes. A board must never stay hidden.
 *
 * "Fits" uses the same test as OverflowGuard: every element in every column
 * ends on or above the board's content floor (and inside its right edge).
 * The guard waits for this script's 'board-fitted' event before measuring.
 */

/** Below this the board is unreadable anyway; the guard reports what still overflows. */
export const MIN_FIT = 0.4
const FONT_TIMEOUT_MS = 2500

/**
 * The rotating screens (Shows, Every Week; see BoardRotation.tsx) are fitted
 * by the SAME code: this script also publishes it as
 * window.__boardFitNow(screen), a synchronous fit of any element laid out
 * like the board (its own --fit, padding and [data-board-column]s). The
 * rotation calls it on a screen while that screen is still invisible.
 */
export const BOARD_FIT_SCRIPT = `(function(){
var MIN=${MIN_FIT};
function overflow(board){
var bb=board.getBoundingClientRect(),cs=getComputedStyle(board);
var floor=bb.bottom-(parseFloat(cs.paddingBottom)||0),right=bb.right-(parseFloat(cs.paddingRight)||0);
var worst=-1e9,cols=board.querySelectorAll('[data-board-column]');
for(var i=0;i<cols.length;i++){var els=cols[i].getElementsByTagName('*');
for(var j=0;j<els.length;j++){var r=els[j].getBoundingClientRect();
if(r.bottom-floor>worst)worst=r.bottom-floor;if(r.right-right>worst)worst=r.right-right;}}
return worst;}
function fitNow(board){
var f=1;
function fits(x){board.style.setProperty('--fit',String(x));return overflow(board)<=1;}
try{
if(!fits(1)){var lo=MIN,hi=1;
for(var k=0;k<8;k++){var mid=(lo+hi)/2;if(fits(mid))lo=mid;else hi=mid;}
f=Math.floor(lo*100)/100;board.style.setProperty('--fit',String(f));}
}catch(e){f=1;board.style.setProperty('--fit','1');}
board.setAttribute('data-fit',String(f));
return f;}
window.__boardFitNow=fitNow;
var board=document.currentScript&&document.currentScript.parentElement;
if(!board)return;
board.setAttribute('data-fit','pending');
var fitted=false,usedFonts=false;
function fit(){
fitNow(board);
fitted=true;
try{window.dispatchEvent(new Event('board-fitted'));}catch(e){}
}
function whenParsed(cb){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',cb);else cb();}
whenParsed(function(){
var fonts=document.fonts&&document.fonts.ready;
var timer=setTimeout(function(){if(!fitted)fit();},${FONT_TIMEOUT_MS});
if(fonts){fonts.then(function(){
if(!fitted){clearTimeout(timer);usedFonts=true;fit();}
else if(!usedFonts){usedFonts=true;fit();}
},function(){if(!fitted)fit();});}
else{clearTimeout(timer);fit();}
});
})();`
