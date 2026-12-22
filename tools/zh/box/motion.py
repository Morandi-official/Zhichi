"""Display-only AVM1 pass for the supplied 2Play build, emitted as one DoAction.

The movie ticks at 50 Hz but CMain.ProcessFrames schedules simulation at 25 Hz.
Keep the timer and the entire State_RunWorld unmodified. Only a naturally empty
movie frame may show a short prediction. New code does not call World.Process,
World.Draw, input, collisions, weapon, spawn, HUD, ambience or animation ticks.
"""
from struct import pack

def op(code,body):
    return pack('<BH',code,len(body))+body

def push(value):
    if isinstance(value,bytes):
        return value
    if value is None:
        v=b'\x03'
    elif isinstance(value,int):
        v=b'\x07'+pack('<i',value)
    else:
        v=b'\0'+value.encode()+b'\0'
    return op(0x96,v)

def get(path):
    var,*keys=path.split('.')
    return push(var)+b'\x1c'+b''.join(push(k)+b'\x4e' for k in keys)

def assign(path,value):
    if '.' not in path:
        return push(path)+push(value)+b'\x3c'
    owner,key=path.rsplit('.',1)
    return get(owner)+push(key)+push(value)+b'\x4f'

def call(path,*args):
    owner,key=path.rsplit('.',1)
    return b''.join(push(x) for x in args[::-1])+push(len(args))+get(owner)+push(key)+b'\x52'

def fn(body,*params):
    header=b'\0'+pack('<H',len(params))+b''.join(p.encode()+b'\0' for p in params)
    return op(0x9b,header+pack('<H',len(body)))+body

def when(condition,body):
    return condition+b'\x12'+op(0x9d,pack('<h',len(body)))+body

def trace(prefix,value):
    return push('M:'+prefix)+value+b'\x21\x26'

def stop_if(predicate):
    return when(predicate,get('n')+b'\x3e')

def sample(ref,axis,scale):
    # Store only an observed step. Don't extrapolate a respawn or a teleport.
    x=ref+'._zs'+axis
    dest=ref+'._zd'+axis
    src=ref+('.mPosition.m'+axis.upper() if scale else '.mDrawPosition.'+axis)
    step=get(src)+get(x)+b'\x0b'
    if scale: step+=push(32)+b'\x0c'
    return (assign(dest,0)+
            when(call('Math.abs',step)+push(7)+b'\x48',
                 assign(dest,call('Math.round',step+push(2)+b'\x0d')))+
            assign(x,get(src)))

