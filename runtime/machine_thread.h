#pragma once

/* Start a persistent worker stack for the second emulated machine. */
int machine_thread_start(void (*entry)(void));
/* Called only at a machine handoff point: 0 = first machine, 1 = second machine. */
void machine_thread_switch(int second_machine);
int machine_thread_finished(void);
/* Stop and join the persistent worker before platform teardown. */
void machine_thread_shutdown(void);
/* True only when called by the POSIX second-machine worker. */
int machine_thread_is_worker(void);
