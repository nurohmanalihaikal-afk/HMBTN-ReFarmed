#pragma once
#include <stddef.h>
#include <stdint.h>

#define BTN_REMOTE_PLAYERS_MAX 64

typedef struct {
    char id[37];
    char name[21];
    int32_t x;
    int32_t z;
    uint8_t direction; /* 0=up, 1=down, 2=left, 3=right */
    uint8_t outfit;    /* canonical account-owned outfit ID */
    uint8_t hat;       /* 0=none, 1=straw, 2=blue_cap, 3=bandana */
    uint8_t is_owner;  /* server-verified owner account; render name in red */
} BtnRemotePlayer;

size_t btn_remote_players_publish(const uint8_t *data, size_t size);
size_t btn_remote_players_read(BtnRemotePlayer *out, size_t capacity, uint64_t *generation);
