#include "player_snapshot.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define CHECK(x) do { if (!(x)) { fprintf(stderr, "FAIL %s:%d: %s\n", __FILE__, __LINE__, #x); return 1; } } while (0)

int main(void) {
    uint8_t *ram = calloc(1, 0x200000);
    CHECK(ram != NULL);
    uint32_t map = 0x1234;
    int32_t x = 1200, y = 32, z = -480;
    memcpy(ram + 0x9F790, &map, sizeof map);
    memcpy(ram + 0x71B00, &x, sizeof x);
    memcpy(ram + 0x71B04, &y, sizeof y);
    memcpy(ram + 0x71B08, &z, sizeof z);

    BtnPlayerPosition position;
    CHECK(btn_player_position_read(&position) == 0);
    btn_player_position_publish(ram, 0x200000);
    CHECK(btn_player_position_read(&position) == 1);
    CHECK(position.map_id == map);
    CHECK(position.x == x && position.y == y && position.z == z);
    CHECK(position.generation == 1);

    x = 1400;
    memcpy(ram + 0x71B00, &x, sizeof x);
    btn_player_position_publish(ram, 0x200000);
    CHECK(btn_player_position_read(&position) == 1);
    CHECK(position.x == x && position.generation == 2);

    map = 0;
    memcpy(ram + 0x9F790, &map, sizeof map);
    btn_player_position_publish(ram, 0x200000);
    CHECK(btn_player_position_read(&position) == 1);
    CHECK(position.map_id == 0x1234 && position.x == 1400 && position.generation == 2);

    btn_player_position_publish(ram, 0x1FFFFF);
    CHECK(btn_player_position_read(&position) == 1);
    CHECK(position.generation == 2);
    free(ram);
    puts("player_snapshot_test: all checks passed");
    return 0;
}
