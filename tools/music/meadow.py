"""Six through-composed landscape miniatures. Only the CC0 players from
engine.py are sampled. Wind, birds and rain are synthesised at render time.

A row is a two-bar breath, not a repeating accompaniment loop. Each melody
has its own timing, shape and cadence. A letter selects a piano voicing.
Digits are scale degrees, with 8..e above the octave, '-' holds and '.' rests.
"""
from engine import S, Bus, T, filt, fade
import numpy as np
import math

# scale degrees, voiced from the bass up. A few unresolved 6ths and 9ths
# keep the treble free to suspend across a bar line.
colour = {
 'C':(-13,-9,-6,-4,2,5), 'G':(-9,-5,-2,2,6,9),
 'A':(-8,-4,-1,1,5,8),  'F':(-10,-6,-3,3,5,8),
 'D':(-12,-8,-5,1,4,6), 'E':(-11,-7,-4,2,5,7),
 'H':(-6,-2,1,3,6,9),   'S':(-9,-5,-2,1,4,6),
 'B':(-7,-5,-2,2,5,7),   'V':(-11,-6,-4,2,5,8),
}
# Root, intervals, quarter note pulse, metre, answer voices, and phrase map.
major=(0,2,4,5,7,9,11)
lydian=(0,2,4,6,7,9,11)
dorian=(0,2,3,5,7,9,10)
mixolydian=(0,2,4,5,7,9,10)
pieces=[
 # 1. Paper gliders. A high, unanswered fourth, then the other voice
 # lands on the ninth a beat later. A longer pause before the last flight.
 (62,major,63,4,('flute','harp'),[
  'C 3--.9-..85--....','F ...6.8--.3--5-..','V 5-.3..2-----....',
  'D .46.8---....5.6-','G 9----..7.5.2----','A ...8.5-3..6-----',
  'F a---.9.8....3--.','E 5--..79-..5--...',
  'D ..4-61--..8-6-..','S 9--.8...5-------','F 3--.9-..86--....','C ...2.3--5..1----']),
 # 2. Dew on the trail. Skipped first beats, quiet 3/4, pizzicato steps.
 (65,lydian,61,3,('reed','flute'),[
  'H .3.2.5---...','G ..26.5-.2--.','D ..4--.68-...','C ...9-83----.',
  'A .6.8.5-.3-..','E ..27.5---...','H .6-..9.a-8-.','C 5---.3.2----',
  'D ..6-4...8--.','G 7--5..29---.','V ..3-5.83--..','A .1--.35---..',
  'D 4-..61-2----','S ..5--.62--..','H .3.2.5---..6','C 81---.3-----']),
 # 3. Two calls across a river. Dorian clarinet with bowed responses.
 (60,dorian,58,4,('reed','cello'),[
  'C ..5-62----...3-.','D 4---.6-5..2--...','A .1---.6...83----',
  'E ...2.35-..7-----','F 8---.65---..4-3-','S 2--.4.....5-----',
  'D ...6.98-.46--...','G .5-.7.92----....',
  'E ..3--.5--...2---','F ....6-58--..3-..','C 5--.62--..1-----']),
 # 4. A shower breaks. Cascades in 6/8, followed by a lone answer.
 (64,major,66,3,('harp','oboe'),[
  'A a9.85-...6-.','F ..368--.5---','C ...3-2-.5.8-','G 9----7.5----',
  'A .6.58-.3----','D ...64-68..1-','F .3.5-6..8-5-','B 7----..2-...',
  'V ..35.9-...8-','F .a.986-.5---','D .4-6-8--.6..','G 2---.5..7.9-',
  'A a9.85-...3-.','F ..68-5.3----','S ...2-15--.4-','C 3---.2.1----']),
 # 5. Horns beyond the ridge. Long, weightless phrases over open fifths.
 (58,mixolydian,57,4,('horn','flute'),[
  'C .1----.58---....','G ...7.9--.2------','F .6--8--.5---..3.',
  'C ..1--.25--------','A ..8----.6--.3---','D 4---.68-----....',
  'F ..5-.6.8--...a--','E ..7---.3-2------',
  'S .5--4--.1---.2..','F 6----..83---....','C ..1---.5.8------']),
 # 6. Two stars. The melody passes between opposite banks of the valley.
 (61,major,54,3,('harp','reed'),[
  'C 9--.3...5--.','V ...2-5-8....','A .6.8---..3-.','F 5----.6-8---',
  'D ..8-6....4--','E 3-.5-7--....','A ..a---.8..6-',
  'F ..5.6-8----.','V 9---.2..3--.','D ...4--.68---','G 7---.5--.2-.',
  'H ...9--.3--6-','C 5----.2.1---'])
]

