#include "remote_anim_cache.h"
#include <string.h>

static RemoteAnimState cache[REMOTE_ANIM_CACHE_MAX];

void remote_anim_cache_reset(void) {
    memset(cache, 0, sizeof cache);
}

static int id_present(const BtnRemotePlayer *roster, size_t count, const char id[37]) {
    if (!roster || !id[0]) return 0;
    if (count > BTN_REMOTE_PLAYERS_MAX) count = BTN_REMOTE_PLAYERS_MAX;
    for (size_t i = 0; i < count; i++)
        if (memcmp(roster[i].id, id, 36) == 0) return 1;
    return 0;
}

void remote_anim_cache_prune(const BtnRemotePlayer *roster, size_t count) {
    for (size_t i = 0; i < REMOTE_ANIM_CACHE_MAX; i++) {
        RemoteAnimState *state = &cache[i];
        if (state->valid && !id_present(roster, count, state->id))
            memset(state, 0, sizeof *state);
    }
}

RemoteAnimState *remote_anim_cache_get(const BtnRemotePlayer *player,
                                       const uint8_t *initial_player,
                                       const uint8_t *initial_anims) {
    if (!player || !player->id[0] || !initial_player || !initial_anims) return NULL;
    RemoteAnimState *empty = NULL;
    for (size_t i = 0; i < REMOTE_ANIM_CACHE_MAX; i++) {
        RemoteAnimState *state = &cache[i];
        if (state->valid && memcmp(state->id, player->id, 36) == 0)
            return state;
        if (!state->valid && !empty) empty = state;
    }
    if (!empty) return NULL;
    memset(empty, 0, sizeof *empty);
    memcpy(empty->id, player->id, sizeof empty->id);
    memcpy(empty->player, initial_player, sizeof empty->player);
    memcpy(empty->anims, initial_anims, sizeof empty->anims);
    empty->valid = 1;
    return empty;
}
