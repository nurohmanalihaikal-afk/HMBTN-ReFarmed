#include "remote_players.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define CHECK(x) do { if (!(x)) { fprintf(stderr, "FAIL %s:%d: %s\n", __FILE__, __LINE__, #x); return 1; } } while (0)

static void put_i32(uint8_t *p, int32_t value) {
    uint32_t v = (uint32_t)value;
    p[0] = (uint8_t)v; p[1] = (uint8_t)(v >> 8);
    p[2] = (uint8_t)(v >> 16); p[3] = (uint8_t)(v >> 24);
}

int main(void) {
    enum { HEADER = 2, RECORD = 68 };
    uint8_t packet[HEADER + RECORD * 2] = {0};
    packet[0] = 2;
    memcpy(packet + HEADER, "12345678-1234-1234-1234-123456789012", 36);
    memcpy(packet + HEADER + 36, "Farmer One", 10);
    put_i32(packet + HEADER + 56, 1200);
    put_i32(packet + HEADER + 60, -450);
    packet[HEADER + 64] = 3;
    packet[HEADER + 65] = 5; /* outfit */
    packet[HEADER + 66] = 1; /* straw hat */
    packet[HEADER + 67] = 1; /* owner */
    memcpy(packet + HEADER + RECORD, "abcdefab-cdef-abcd-efab-cdefabcdefab", 36);
    memcpy(packet + HEADER + RECORD + 36, "Farmer Two", 10);
    put_i32(packet + HEADER + RECORD + 56, -20);
    put_i32(packet + HEADER + RECORD + 60, 90);
    packet[HEADER + RECORD + 64] = 1;
    packet[HEADER + RECORD + 65] = 2;
    packet[HEADER + RECORD + 66] = 3;
    packet[HEADER + RECORD + 67] = 0;

    CHECK(btn_remote_players_publish(packet, sizeof packet) == 2);
    BtnRemotePlayer out[2];
    uint64_t generation = 0;
    CHECK(btn_remote_players_read(out, 2, &generation) == 2);
    CHECK(generation == 1);
    CHECK(strcmp(out[0].id, "12345678-1234-1234-1234-123456789012") == 0);
    CHECK(strcmp(out[0].name, "Farmer One") == 0);
    CHECK(out[0].x == 1200 && out[0].z == -450 && out[0].direction == 3);
    CHECK(out[0].outfit == 5 && out[0].hat == 1 && out[0].is_owner == 1);
    CHECK(strcmp(out[1].name, "Farmer Two") == 0);
    CHECK(out[1].outfit == 2 && out[1].hat == 3 && out[1].is_owner == 0);
    CHECK(btn_remote_players_publish(packet, sizeof packet - 1) == 0);
    CHECK(btn_remote_players_read(out, 2, &generation) == 2 && generation == 1);
    packet[0] = 65;
    CHECK(btn_remote_players_publish(packet, sizeof packet) == 0);
    free(NULL);
    puts("remote_players_test: all checks passed");
    return 0;
}
