#pragma once
#include <stdint.h>
void ws2812Init();                          // GPIO low, bit timings from the CPU clock
void ws2812Send(const uint8_t* grb, int n);  // n bytes, GRB order, interrupts held off (~30 us per LED)
