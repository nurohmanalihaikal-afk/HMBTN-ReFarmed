#include <jni.h>
#include <stdint.h>
#include <stdlib.h>

#include "farm_snapshot.h"

#define SNAPSHOT_HEADER_BYTES 12u
#define SNAPSHOT_RECORD_BYTES 11u

JNIEXPORT jbyteArray JNICALL
Java_org_hmbtn_refarmed_HMBTNActivity_nativeReadFarmSnapshot(JNIEnv *env, jclass clazz) {
    (void)clazz;
    BtnFarmFieldRecord *fields = malloc(sizeof(*fields) * BTN_FARM_MAX_FIELDS);
    if (!fields) return NULL;

    uint64_t generation = 0;
    size_t count = btn_farm_snapshot_read(fields, BTN_FARM_MAX_FIELDS, &generation);
    if (!count || count > BTN_FARM_MAX_FIELDS) {
        free(fields);
        return NULL;
    }

    size_t payload_size = SNAPSHOT_HEADER_BYTES + count * SNAPSHOT_RECORD_BYTES;
    if (payload_size > (size_t)INT32_MAX) {
        free(fields);
        return NULL;
    }

    jbyteArray result = (*env)->NewByteArray(env, (jsize)payload_size);
    if (!result) {
        free(fields);
        return NULL;
    }

    uint8_t *payload = malloc(payload_size);
    if (!payload) {
        free(fields);
        return NULL;
    }

    payload[0] = (uint8_t)count;
    payload[1] = (uint8_t)(count >> 8);
    payload[2] = (uint8_t)(count >> 16);
    payload[3] = (uint8_t)(count >> 24);
    for (int i = 0; i < 8; i++) payload[4 + i] = (uint8_t)(generation >> (i * 8));

    size_t offset = SNAPSHOT_HEADER_BYTES;
    for (size_t i = 0; i < count; i++) {
        payload[offset++] = fields[i].region;
        payload[offset++] = fields[i].x;
        payload[offset++] = fields[i].row;
        for (size_t k = 0; k < BTN_FARM_FIELD_BYTES; k++)
            payload[offset++] = fields[i].record[k];
    }

    (*env)->SetByteArrayRegion(env, result, 0, (jsize)payload_size, (const jbyte *)payload);
    free(payload);
    free(fields);
    return result;
}
