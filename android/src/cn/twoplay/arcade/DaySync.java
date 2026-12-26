package cn.twoplay.arcade;

import android.app.job.JobParameters;
import android.app.job.JobService;
import android.os.Handler;
import android.os.Looper;
import java.util.HashSet;
import java.util.concurrent.Executors;
import java.util.concurrent.Executor;

// No always-on connection or microphone. Android batches background reads.
public final class DaySync extends JobService {
    private static final Executor SERIAL=Executors.newSingleThreadExecutor();
    private final HashSet<JobParameters> jobs=new HashSet<>();
    private final Handler ui=new Handler(Looper.getMainLooper());

    @Override public boolean onStartJob(JobParameters p){
        jobs.add(p);
        SERIAL.execute(()->{
            boolean failed=false;
            try{DayData.sync(getApplicationContext());}catch(Exception ignored){failed=true;}
            boolean retry=failed;
            ui.post(()->{if(jobs.remove(p))jobFinished(p,retry);});
        });
        return true;
    }
    @Override public boolean onStopJob(JobParameters p){return jobs.remove(p);}
}
