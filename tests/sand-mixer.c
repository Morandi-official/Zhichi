// cc -ffunction-sections -Wl,--gc-sections tests/sand-mixer.c -o sand-mixer
// The unused Unity runtime adapter is discarded by the host linker.
#include <assert.h>
#include <stdio.h>
#include "../tools/native-sand/mixer.c"

int main(void) {
    assert(source_gain(-1)==0 && source_gain(0)==0 && source_gain(101)==1);
    float last=0;
    for(int p=1;p<=100;p++){
        float f=source_gain(p);
        assert(f>last && f<=1);
        if(p>=50)assert(f==p/100.0f);
        last=f;
    }
    assert(source_gain(1)>0.000395f && source_gain(1)<0.000397f);
    assert(source_gain(25)==0.1875f);
    printf("Unity gain: 1%% %.6f, 25%% %.4f, 65%% %.2f, 100%% %.2f, all steps monotone.\n",
           source_gain(1),source_gain(25),source_gain(65),source_gain(100));
}
