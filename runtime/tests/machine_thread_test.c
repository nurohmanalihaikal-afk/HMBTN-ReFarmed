#include "../machine_thread.h"
#include <stdio.h>
#include <stdlib.h>

static volatile int sequence[5];
static void second(void) {
    sequence[1] = 1;
    machine_thread_switch(1);
    sequence[3] = 1;
    machine_thread_switch(1);
    sequence[4] = 1;
}
int main(void) {
    sequence[0] = 1;
    if (!machine_thread_start(second)) return 1;
    machine_thread_switch(0);
    if (!sequence[1] || sequence[3] || sequence[4]) return 2;
    sequence[2] = 1;
    machine_thread_switch(0);
    if (!sequence[3] || sequence[4]) return 3;
    sequence[0] = 2;
    machine_thread_switch(0);
    if (!sequence[4]) return 4;
    puts("machine_thread_test: cooperative handoffs ok");
    return 0;
}
