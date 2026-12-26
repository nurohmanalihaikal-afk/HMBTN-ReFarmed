#pragma once
#include <stddef.h>
#include <stdint.h>
#include "remote_players.h"

#define REMOTE_ANIM_CACHE_MAX 16
#define REMOTE_PLAYER_STATE_SIZE 0x3FCu
#define REMOTE_ANIMS_STATE_SIZE 0x3800u

typedef struct {
    char id[37];
    uint8_t player[REMOTE_PLAYER_STATE_SIZE];
    uint8_t anims[REMOTE_ANIMS_STATE_SIZE];
    int valid;
} RemoteAnimState;

/* The cache is keyed by authenticated UUID, never by roster position. */
void remote_anim_cache_reset(void);
void remote_anim_cache_prune(const BtnRemotePlayer *roster, size_t count);
RemoteAnimState *remote_anim_cache_get(const BtnRemotePlayer *player,
                                       const uint8_t *initial_player,
                                       const uint8_t *initial_anims);
