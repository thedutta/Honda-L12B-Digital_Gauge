#include "Buttons.h"
#include "Ui.h"
#include "config.h"
#include <Arduino.h>

namespace buttons {

static TaskHandle_t  s_task = nullptr;
static QueueHandle_t s_q = nullptr;

static void IRAM_ATTR onEdge() {
    BaseType_t woke = pdFALSE;
    if (s_task) vTaskNotifyGiveFromISR(s_task, &woke);
    if (woke) portYIELD_FROM_ISR();
}

static void task(void*) {
    uint32_t lastEdgeMs = 0;
    for (;;) {
        // hold or recent edge: tick at 5 ms (long press, chord, debounce release); else sleep until an edge
        bool busy = inputs::anyDown() || (millis() - lastEdgeMs) < 100;
        if (ulTaskNotifyTake(pdTRUE, busy ? pdMS_TO_TICKS(5) : portMAX_DELAY) > 0) {
            lastEdgeMs = millis();
            vTaskDelay(pdMS_TO_TICKS(2));            // glitch filter: the level must still be there
            ulTaskNotifyTake(pdTRUE, 0);             // bounces during the wait are the same press
        }
        bool a = digitalRead(PIN_BTN_LEFT) == LOW, b = digitalRead(PIN_BTN_RIGHT) == LOW;
        InputEvent ev = inputs::pollRaw(a, b, millis());
        if (ev != EV_NONE) {
            xQueueSend(s_q, &ev, 0);                 // full (8 unread) = drop: never block here
            ui::interrupt();                         // stop drawing a now-stale frame
        }
    }
}

void begin() {
    s_q = xQueueCreate(8, sizeof(InputEvent));
    xTaskCreate(task, "btn", 2560, nullptr, 4, &s_task);
    attachInterrupt(digitalPinToInterrupt(PIN_BTN_LEFT), onEdge, CHANGE);
    attachInterrupt(digitalPinToInterrupt(PIN_BTN_RIGHT), onEdge, CHANGE);
}

InputEvent next() {
    InputEvent ev = EV_NONE;
    if (s_q) xQueueReceive(s_q, &ev, 0);
    return ev;
}

}  // namespace buttons
