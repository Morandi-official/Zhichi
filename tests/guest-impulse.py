"""Verify actual Web Audio output on synthetic impulses, including game sharing."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from os import getenv
web=Path('web').resolve()
origin='http://127.0.0.1:47011/'
def route(r):
    if not r.request.url.startswith(origin):return r.abort()
    name=r.request.url[len(origin):]
    p=(web/name).resolve()
    if p==web:return r.fulfill(content_type='text/html',body='<!DOCTYPE html><title>QA</title>')
    if p.suffix!='.js' or not p.is_relative_to(web):return r.abort()
    r.fulfill(content_type='text/javascript',body=p.read_bytes())
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    p=b.new_page()
    p.route('**/*',route)
    p.goto(origin)
    result=p.evaluate("""async()=>{
      const {SoundDesk}=await import('./sound.js');
      const {Downlink}=await import('./games/flash/media.js');
      const desk=new SoundDesk();
      const peak=async(percent,duck,muted=false)=>{
        desk._ctx=null;desk._call=duck;desk._id='blade';desk.gameVolume(percent/100);
        const ctx=new OfflineAudioContext(1,4800,48000);
        desk._connect(ctx);
        // The offline context is suspended until startRendering. Only the
        // schedule gate needs a running-state facade. Buffer and nodes are real.
        const graph=desk.bus;
        const facade={currentTime:0,state:'running',createBuffer:ctx.createBuffer.bind(ctx),createBufferSource:ctx.createBufferSource.bind(ctx)};
        const receiver={fx:{mem:{mute:muted},audio:{...graph,ctx:facade}},voices:new Set(),playAt:0};
        const packet=new DataView(new ArrayBuffer(330));
        packet.setUint16(8,48000);packet.setInt16(10,16384,true);
        Downlink.prototype.sound.call(receiver,packet);
        const audio=await ctx.startRendering();
        return Math.max(...audio.getChannelData(0))
      };
      let maxError=0,previous=-1,values={};
      for(let n=0;n<=100;n++){
        const v=n/100,expected=.405*(v<.5?v*(2*v)*(2-2*v):v);
        const x=await peak(n,false),y=await peak(n,true);
        maxError=Math.max(maxError,Math.abs(expected-x),Math.abs(x-y));
        if(x<=previous||x>1||maxError>1e-6)throw Error('gain at '+n+' '+[expected,x,y]);
        previous=x;
        if([0,1,10,25,50,65,100].includes(n))values[n]=x;
      }
      if(await peak(100,true,true)!==0)throw Error('muted playback');
      return {maxError,values}
    }""")
    b.close()
    print('PASS Web Audio guest PCM 101 steps, call on/off, mute',result)
