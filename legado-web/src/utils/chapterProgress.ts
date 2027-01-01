/** Offsets are supplied by the server in the Android reader's UTF-16 body space. */
export const paragraphAtPosition = (
  paragraphs: ReadonlyArray<{ start: number; endExclusive: number }>,
  position: number,
): number => {
  if (paragraphs.length === 0) return -1
  const index = paragraphs.findIndex(paragraph => paragraph.endExclusive > position)
  return index < 0 ? paragraphs.length - 1 : index
}

/** Preserve offsets inside a long paragraph when switching between modes.
 * A chapter can consist of a single unbroken paragraph. Offsets are UTF-16
 * indices into a plain text node, never indices into serialized markup. */
function character(text:Text, i:number){
  const range=document.createRange()
  range.setStart(text,i)
  range.setEnd(text,i+1)
  return range.getBoundingClientRect()
}

export function scrollToOffset(row:Element,position:number){
  const start=Number(row.getAttribute('data-chapterpos'))
  const offset=position-start
  const node=row.querySelector('.paragraph-text')?.firstChild
  if(!(node instanceof Text)||offset<=0||offset>=node.length)return false
  const rect=character(node,offset)
  if(!rect.height)return false
  window.scrollBy({top:rect.top-4,behavior:'instant'})
  return true
}

export function offsetInView(row:Element,current:number){
  const start=Number(row.getAttribute('data-chapterpos'))
  const node=row.querySelector('.paragraph-text')?.firstChild
  if(!(node instanceof Text)||!node.length)return start
  // Keep the precise saved position while its own line remains at the top.
  const i=current-start
  if(i>=0&&i<node.length){
    const r=character(node,i)
    if(r.top<=24&&r.bottom>1)return current
  }
  if(row.getBoundingClientRect().top>=0)return start
  let lo=0,hi=node.length-1
  while(lo<hi){
    const mid=(lo+hi)>>>1
    if(character(node,mid).bottom<=1)lo=mid+1
    else hi=mid
  }
  return start+lo
}
