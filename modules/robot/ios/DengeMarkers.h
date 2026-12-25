#pragma once
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
// Finds the printed ArUco DICT_4X4_50 markers (see markers/generate.py).
// Y plane is portrait and gets the same centered aspect-fill crop as the preview.
// Writes 9 doubles per marker: id, then x,y of the top-left, top-right,
// bottom-right and bottom-left corners as preview fractions. Returns the count.
int DengeDetect(const uint8_t *pixels, int width, int height, int stride,
                double aspect, double *out, int capacity);
#ifdef __cplusplus
}
#endif
