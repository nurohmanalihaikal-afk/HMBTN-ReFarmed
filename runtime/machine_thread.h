#pragma once

/* Start a persistent worker stack for the second emulated machine. */
int machine_thread_start(void (*entry)(void));
/* Called only at a machine handoff point: 0 = first machine, 1 = second machine. */
void machine_thread_switch(int second_machine);
int machine_thread_finished(void);