def predict(debug):
    # One shared, non-split battlefield only. Snapshot both completed
    # positions once per advanced world tick, even if this display callback
    # is already due to run more simulation. Never postpone a real tick.
    body=stop_if(get('w.mPaused'))+stop_if(get('w.mSplitScreen'))
    body+=stop_if(get('w._zt')+get('w.mTick')+b'\x49')
    body+=assign('w._zt',get('w.mTick'))
    body+=assign('a',get('w.mTrackPositions.0'))+assign('b',get('w.mTrackPositions.1'))
    for ref in ['a','b','w']:
        sample_xy=sample(ref,'x',ref!='w')+sample(ref,'y',ref!='w')
        body+=when(get(ref),sample_xy) if ref!='w' else sample_xy
    # Keep the original composite during camera shake, brightness changes
    # or transient score/message overlays. CHud.Draw advances their lifetime.
    body+=stop_if(get('n'))+stop_if(get('w.mShake.length'))+stop_if(get('w.mBrightness'))
    body+=stop_if(get('w.mHud.mScores.length'))+stop_if(get('w.mHud.mMessages.length'))
    if debug:
        for key in ['a._zdx','b._zdx','w.mTick','w.mDrawPosition.x','_global.World.CWorld.zPoint']:
            body+=trace(key+'=',get(key))
    body+=stop_if(get('a._zdx')+get('a._zdy')+b'\x11'+get('b._zdx')+b'\x11'+get('b._zdy')+b'\x11\x12')
    # Only use the middle of the existing 40 ms interval. Avoid work
    # just before a due step. Back off on an overloaded renderer.
    body+=assign('time',b'\x34')
    body+=stop_if(get('time')+get('w._zuntil')+b'\x48')
    body+=assign('lag',get('time')+get('this.mTimeSlice')+b'\x0b')
    body+=stop_if(get('lag')+push(9)+b'\x48')+stop_if(push(30)+get('lag')+b'\x48')
    body+=assign('d',get('w.mDrawPosition'))+assign('map',get('w.bmDraw'))
    body+=assign('z',get('w.mZombie_AvgPosition'))+assign('count',get('w.mZombie_DrawCount'))
    body+=assign('zx',get('z.x'))+assign('zy',get('z.y'))
    # r keeps the original culling rectangle so the second pass cannot
    # mark any new objects as drawn. v is the projected floor/cover viewport.
    # Preserve the game's own layer order including scratch shot lines.
    body+=assign('r',get('map.rectangle'))+assign('v',get('map.rectangle'))
    for axis in 'xy':
        body+=assign('r.'+axis,get('d.'+axis))
        body+=assign('d.'+axis,get('d.'+axis)+get('w._zd'+axis)+b'\x0a')
        body+=assign('v.'+axis,get('d.'+axis))
    zero=get('_global.World.CWorld.zPoint')
    body+=call('map.copyPixels',get('w.bmFloor'),get('v'),zero,None,None,0)+b'\x17'
    body+=assign('w._zdraw',1)
    body+=assign('_global.DrawPrimitive.XSI.CDrawPrimitive_XSI.bmDraw',get('map'))
    body+=call('w.mMap.Draw',get('r'))+b'\x17'
    body+=assign('w._zdraw',0)
    body+=call('w.RenderMCToDraw',get('w.mcScratch'),get('map'))+b'\x17'
    body+=call('map.copyPixels',get('w.bmCover'),get('v'),zero,None,None,1)+b'\x17'
    # Zombies count their draws for ambience. Restore both accumulators
    # so the extra paint cannot increase their audio or change its pan.
    body+=assign('z.x',get('zx'))+assign('z.y',get('zy'))+assign('w.mZombie_DrawCount',get('count'))
    for axis in 'xy': body+=assign('d.'+axis,get('r.'+axis))
    body+=when(push(9)+b'\x34'+get('time')+b'\x0b\x48',assign('w._zuntil',get('time')+push(1800)+b'\x0a'))
    if debug:body+=trace('mid=',get('w.mTick')+push('|')+b'\x21'+get('a._zdx')+b'\x21'+push('|')+b'\x21'+b'\x34'+get('time')+b'\x0b\x21')
    return body


def player_draw():
    # Temporarily offset the draw origin only. Keep the collision position intact.
    mid=assign('d',get('this.mWorld.mDrawPosition'))
    for axis in 'xy':
        mid+=assign(axis,get('d.'+axis))
        mid+=assign('d.'+axis,get(axis)+get('this._zd'+axis)+b'\x0b')
    mid+=call('this._zsDraw')+b'\x17'
    for axis in 'xy':
        mid+=assign('d.'+axis,get(axis))
    mid+=push(None)+b'\x3e'
    return when(get('this.mWorld._zdraw'),mid)+call('this._zsDraw')+b'\x3e'

def actions(debug=False):
    main='_global.CMain.prototype'
    player='_global.Thing.Creature.CThing_Creature_Player.prototype'
    # No debug trace or statistics in the shipped DoAction.
    code=b''
    if debug:
        for name in [main+'.ProcessFrames',player+'.Draw','_global.CMain._this']:
            code+=trace(name+'=',get(name))
    tick=assign('n',call('this._zsClock',get('fps')))+assign('w',get('this.mcWorld'))
    if debug:
        tick+=trace('n=',get('n')+push('|')+b'\x21'+get('w.mTick')+b'\x21'+push('|')+b'\x21'+get('this.fState')+get('this.State_Main')+b'\x49\x21')
    live=get('this.fState')+get('this.State_RunWorld')+b'\x49'
    tick+=when(live,predict(debug))
    code+=assign(player+'._zsDraw',get(player+'.Draw'))
    code+=assign(player+'.Draw',fn(player_draw()))
    tick+=get('n')+b'\x3e'
    code+=assign(main+'._zsClock',get(main+'.ProcessFrames'))
    code+=assign(main+'.ProcessFrames',fn(tick,'fps'))
    return code+b'\0'
