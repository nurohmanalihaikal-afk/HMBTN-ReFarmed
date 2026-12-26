#include "remote_anim_cache.h"
#include <stdio.h>
#include <string.h>

#define CHECK(x) do { if (!(x)) { fprintf(stderr, "FAIL %s:%d: %s\n", __FILE__, __LINE__, #x); return 1; } } while (0)

static void player_id(BtnRemotePlayer *p, const char *id) {
    memset(p, 0, sizeof *p);
    snprintf(p->id, sizeof p->id, "%s", id);
}

int main(void) {
    BtnRemotePlayer roster[BTN_REMOTE_PLAYERS_MAX];
    uint8_t initial_player[REMOTE_PLAYER_STATE_SIZE];
    uint8_t initial_anims[REMOTE_ANIMS_STATE_SIZE];
    memset(roster, 0, sizeof roster);
    memset(initial_player, 0x11, sizeof initial_player);
    memset(initial_anims, 0x22, sizeof initial_anims);
    remote_anim_cache_reset();

    /* Invalid identities and missing snapshots must never allocate a cache slot. */
    CHECK(remote_anim_cache_get(NULL, initial_player, initial_anims) == NULL);
    CHECK(remote_anim_cache_get(&roster[0], initial_player, initial_anims) == NULL);
    CHECK(remote_anim_cache_get(&roster[0], NULL, initial_anims) == NULL);
    CHECK(remote_anim_cache_get(&roster[0], initial_player, NULL) == NULL);

    player_id(&roster[0], "uuid-player-alpha");
    player_id(&roster[1], "uuid-player-bravo");
    RemoteAnimState *alpha = remote_anim_cache_get(&roster[0], initial_player, initial_anims);
    RemoteAnimState *bravo = remote_anim_cache_get(&roster[1], initial_player, initial_anims);
    CHECK(alpha && bravo && alpha != bravo);
    CHECK(memcmp(alpha->player, initial_player, sizeof initial_player) == 0);
    CHECK(memcmp(bravo->anims, initial_anims, sizeof initial_anims) == 0);

    /* Mutations must remain isolated and survive roster reordering. */
    memset(alpha->player, 0xA1, sizeof alpha->player);
    memset(alpha->anims, 0xA2, sizeof alpha->anims);
    memset(bravo->player, 0xB1, sizeof bravo->player);
    memset(bravo->anims, 0xB2, sizeof bravo->anims);
    BtnRemotePlayer reordered[2] = { roster[1], roster[0] };
    remote_anim_cache_prune(reordered, 2);
    CHECK(remote_anim_cache_get(&reordered[0], initial_player, initial_anims) == bravo);
    CHECK(remote_anim_cache_get(&reordered[1], initial_player, initial_anims) == alpha);
    CHECK(alpha->player[0] == 0xA1 && alpha->anims[0] == 0xA2);
    CHECK(bravo->player[0] == 0xB1 && bravo->anims[0] == 0xB2);

    /* A departed UUID is removed; a later new UUID gets clean initial state. */
    remote_anim_cache_prune(&roster[0], 1);
    RemoteAnimState *rejoined = remote_anim_cache_get(&roster[1], initial_player, initial_anims);
    CHECK(rejoined != NULL);
    CHECK(rejoined->player[0] == 0x11 && rejoined->anims[0] == 0x22);
    player_id(&roster[1], "uuid-player-charlie");
    RemoteAnimState *charlie = remote_anim_cache_get(&roster[1], initial_player, initial_anims);
    CHECK(charlie && charlie != bravo);
    CHECK(charlie->player[0] == 0x11 && charlie->anims[0] == 0x22);

    /* A full reset must discard every UUID and restore clean initial snapshots. */
    remote_anim_cache_reset();
    RemoteAnimState *reset_alpha = remote_anim_cache_get(&roster[0], initial_player, initial_anims);
    CHECK(reset_alpha != NULL);
    CHECK(reset_alpha->player[0] == 0x11 && reset_alpha->anims[0] == 0x22);

    /* Cache capacity is exactly the renderer's 16-player draw limit. */
    remote_anim_cache_reset();
    for (int i = 0; i < REMOTE_ANIM_CACHE_MAX; i++) {
        char id[37];
        snprintf(id, sizeof id, "uuid-capacity-%02d", i);
        player_id(&roster[i], id);
        CHECK(remote_anim_cache_get(&roster[i], initial_player, initial_anims) != NULL);
    }
    player_id(&roster[REMOTE_ANIM_CACHE_MAX], "uuid-capacity-overflow");
    CHECK(remote_anim_cache_get(&roster[REMOTE_ANIM_CACHE_MAX], initial_player, initial_anims) == NULL);
    remote_anim_cache_prune(roster, REMOTE_ANIM_CACHE_MAX);
    CHECK(remote_anim_cache_get(&roster[REMOTE_ANIM_CACHE_MAX], initial_player, initial_anims) == NULL);
    remote_anim_cache_prune(roster, REMOTE_ANIM_CACHE_MAX - 1);
    CHECK(remote_anim_cache_get(&roster[REMOTE_ANIM_CACHE_MAX], initial_player, initial_anims) != NULL);
    RemoteAnimState *last = remote_anim_cache_get(&roster[REMOTE_ANIM_CACHE_MAX], initial_player, initial_anims);
    CHECK(last != NULL);
    memset(last->player, 0xEE, sizeof last->player);
    remote_anim_cache_prune(NULL, 0);
    last = remote_anim_cache_get(&roster[REMOTE_ANIM_CACHE_MAX], initial_player, initial_anims);
    CHECK(last != NULL && last->player[0] == 0x11 && last->anims[0] == 0x22);

    puts("remote animation cache: UUID isolation, reorder, prune, rejoin and capacity passed");
    return 0;
}
