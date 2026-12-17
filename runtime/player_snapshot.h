#pragma once
#include <stdint.h>
#include <stddef.h>

/* Stable copy of the primary farmer's world position, captured at the game frame hook. */
typedef struct {
    uint32_t map_id;
    int32_t x;
    int32_t y;
    int32_t z;
    uint64_t generation;
} BtnPlayerPosition;

void btn_player_position_publish(const uint8_t *ram, size_t ram_size);
int btn_player_position_read(BtnPlayerPosition *out);
