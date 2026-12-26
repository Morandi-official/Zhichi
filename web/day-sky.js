// One palette per mood. The first colour is also used on the calendar.
export const weather=['晴天','多云','阴天','雾天','雪天','雨天','雷雨'];
const colors=[
 ['#ffce79','#799add','#ffaca2','#fff1ad','#8976b5','#534780'],
 ['#ace1da','#79bada','#ffe2bc','#fff0d4','#6e9aaa','#385e7b'],
 ['#c8cae8','#828db6','#e1d9e5','#dddcea','#8e91b1','#43466c'],
 ['#ebcdbd','#ad99ae','#ffdabc','#ffe9d0','#a88a93','#725772'],
 ['#d7e7ff','#819bd7','#cfebff','#fff','#93abd7','#526a99'],
 ['#74aaca','#426b95','#8fd2d5','#d7ecfb','#5e8cb1','#2f4c77'],
 ['#9887d3','#39396f','#cc97d8','#fff0ba','#6d609c','#353166']
];
const sun='M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4M17.4 12a5.4 5.4 0 1 1-10.8 0 5.4 5.4 0 0 1 10.8 0Z';
const cloud='M7.5 17.5h10A4.5 4.5 0 1 0 17 8.6 6 6 0 0 0 5.5 10a3.9 3.9 0 0 0 2 7.5Z';
const paths=[sun,'M2 10h2m5-8v2M3 4l2 2m0 6a5 5 0 0 1 9-4M9 20h10a3.6 3.6 0 0 0 0-7.2 5 5 0 0 0-9.8.5A3.4 3.4 0 0 0 9 20Z',cloud,
 'M2 12h20M7 12a5 5 0 1 1 10 0M12 2v1M4 5l1 1m15-1-1 1M4 16h12m3 0h2M7 20h11',
 'M12 1v22M8.7 3.3 12 6.4l3.3-3.1M8.7 20.7l3.3-3.1 3.3 3.1M2.5 6.5l19 11M3 10l4-1.1-.9-4.1m15 9.2-4 1.1.9 4.1M2.5 17.5l19-11M3 14l4 1.1-.9 4.1M21 10l-4-1.1.9-4.1',
 'M2.5 13a9.5 9.5 0 0 1 19 0c-3-2-5-2-9.5 0-4.5-2-6.5-2-9.5 0ZM12 13v6c0 3-5 3-5 0M12 4V2',
 'M13 1 4 14h7l-1 9L20 9h-8Z'];
export const tint=i=>colors[i][0];
export function symbol(i,size=22){
 return '<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[i]+'"/></svg>'
}
export function wash(e){
 const a=colors[e.sky],b=colors[e.end??e.sky];
 return 'linear-gradient(152deg,'+a[0]+','+b[2]+' 72%,'+b[0]+')'
}
// A small continuous landscape. No image loads or render loop while a call runs.
export function horizon(sky=0,completion=0){
 const [,top,mid,disk,hills,ridge]=colors[sky], high=sky===0||sky===1;
 const marks=Array.from({length:41},(_,i)=>{
  const x=17*i*i%457,y=13*i%173;
  return sky===4?'<circle fill="white" cx="'+x+'" cy="'+y+'" r="'+(.5+i%4/2)+'"/>':
    sky>=5?'<path d="M'+x+' '+y+'l-3 7" stroke="white"/>':''
 }).join('');
 return `<svg class="dy-panorama" width="480" height="1800" viewBox="0 -1536 480 1800" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
 <defs>
 <linearGradient id="dy-night" x2="0" y2="1"><stop stop-color="#16163c"/><stop offset=".63" stop-color="#414576"/><stop offset="1" stop-color="${top}"/></linearGradient>
 <linearGradient id="dy-sky" x2="0" y2="1"><stop stop-color="${top}"/><stop offset=".56" stop-color="${mid}"/><stop offset=".81" stop-color="${disk}"/><stop offset="1" stop-color="${mid}"/></linearGradient>
 <radialGradient id="dy-halo"><stop stop-color="${disk}"/><stop offset="1" stop-color="${disk}" stop-opacity="0"/></radialGradient>
 <linearGradient id="dy-veil"><stop stop-color="#31274c" stop-opacity=".64"/><stop offset=".86" stop-color="#31274c" stop-opacity="0"/></linearGradient>
 <linearGradient id="dy-water" x2="0" y2="1"><stop stop-color="${mid}"/><stop offset="1" stop-color="${ridge}"/></linearGradient>
 </defs>
 <path fill="url(#dy-night)" d="M0-1536h480V1H0Z"/>
 <g fill="white">${Array.from({length:106},(_,i)=>'<circle cx="'+((i*761+23)%479)+'" cy="-'+(27+i*i%1497)+'" r="'+(.45+i%3*.55)+'" opacity="'+(.18+i%4*.13)+'"/>').join('')}</g>
 <path fill="url(#dy-sky)" d="M0 0h480v264H0z"/>
 <g class="dy-orb" style="transform:translateY(${-completion*48}px);transition:transform .8s ease" opacity="${high?1:.63}">
 <circle fill="url(#dy-halo)" cx="362" cy="145" r="147"/><circle fill="${disk}" cx="362" cy="145" r="42"/>
 </g>
 <g fill="#fff" opacity="${high?.4:.64}">
 <path d="M214 115q34-7 38-4 3-7 17-5 17-21 33-2 11-4 22 5l15 2zM371 86q29-4 42-13 9-3 14 0 9-11 24-11 12-10 29-9v25z"/>
 <path d="M395 130q24-3 29-6 10-6 17-4 6-5 12-4 15-4 27-2v11zM80 82q57-11 88-6l25 2z"/>
 </g>
 ${high?'<g stroke="'+ridge+'" fill="none" stroke-width="1.6" stroke-linecap="round"><path d="M276 86q7-1 11 5 1-6 9-9m-34-7q5 1 6 5 2-5 7-6m28-4q6 0 7 4 3-6 7-6"/></g>':''}
 <g fill="${hills}"><path opacity=".35" d="M0 126l42-18 81 13 51 30 44 9 38-3 36 15 21 3 20-3 45 7 52-34 50-22v89H0Z"/>
 <path opacity=".72" d="M0 163l68-15 109 9 50 17 19-4 48 12 45 4 34-2 16-5 30-2 21-16 40-13v62H0z"/></g>
 <path fill="url(#dy-water)" d="M0 190h480v74H0z"/>
 <g fill="${disk}" opacity=".76"><path d="M311 190h105l-43 3 27 1-89 2 41-3zM324 199h61l-34 2 37 3-79 1 58-4zM352 210h34l-55 3zM302 217h93l-61 2 46 5-66-2 38-3zM344 233h28l-20 3z"/></g>
 <path fill="${ridge}" opacity=".8" d="M0 164q70-21 135 13l87 5 26 9 38 4H0zm480-12-25 9-12 11-10-1-23 15-21 5h91z"/>
 <path fill="${ridge}" d="M0 188q82-14 123 13l86 10 12 6 51 4-28 6 81 34 72-23 83-29v55H0z"/>
 ${Array.from({length:18},(_,i)=>'<path fill="'+ridge+'" transform="translate('+(489-i*5)+' '+(221+i*1.3)+') scale('+(.5+(i*37%10)*.1-i*.023)+')" d="M0-40-7-22h3l-6 12h4l-7 11h26L6-10h4L4-22h3z"/>').join('')}
 <g opacity=".6">${marks}</g><path fill="url(#dy-veil)" d="M0-1536h480V264H0z"/>
 </svg>`
}
