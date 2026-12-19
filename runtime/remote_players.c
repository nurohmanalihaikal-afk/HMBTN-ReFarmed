#include "remote_players.h"
#include <pthread.h>
#include <string.h>

#define HEADER_SIZE 2u
#define RECORD_SIZE 68u
#define ID_SIZE 36u
#define NAME_SIZE 20u

static pthread_mutex_t remote_mutex = PTHREAD_MUTEX_INITIALIZER;
static BtnRemotePlayer players[BTN_REMOTE_PLAYERS_MAX];
static size_t player_count;
static uint64_t player_generation;

static int32_t read_i32_le(const uint8_t *p) {
    uint32_t value = (uint32_t)p[0] | ((uint32_t)p[1] << 8) |
        ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24);
    return (int32_t)value;
}

size_t btn_remote_players_publish(const uint8_t *data, size_t size) {
    if (!data || size < HEADER_SIZE) return 0;
    size_t count = (size_t)data[0] | ((size_t)data[1] << 8);
    if (count > BTN_REMOTE_PLAYERS_MAX || size != HEADER_SIZE + count * RECORD_SIZE) return 0;

    BtnRemotePlayer next[BTN_REMOTE_PLAYERS_MAX];
    memset(next, 0, sizeof next);
    for (size_t i = 0; i < count; i++) {
        const uint8_t *record = data + HEADER_SIZE + i * RECORD_SIZE;
        memcpy(next[i].id, record, ID_SIZE);
        memcpy(next[i].name, record + ID_SIZE, NAME_SIZE);
        next[i].x = read_i32_le(record + ID_SIZE + NAME_SIZE);
        next[i].z = read_i32_le(record + ID_SIZE + NAME_SIZE + 4u);
        next[i].direction = record[ID_SIZE + NAME_SIZE + 8u];
        next[i].outfit = record[ID_SIZE + NAME_SIZE + 9u];
        next[i].hat = record[ID_SIZE + NAME_SIZE + 10u];
        next[i].is_owner = record[ID_SIZE + NAME_SIZE + 11u] ? 1 : 0;
        if (!next[i].id[0] || next[i].direction > 3 ||
            next[i].outfit > 11 || next[i].hat > 3 ||
            next[i].x < -1000000 || next[i].x > 1000000 ||
            next[i].z < -1000000 || next[i].z > 1000000) return 0;
    }

    pthread_mutex_lock(&remote_mutex);
    memcpy(players, next, count * sizeof *players);
    player_count = count;
    player_generation++;
    pthread_mutex_unlock(&remote_mutex);
    return count;
}

size_t btn_remote_players_read(BtnRemotePlayer *out, size_t capacity, uint64_t *generation) {
    if (!out && capacity) return 0;
    pthread_mutex_lock(&remote_mutex);
    size_t count = player_count < capacity ? player_count : capacity;
    if (count) memcpy(out, players, count * sizeof *out);
    if (generation) *generation = player_generation;
    pthread_mutex_unlock(&remote_mutex);
    return count;
}
