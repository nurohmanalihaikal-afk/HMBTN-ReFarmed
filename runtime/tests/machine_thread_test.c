#include "../machine_thread.h"
#include <stdio.h>
#include <stdlib.h>

static volatile int sequence[12];

static void second(void) {
    if (!machine_thread_is_worker()) sequence[0] = -1;
    sequence[1] = 1;
    machine_thread_switch(1);       /* first VBlank yield */
    sequence[3] = 1;
    machine_thread_switch(1);       /* repeated VBlank yield */
    sequence[5] = 1;
    machine_thread_switch(1);       /* farm-frame park */
    sequence[7] = 1;                /* door transition resumes the same stack */
}

static void parked_worker(void) {
    sequence[9] = 1;
    machine_thread_switch(1);
    sequence[10] = 1;               /* must not run after shutdown */
}

int main(void) {
    if (machine_thread_is_worker()) return 1;
    if (!machine_thread_start(second)) return 2;

    machine_thread_switch(0);
    if (sequence[0] || !sequence[1] || sequence[3] || sequence[5]) return 3;
    machine_thread_switch(0);
    if (!sequence[3] || sequence[5] || sequence[7]) return 4;
    machine_thread_switch(0);
    if (!sequence[5] || sequence[7]) return 5;
    machine_thread_switch(0);
    if (!sequence[7] || !machine_thread_finished()) return 6;

    machine_thread_shutdown();
    if (!machine_thread_finished() || machine_thread_is_worker()) return 7;

    if (!machine_thread_start(parked_worker)) return 8;
    machine_thread_switch(0);
    if (!sequence[9] || sequence[10]) return 9;
    machine_thread_shutdown();
    if (sequence[10] || !machine_thread_finished() || machine_thread_is_worker()) return 10;

    puts("machine_thread_test: repeated handoff, park/resume and shutdown ok");
    return 0;
}
