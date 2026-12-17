/* Cooperative two-machine thread handoff. Only one thread may execute game code at a time. */
#include "machine_thread.h"

#ifndef _WIN32
#include <pthread.h>
#include <stdlib.h>

static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t changed = PTHREAD_COND_INITIALIZER;
static pthread_t worker;
static int created, turn, stopping, finished;

static void stop_worker(void) {
    if (!created) return;
    pthread_mutex_lock(&lock);
    stopping = 1;
    pthread_cond_broadcast(&changed);
    pthread_mutex_unlock(&lock);
    if (!pthread_equal(pthread_self(), worker))
        pthread_join(worker, NULL);
    created = 0;
}

static void *worker_main(void *arg) {
    void (*entry)(void) = (void (*)(void))arg;
    pthread_mutex_lock(&lock);
    while (!turn && !stopping) pthread_cond_wait(&changed, &lock);
    int run = !stopping;
    pthread_mutex_unlock(&lock);
    if (run) entry();
    pthread_mutex_lock(&lock);
    finished = 1;
    turn = 0;                 /* wake the first machine if the entry unexpectedly returns */
    pthread_cond_broadcast(&changed);
    pthread_mutex_unlock(&lock);
    return NULL;
}

int machine_thread_start(void (*entry)(void)) {
    if (!entry || created) return 0;
    turn = stopping = finished = 0;
    if (pthread_create(&worker, NULL, worker_main, (void *)entry) != 0) return 0;
    created = 1;
    if (atexit(stop_worker) != 0) {
        stop_worker();
        return 0;
    }
    return 1;
}

void machine_thread_switch(int second_machine) {
    pthread_mutex_lock(&lock);
    if (!created || stopping || finished) {
        pthread_mutex_unlock(&lock);
        return;
    }
    turn = second_machine ? 0 : 1;
    pthread_cond_broadcast(&changed);
    while (!stopping && !finished && turn != (second_machine ? 1 : 0))
        pthread_cond_wait(&changed, &lock);
    pthread_mutex_unlock(&lock);
}

int machine_thread_finished(void) {
    pthread_mutex_lock(&lock);
    int result = finished;
    pthread_mutex_unlock(&lock);
    return result;
}
#else
int machine_thread_start(void (*entry)(void)) { (void)entry; return 0; }
void machine_thread_switch(int second_machine) { (void)second_machine; }
int machine_thread_finished(void) { return 0; }
#endif
