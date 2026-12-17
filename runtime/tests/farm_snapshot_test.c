#include "farm_snapshot.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define CHECK(x) do { if (!(x)) { fprintf(stderr, "FAIL %s:%d: %s\n", __FILE__, __LINE__, #x); return 1; } } while (0)

int main(void) {
    uint8_t *ram = calloc(1, 0x200000);
    BtnFarmFieldRecord *fields = calloc(BTN_FARM_MAX_FIELDS, sizeof *fields);
    CHECK(ram && fields);

    /* Distinct sentinels prove each region is read from its documented base. */
    memcpy(ram + 0x71DFC, "MAIN0001", 8);
    memcpy(ram + 0x74124, "GH000001", 8);
    memcpy(ram + 0x9B9F0, "EXT00001", 8);
    memcpy(ram + 0x9C400, "WIDE0001", 8);

    CHECK(btn_farm_export_fields(ram, 0x200000, fields, BTN_FARM_MAX_FIELDS) == BTN_FARM_MAX_FIELDS);
    CHECK(fields[0].region == 0 && fields[0].x == 0 && fields[0].row == 0);
    CHECK(memcmp(fields[0].record, "MAIN0001", 8) == 0);
    CHECK(fields[1125].region == 1 && fields[1125].x == 0 && fields[1125].row == 0);
    CHECK(memcmp(fields[1125].record, "GH000001", 8) == 0);
    CHECK(fields[1174].region == 1 && fields[1174].row == 7);
    CHECK(memcmp(fields[1174].record, "EXT00001", 8) == 0);
    CHECK(fields[1258].region == 1 && fields[1258].row == 19);
    CHECK(memcmp(fields[1258].record, "WIDE0001", 8) == 0);
    CHECK(fields[BTN_FARM_MAX_FIELDS - 1].row == 37);
    CHECK(btn_farm_export_fields(ram, 0x1FFFFF, fields, BTN_FARM_MAX_FIELDS) == 0);
    CHECK(btn_farm_export_fields(ram, 0x200000, fields, BTN_FARM_MAX_FIELDS - 1) == 0);
    CHECK(btn_farm_export_fields(NULL, 0x200000, fields, BTN_FARM_MAX_FIELDS) == 0);

    uint64_t generation = 0;
    CHECK(btn_farm_snapshot_read(fields, BTN_FARM_MAX_FIELDS, &generation) == 0);
    CHECK(btn_farm_snapshot_publish(ram, 0x200000) == BTN_FARM_MAX_FIELDS);
    memset(fields, 0, BTN_FARM_MAX_FIELDS * sizeof *fields);
    CHECK(btn_farm_snapshot_read(fields, BTN_FARM_MAX_FIELDS, &generation) == BTN_FARM_MAX_FIELDS);
    CHECK(generation == 1);
    CHECK(memcmp(fields[0].record, "MAIN0001", 8) == 0);
    CHECK(memcmp(fields[1174].record, "EXT00001", 8) == 0);

    free(fields);
    free(ram);
    puts("farm_snapshot_test: all checks passed");
    return 0;
}
