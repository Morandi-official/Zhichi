"""Offline regression on CarPower.Budget and the frame report of the real player."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
import os

ecj = Path(os.environ.get('ECJ', 'tools/ecj.jar')).resolve(strict=True)
java = Path('android/src/cn/twoplay/arcade/CarPower.java').read_text()
budget = java[java.index('    static final class Budget {'):java.rindex('}')]
checks = r"""
    static long now=30000;
    static int emit(Budget b, int step, int total, int work, boolean limited) {
        now+=step;
        return b.sample(now, now*1000000L, total*1000000L, work*1000000L, limited);
    }
    public static void main(String[] args) {
        Budget b=new Budget();
        // Long gaps while reading, slow callbacks with little real draw work
        // and short bursts during touch must not constrain refresh.
        for(int i=0;i<70;i++) assert emit(b,250,49,25,false)==0;
        for(int i=0;i<48;i++) assert emit(b,16,60,5,false)==0;
        for(int i=0;i<48;i++) assert emit(b,16,34,i%12<6?14:5,false)==0;
        b=new Budget(); // Begin a new, aligned window of twelve busy frames.
        for(int i=0;i<11;i++) assert emit(b,16,34,14,false)==0;
        assert emit(b,16,34,14,false)==1;
        for(int i=0;i<180;i++) assert emit(b,16,14,6,true)==0;
        for(int i=0;i<12;i++) assert emit(b,16,30,17,true)==0;
        for(int i=0;i<23;i++) assert emit(b,16,16,7,true)==0;
        assert emit(b,16,16,7,true)==-1;
        b.reset(now);
        for(int i=0;i<300;i++) assert emit(b,16,42,21,false)==0;
        now+=1800;
        for(int i=0;i<11;i++) assert emit(b,16,42,21,false)==0;
        assert emit(b,16,42,21,false)==1;
        System.out.println("PASS no idle downshift, overload, stable recovery and timer hysteresis");
    }
"""
with TemporaryDirectory() as tmp:
    path = Path(tmp) / "BudgetTest.java"
    path.write_text('class BudgetTest {\n'+budget+checks+'}\n')
    run(['java','-Xmx128m','-jar',ecj,'-source','8','-target','8','-proc:none',
         '-d',tmp,path],check=True,cwd=tmp)
    run(['java','-ea','-cp',tmp,'BudgetTest'],check=True)