def weather(bus,v):
    # Several independently moving layers create a wide but mono-safe bed.
    rng=bus.rng
    size=len(bus.mix)
    def breeze(low,high,level,pan,spacing):
        wind=filt(rng.standard_normal(size,dtype=T),[low,high],'bandpass')
        wind*=level/max(1.e-6,float(np.sqrt(np.mean(wind*wind))))
        # Only interpolate envelopes at the audio rate.
        knots=np.arange(0,size+S*spacing,S*spacing,dtype=int)
        depths=rng.uniform(.12,1.35,len(knots))
        for a,b,x,y in zip(knots,knots[1:],depths,depths[1:]):
            end=min(size,b)
            wind[a:end]*=x+(y-x)*fade(end-a)
        for c in (0,1):
            bus.mix[:,c]+=wind*math.sqrt(1+(2*c-1)*pan)
    breeze(170,850,.0032,-.16,4)
    for side in (-.86,.86):
        breeze(620,4700,.0015,side,2)
        if v==2:breeze(850,6800,.0020,side,3)
        if v==3:breeze(1800,9000,.0024,side,1)
    # Soft glissandi from distant birds. Each call has a distinct contour.
    def call(t,f,g,length,level,pan):
        n=int(length*S)
        at=int(S*t)
        if at+n>=size:return
        a=np.linspace(0,1,n,dtype=T)
        phase=np.cumsum(f+(g-f)*a+82*np.sin(2*math.pi*a),dtype=np.float64)
        tone=(np.sin(phase*math.tau/S)*np.sin(np.pi*a)**2*level).astype(T)
        for c in (0,1):
            bus.mix[at:at+n,c]+=tone*math.sqrt(1+(2*c-1)*pan)
    if v in (0,1,2,4):
        for t in (6.1,26.3,63.4,80.6):
            at=t+rng.uniform(-2,2)
            f=rng.uniform(1920,2600)
            pan=rng.uniform(-.86,.86)
            call(at,f,f*1.22,.14,.007,pan)
            call(at+.21,f*1.37,f*.87,.22,.009,pan)
            if v==1:call(at+.68,f*.95,f*1.16,.22,.005,-pan)
    if v in (2,3):
        for _ in range(80 if v==2 else 240):
            hz=rng.uniform(720,2600)
            call(rng.uniform(0,size/S-2),hz,hz*1.28,.041,rng.uniform(.003,.012),rng.uniform(-.84,.84))
    bus.mix[:int(S*.16)]*=fade(int(S*.16))[:,None]

def landscape(v):
    root,scale,bpm,meter,answer,phrases=pieces[v]
    width=meter*2
    bus=Bus(bpm,width*len(phrases),8240+v,depth=.41,decay=3.68)
    def pitch(d):
        return root+scale[(d-1)%7]+12*((d-1)//7)
    def play(inst,at,degree,length,vol,pan):
        n=pitch(degree)
        if inst=='horn' and n>68:n-=12
        if inst=='cello' and n>58:n-=12
        if inst=='flute' and n<61:n+=12
        if inst=='bell' and n<77:n+=12
        bus.play(inst,at,n,length,vol,pan)
    # Gradual accelerando into the crest, with a long final ritardando.
    widths=[1.03,1,.965,1.025,.98,.96,.942,1.045,.984,1.003,.97,1.02,1.035,.982,.97,1.02]
    widths[len(phrases)-2:]=[1.026,1.10]
    cursor=0.
    for i,row in enumerate(phrases):
        symbol,line=row.split()
        assert len(line)==2*width,(i,line,len(line))
        chord=colour[symbol]
        first=i==0
        last=i==len(phrases)-1
        opening=i<2
        crest=len(phrases)*.43<i<len(phrases)*.78
        swell=.75 if opening or last else 1.1 if crest else .89
        stretch=widths[i]
        def at(x):return cursor+stretch*x
        # Sparse rolled left hand, usually omit the third until the reply.
        bass='harp' if v==3 or i%4==3 else 'piano'
        if not first or v in (1,4):
            play(bass,at(.03),chord[0],width*.73,.15*swell,-.24)
            play(bass,at(.155 if i%3 else .48),chord[1],width*.49,.118*swell,-.19)
        if i%3!=2 and not last:
            for j,d in enumerate(chord[2:4]):
                play('piano',at(meter*.79+j*.089),d,2.15,.078*swell,-.11)
        if not last and i%4!=3:
            play('harp',at(meter+.27),chord[4],1.48,.095*swell,.35)
            if crest or v in (1,3):
                play('harp',at(meter+.83),chord[5],1.62,.079*swell,.46)
        if v==1 and 1<=i<len(phrases)-2 and i%4:
            play('ca',at(1.07),chord[1],.51,.097,-.36)
            play('va',at(meter+1.62),chord[2],.39,.075,.36)
        if v in (0,3,5) and i%4==2:
            play('bell',at(width-.75),chord[4]+7,.86,.052,.47)
        if i in (2,4) or crest or last:
            # The little string choir enters in staggered breaths.
            play('cello',at(.15),chord[1],meter*1.61,.048*swell,.32)
            if crest or v==4:
                play('viola',at(.71),chord[2],meter*1.47,.043*swell,-.33)
                play('violins',at(1.44),chord[4],meter*1.22,.027*swell,.6)
        voice='piano' if opening or last or i%4 in (0,3) else answer[int(i%4==2)]
        if v==4 and i==1:voice='horn'
        if v==5 and i==1:voice='harp'
        if voice=='horn':pan=.31
        else:pan=-.13 if voice=='piano' else (.34 if i%2 else -.36)
        for j,k in enumerate(line):
            if k in '-.':continue
            span=1
            while j+span<len(line) and line[j+span]=='-':span+=1
            d=int(k,16)
            length=.5*span*stretch
            level=.34 if voice in ('piano','harp') else .16 if voice in ('horn','cello') else .255
            velocity=level*swell*(.95 if j%2 else 1)*(1.08 if span>=3 else 1)
            # The front of each slur leans forward; final notes lean back.
            start=at(j*.5)+.036*math.sin(.81*j+i)
            duration=length+(1.35 if voice in ('piano','harp') else -.039)
            play(voice,start,d,duration,velocity,pan)
            if crest and j%4==0 and voice!='piano':
                play('piano',start+.08,d-7,length+.44,.086,-.26)
        if last:
            for j,d in enumerate((1,5,9)):
                play('harp',at(width-1.25+j*.142),d,1.68,.108/(1+.24*j),.4)
        cursor+=width*stretch
    assert cursor*bus.units+2*S<len(bus.mix)
    # Give the upright a softer attack without losing the fingering detail.
    bus.mix=filt(bus.mix,7850,'lowpass')
    weather(bus,v)
    return bus,'meadow',bpm
