#include "player_snapshot.h"
#include <pthread.h>
#include <string.h>

#define RAM_SIZE 0x200000u
#define MAP_OFFSET 0x9F790u
#define PLAYER_OFFSET 0x71B00u

static pthread_mutex_t position_mutex = PTHREAD_MUTEX_INITIALIZER;
static BtnPlayerPosition latest;
static int available;

void btn_player_position_publish(const uint8_t *ram, unsigned long ram_size) {
    if (!ram || ram_size < RAM_SIZE) return;
    BtnPlayerPosition next;
    memcpy(&next.map_id, ram + MAP_OFFSET, sizeof(uint32_t));
    memcpy(&next.x, ram + PLAYER_OFFSET, sizeof(int32_t));
    memcpy(&next.y, ram + PLAYER_OFFSET + 4u, sizeof(int32_t));
    memcpy(&next.z, ram + PLAYER_OFFSET + 8u, sizeof(int32_t));

    /* Ignore obviously uninitialized/out-of-world samples rather than publishing garbage. */
    if (next.map_id == 0 || next.map_id == 0xFFFFFFFFu ||
        next.x < -1000000 || next.x > 1000000 ||
        next.y < -1000000 || next.y > 1000000 ||
        next.z < -1000000 || next.z > 1000000) return;

    pthread_mutex_lock(&position_mutex);
    next.generation = latest.generation + 1u;
    latest = next;
    available = 1;
    pthread_mutex_unlock(&position_mutex);
}

int btn_player_position_read(BtnPlayerPosition *out) {
    if (!out) return 0;
    pthread_mutex_lock(&position_mutex);
    int ok = available;
    if (ok) *out = latest;
    pthread_mutex_unlock(&position_mutex);
    return ok;
}
