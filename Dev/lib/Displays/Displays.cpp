#include "Displays.h"
#include "config.h"
#include "vehicle_profile.h"
#include <U8g2lib.h>
#include <TFT_eSPI.h>

namespace displays {

// SSD1309 128x64 over hardware I2C. The last two constructor args set the
// SCL/SDA pins (ESP32 passes them to Wire.begin), so we get our custom bus.
static U8G2_SSD1309_128X64_NONAME0_F_HW_I2C oled(U8G2_R0, U8X8_PIN_NONE,
                                                 PIN_I2C_SCL, PIN_I2C_SDA);
static TFT_eSPI tft;
static bool s_on = true;

void begin() {
    oled.setBusClock(I2C_CLOCK_HZ);
    oled.begin();
    oled.setContrast(255);

    tft.init();
    tft.setRotation(TFT_ROTATION);
    tft.fillScreen(TFT_BLACK);
    s_on = true;
}

void showBootSplash() {
    // OLED: "welcome to honda"
    oled.clearBuffer();
    oled.setFont(u8g2_font_ncenB10_tr);
    oled.drawStr((OLED_W - oled.getStrWidth("welcome")) / 2, 28, "welcome");
    oled.drawStr((OLED_W - oled.getStrWidth("to honda")) / 2, 48, "to honda");
    oled.sendBuffer();

    // TFT: "but a lil dutta"
    tft.fillScreen(TFT_BLACK);
    tft.setTextDatum(MC_DATUM);
    tft.setTextColor(TFT_ORANGE, TFT_BLACK);
    tft.drawString("but a lil dutta", tft.width() / 2, tft.height() / 2, 4);
}

// ── OLED persistent stat list + gear digit ──────────────────────────────────
void renderOled(const TelemetryData& d) {
    if (!s_on) return;
    oled.clearBuffer();
    oled.setFont(u8g2_font_5x8_tf);
    char l[20];
    int y = 8;
    snprintf(l, sizeof(l), "RPM %5d", (int)d.rpm);      oled.drawStr(0, y, l); y += 9;
    snprintf(l, sizeof(l), "ECT %3dC", (int)d.coolantC); oled.drawStr(0, y, l); y += 9;
    snprintf(l, sizeof(l), "BAT %4.1f", d.batteryV);     oled.drawStr(0, y, l); y += 9;
    snprintf(l, sizeof(l), "SPD %3d",  (int)d.speedKmh); oled.drawStr(0, y, l); y += 9;
    snprintf(l, sizeof(l), "MAP %3d",  (int)d.mapKpa);   oled.drawStr(0, y, l); y += 9;
    snprintf(l, sizeof(l), "IAT %3dC", (int)d.iatC);     oled.drawStr(0, y, l); y += 9;
    snprintf(l, sizeof(l), "LTF %+4.1f", d.ltftPct);     oled.drawStr(0, y, l);

    // Gear digit, right-aligned; box inverts when it's time to shift up.
    char g[2] = { (d.gear >= 1 && d.gear <= 9) ? char('0' + d.gear) : 'N', 0 };
    oled.setFont(u8g2_font_fub30_tr);
    int gw = oled.getStrWidth(g);
    int gx = OLED_W - gw - 2;
    if (d.shiftUp) {
        oled.setDrawColor(1);
        oled.drawBox(gx - 4, 24, gw + 6, 38);
        oled.setDrawColor(0);
        oled.drawStr(gx, 58, g);
        oled.setDrawColor(1);
    } else {
        oled.drawStr(gx, 58, g);
    }
    oled.sendBuffer();
}

// ── TFT slides ──────────────────────────────────────────────────────────────
static void drawRecDot(const TelemetryData& d) {
    if (d.recording) tft.fillCircle(tft.width() - 10, 10, 5, TFT_RED);
}

static void slideG(const TelemetryData& d) {
    const int w = tft.width(), h = tft.height();
    const int cx = w / 2, cy = h / 2;
    const int R = (int)(min(w, h) * 0.40f);

    tft.setTextDatum(TC_DATUM);
    tft.setTextColor(TFT_ORANGE, TFT_BLACK);
    tft.drawString("G-FORCE", cx, 4, 2);

    tft.drawFastHLine(cx - R, cy, 2 * R, TFT_DARKGREY);
    tft.drawFastVLine(cx, cy - R, 2 * R, TFT_DARKGREY);
    tft.drawCircle(cx, cy, R, TFT_WHITE);                       // 1.0 g reference
    int rd = (int)(R * vehicle::kDangerRingG);                 // traction danger ring
    tft.drawCircle(cx, cy, rd, TFT_RED);
    tft.drawCircle(cx, cy, rd - 1, TFT_RED);

    // session-peak marker (faint)
    int px = cx + (int)(d.peakLatG * R);
    int py = cy - (int)(d.peakLongG * R);
    tft.drawCircle(px, py, 4, TFT_MAROON);

    // live dot
    int dx = cx + (int)(d.latG * R);
    int dy = cy - (int)(d.longG * R);
    tft.fillCircle(dx, dy, 5, TFT_RED);

    char b[20];
    snprintf(b, sizeof(b), "%.2fg", sqrtf(d.latG * d.latG + d.longG * d.longG));
    tft.setTextDatum(BC_DATUM);
    tft.setTextColor(TFT_WHITE, TFT_BLACK);
    tft.drawString(b, cx, h - 4, 4);
}

static void slidePower(const TelemetryData& d) {
    const int w = tft.width(), h = tft.height();
    tft.setTextDatum(TC_DATUM);
    tft.setTextColor(TFT_ORANGE, TFT_BLACK);
    tft.drawString("POWER", w / 2, 4, 2);

    char b[16];
    snprintf(b, sizeof(b), "%d", (int)d.powerHp);
    tft.setTextDatum(MC_DATUM);
    tft.setTextColor(TFT_WHITE, TFT_BLACK);
    tft.drawString(b, w / 2, h / 2 - 30, 7);                   // 7-seg big number
    tft.drawString("HP", w / 2, h / 2 + 6, 4);

    snprintf(b, sizeof(b), "peak %d", (int)d.peakPowerHp);
    tft.setTextColor(TFT_ORANGE, TFT_BLACK);
    tft.drawString(b, w / 2, h / 2 + 34, 2);

    // warnings box (placeholder — HealthMonitor wires in later)
    tft.drawRoundRect(10, h - 34, w - 20, 26, 5, TFT_GREEN);
    tft.setTextColor(TFT_GREEN, TFT_BLACK);
    tft.drawString("ALL OK", w / 2, h - 21, 2);
}

static void slideRec(const TelemetryData& d) {
    const int w = tft.width(), h = tft.height();
    tft.setTextDatum(TC_DATUM);
    tft.setTextColor(TFT_ORANGE, TFT_BLACK);
    tft.drawString("RECORDING", w / 2, 4, 2);

    tft.setTextDatum(MC_DATUM);
    tft.setTextColor(d.recording ? TFT_RED : TFT_WHITE, TFT_BLACK);
    tft.drawString(d.recording ? "REC" : "READY", w / 2, h / 2 - 10, 6);

    char b[24];
    snprintf(b, sizeof(b), "run %04d   %lu smp", d.runNumber, (unsigned long)d.sampleCount);
    tft.setTextColor(TFT_WHITE, TFT_BLACK);
    tft.drawString(b, w / 2, h / 2 + 30, 2);
}

void renderTft(const TelemetryData& d, Slide slide) {
    if (!s_on) return;
    tft.fillScreen(TFT_BLACK);
    switch (slide) {
        case SLIDE_G:     slideG(d);     break;
        case SLIDE_POWER: slidePower(d); break;
        case SLIDE_REC:   slideRec(d);   break;
        default: break;
    }
    drawRecDot(d);
}

void setDisplaysOn(bool on) {
    s_on = on;
    if (!on) {
        oled.clearBuffer();
        oled.sendBuffer();
        tft.fillScreen(TFT_BLACK);
    }
}

bool displaysOn() { return s_on; }

}  // namespace displays
