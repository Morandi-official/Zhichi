// Rebuild from a detached, inert template. No source nodes, style sheets or classes go live.
const allowed = new Set(('abbr b bdi blockquote br caption cite code col colgroup dd del div dl dt em h1 h2 h3 h4 h5 h6 hr i ins kbd li mark ol p pre q s samp small span strike strong sub sup table tbody td tfoot th thead tr u ul var wbr').split(' '));
const removed = new Set(('script style meta base link title noscript template object embed iframe frame frameset img picture video audio source track canvas svg math applet input textarea select button option').split(' '));
const typeStyle = ['font-family','font-size','font-weight','font-style','font-variant-caps','color','background-color',
  'text-align','text-decoration-line','text-decoration-color','text-decoration-style','vertical-align','white-space','list-style-type',
  'line-height','letter-spacing','text-indent','word-spacing','border-collapse','border-spacing','tab-size'];
const sides=['top','right','bottom','left'];
const boxStyle=sides.flatMap(s=>['padding-'+s,'margin-'+s,'border-'+s+'-color','border-'+s+'-style','border-'+s+'-width']);
function transferStyles(to, source) {
  if (!source?.length) return;
  for (const key of [...typeStyle,...boxStyle]) {
    const val=source.getPropertyValue(key).trim();
    if (!val || val.length>240 || /[{};<>\\]|(?:url|var|env|attr|expression|image|paint)\s*\(/i.test(val)) continue;
    if (key==='font-family') {
      if (!/^[\p{L}\p{N} _.,'"-]+$/u.test(val)) continue;
    } else if (key.endsWith('color')) {
      if (!/^(?:#[\da-f]{3,8}|[a-z]+|(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([a-z\d., /%+-]+\))$/i.test(val)) continue;
    } else if (/^(?:font-size|line-height|letter-spacing|word-spacing|text-indent|vertical-align|tab-size|margin-|padding-)|-width$/.test(key)) {
      const match=val.match(/^(-?[\d.]+)(px|pt|%|em|rem)?$/i);
      if (match) {
        const n=Number(match[1]), unit=match[2]||'';
        const relative=/em$/.test(unit);
        if (!Number.isFinite(n) || n < (key==='text-indent' ? -70 : 0) || n>(unit==='%'?400:relative?5:unit?120:16)) continue;
        if (key==='font-size' && (relative || unit==='%')) {
          to.style.setProperty(key,Math.max(8,Math.min(96,Math.round(15*n/(unit==='%'?100:1))))+'px');
          continue;
        }
      } else if (!/^[a-z-]+$/i.test(val)) continue;
    } else if (!/^[a-z\d .%-]+$/i.test(val)) continue;
    to.style.setProperty(key,val);
  }
}
export function cleanHTML(raw) {
  if (raw.length>4194304) throw Error('原文格式过大');
  const input=document.createElement('template');
  input.innerHTML=raw;
  const source=input.content, out=document.createElement('div');
  const rules=new Map();
  // WPS and Excel often store cell formatting as .xl65, .xl66, etc.
  for (const element of source.querySelectorAll('style')) {
    if (rules.size>=512 || element.textContent.length>150000) break;
    try {
      const sheet=new CSSStyleSheet();
      sheet.replaceSync(element.textContent.replace(/<!--|-->/g,''));
      for (const rule of sheet.cssRules) {
        if (!rule.selectorText || rules.size>=512) continue;
        for (const key of rule.selectorText.split(',')) {
          const id=key.trim();
          if (/^(?:[a-z][\w-]*)?(?:\.[\w-]+)?$/i.test(id) && id && id.length<80) rules.set(id,rule.style);
        }
      }
    } catch {}
  }
  let budget=18000;
  function visit(src,parent,depth) {
    if (--budget<0 || depth>60) throw Error('原文结构过于复杂');
    if (src.nodeType===3) { parent.append(document.createTextNode(src.data)); return; }
    if (src.nodeType!==1 || src.namespaceURI!=='http://www.w3.org/1999/xhtml') return;
    const tag=src.localName;
    if (removed.has(tag)) return;
    let dest=parent;
    if (allowed.has(tag) || tag==='font' || tag==='center' || tag==='section' || tag==='article') {
      dest=document.createElement(tag==='font'?'span':['center','section','article'].includes(tag)?'div':tag);
      if (tag==='center') dest.style.textAlign='center';
      if (tag==='font') {
        const attrs=document.createElement('span').style;
        attrs.color=src.getAttribute('color')||'';
        attrs.fontFamily=src.getAttribute('face')||'';
        const size=[0,10,13,16,18,24,32,48][Number(src.getAttribute('size'))];
        if (size) attrs.fontSize=size+'px';
        transferStyles(dest,attrs);
      }
      if (tag==='th'||tag==='td') for (const name of ['rowspan','colspan']) {
        const value=Number(src.getAttribute(name));
        if (Number.isSafeInteger(value) && value>1 && value<=250) dest.setAttribute(name,String(value));
      }
      if (tag==='ol') {
        if (/^-?\d{1,6}$/.test(src.getAttribute('start')||'')) dest.start=Number(src.getAttribute('start'));
        if (/^[iIaA1]$/.test(src.type)) dest.type=src.type;
      }
      if (/^(?:ltr|rtl|auto)$/.test(src.dir)) dest.dir=src.dir;
      const align=src.getAttribute('align')||'';
      if (/^(left|center|right|justify)$/i.test(align)) dest.style.textAlign=align;
      if (src.hasAttribute('bgcolor')) {
        const attrs=document.createElement('span').style;
        attrs.backgroundColor=src.getAttribute('bgcolor');
        transferStyles(dest,attrs);
      }
      if (rules.size) {
        transferStyles(dest,rules.get(tag));
        for (const name of Array.from(src.classList).slice(0,8)) {
          transferStyles(dest,rules.get('.'+name));
          transferStyles(dest,rules.get(tag+'.'+name));
        }
      }
      transferStyles(dest,src.style);
      if (['table','col','th','td'].includes(tag)) {
        const width=src.style.width || src.getAttribute('width') || '';
        const m=width.match(/^([\d.]+)(px|pt|%)?$/);
        if (m && Number(m[1])<= (m[2]==='%'?100:1800)) dest.style.width=m[1]+(m[2]||'px');
      }
      parent.append(dest);
    }
    for (const child of src.childNodes) visit(child,dest,depth+1);
  }
  for (const node of source.childNodes) visit(node,out,0);
  return out;
}
