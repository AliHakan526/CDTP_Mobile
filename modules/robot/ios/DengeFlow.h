#pragma once
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
void *DengeCreate(void);
void DengeDestroy(void *state);
// Y plane is portrait, x/y/w/h in preview fractions. Output is 2 x 9 doubles.
void DengeFrame(void *state, const uint8_t *pixels, int width, int height,
                int stride, double aspect, const double *boxes, int reset, double *out);
#ifdef __cplusplus
}
#endif
