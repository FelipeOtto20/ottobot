#pragma once
#include <Arduino_GFX_Library.h>

#if !defined(CONFIG_IDF_TARGET_ESP32S3)
#error "Use ESP32S3 Dev Module for ottobottelamaior"
#endif

// GUITION ESP32-4848S040: ST7701 RGB565 / GT911, 16 MB flash, 8 MB OPI PSRAM.
// Pin map: Arduino_GFX v1.6.9 ESP32_4848S040_86BOX_GUITION.
constexpr int S3_TOUCH_SDA = 19, S3_TOUCH_SCL = 45, S3_BACKLIGHT = 38;

class S3Panel {
 public:
  char key = 0;
  int menuTap = -1;
  bool padGame = false;  // this game is steered with arrows (no MPU): show them from the start
  bool nativePad = false;  // full-screen game (view 3) with the arrows and A/B at the bottom
  char tapKey = 'H';      // full-screen game: a touch elsewhere = his head (H) or a plain tap (T)

  bool begin() {
    if (!psramFound()) {
      Serial.println("S3: enable OPI PSRAM before building");
      return false;
    }
    auto *bus = new Arduino_SWSPI(GFX_NOT_DEFINED, 39, 48, 47, GFX_NOT_DEFINED);
    auto *rgb = new Arduino_ESP32RGBPanel(
        18, 17, 16, 21,
        11, 12, 13, 14, 0,
        8, 20, 3, 46, 9, 10,
        4, 5, 6, 7, 15,
        1, 10, 8, 50, 1, 10, 8, 20,
        // No bounce buffer: with one, a flash write (NVS, Wi-Fi) stalls its ISR and the picture stays shifted
        // sideways for good; without, the DMA restarts at the top of the frame buffer every VSYNC.
        0, 12000000, false, 0, 0, 0);
    // Software reset first: the panel keeps its registers across an ESP restart (back from Diamond Rush,
    // or after a flash) and only a power cycle clears them otherwise.
    static uint8_t initOps[6 + sizeof(st7701_type9_init_operations)] = {BEGIN_WRITE, WRITE_COMMAND_8, 0x01, END_WRITE, DELAY, 120};
    memcpy(initOps + 6, st7701_type9_init_operations, sizeof(st7701_type9_init_operations));
    // Rotation 0: the board stands with its USB cable on the right (user, 2026-10-09; rotation 1 had it on top).
    // Screen, panel memory and touch then share the same x, y.
    lcd = new Arduino_RGB_Display(480, 480, rgb, 0, false, bus, GFX_NOT_DEFINED, initOps, sizeof(initOps));
    if (!lcd->begin()) return false;
    if (!ledcAttach(S3_BACKLIGHT, 1000, 8)) return false;
    setBrightness(0xCF);
    for (uint8_t address : {uint8_t(0x5D), uint8_t(0x14)}) {
      Wire.beginTransmission(address);
      if (Wire.endTransmission() == 0) { touchAddress = address; break; }
    }
    Serial.printf("S3 LCD 480x480 ready; touch: %s; PSRAM: %u bytes\n",
        touchAddress ? "GT911" : "not detected", ESP.getPsramSize());
    return true;
  }

  // view: 0 = robot, 1 = game, 2 = menu.
  void present(const uint8_t *frame, uint8_t view, const char *title = nullptr,
               int itemCount = 0, int selected = 0, const char *(*itemLabel)(int) = nullptr) {
    if (!lcd || !frame) return;
    bool game = view == 1;
    if (game && lastView != 1) controlsVisible = padGame;
    if (!game) choiceCount = 0;
    bool changed = !hasFrame || memcmp(previous, frame, sizeof(previous)) != 0;
    bool layoutChanged = !hasFrame || view != lastView || (game && controlsVisible != lastControls) ||
                         choices != lastChoices || choiceCount != lastChoiceCount || choiceActive != lastChoiceActive;
    bool menuChanged = view == 2 && (layoutChanged || selected != lastSelected || itemCount != lastCount);
    if (!changed && !layoutChanged && !menuChanged) return;

    if (view == 2) {
      if (menuChanged) drawMenu(title, itemCount, selected, itemLabel, layoutChanged);
    } else {
      // The 128x64 picture (his face, scenes, the games not redrawn natively) keeps its 2:1 proportions at 480x240.
      // It is smoothed and coloured (smoothPicture), drawn off screen with the buttons and copied in one go:
      // nothing half-drawn ever reaches the panel (the black smears).
      int top = !game ? 120 : choiceCount || controlsVisible ? 64 : 120;
      makeCanvases();
      if (layoutChanged) {
        fg->fillScreen(0x0000);
        if (game) {
          if (choiceCount) drawChoices(fg);
          else {
            button(404, 406, 68, 66, controlsVisible ? "X" : "+", 0x194A, fg);
            if (controlsVisible) drawControls(fg);
          }
        }
        button(414, 8, 58, 48, "=", 0x194A, fg);
      }
      smoothPicture(frame, fg->getFramebuffer(), top);
      size_t from = layoutChanged ? 0 : top * 480, count = layoutChanged ? 480 * 480 : 240 * 480;  // else only the picture changed
      memcpy(lcd->getFramebuffer() + from, fg->getFramebuffer() + from, count * 2);
    }
    lcd->flush();
    memcpy(previous, frame, sizeof(previous));
    hasFrame = true;
    lastView = view;
    lastControls = controlsVisible;
    lastSelected = selected;
    lastCount = itemCount;
    lastChoices = choices;
    lastChoiceCount = choiceCount;
    lastChoiceActive = choiceActive;
  }

  // Full-screen games drawn natively at 480x480 (view 3, Escadas): each frame is drawn off screen and copied to the
  // panel in one go (no flicker). board() holds what does not move, drawn once; frame() starts as a copy of it.
  // Both canvases use rotation 0 like the panel, so their memory has the panel's own layout.
  Arduino_GFX *board() { makeCanvases(); return bg; }
  Arduino_GFX *frame() {
    makeCanvases();
    memcpy(fg->getFramebuffer(), bg->getFramebuffer(), 480 * 480 * 2);
    return fg;
  }
  void presentFrame() {
    if (!lcd || !fg) return;
    if (choiceCount) drawChoices(fg);
    else if (nativePad) drawControls(fg);
    button(414, 8, 58, 48, "=", 0x194A, fg);
    memcpy(lcd->getFramebuffer(), fg->getFramebuffer(), 480 * 480 * 2);
    lcd->flush();
    hasFrame = true;
    lastView = 3;
  }

  // Game buttons under the picture (Jokenpo, Adivinha, Genius, Escadas...): up to 10 labels, none = 0.
  // A touch on button i gives key '1' + i. active = the one to light up (-1 none).
  void setChoices(const char *const *labels, uint8_t count, int8_t active = -1) {
    choices = count ? labels : nullptr;
    choiceCount = min<uint8_t>(count, 10);
    choiceActive = active;
  }

  void pollTouch() {
    uint32_t time = millis();
    if (!touchAddress || time - lastPoll < 15) return;
    lastPoll = time;
    uint8_t status = 0;
    if (!readRegister(0x814E, &status, 1)) { key = 0; return; }
    if (!(status & 0x80)) {
      if (time - lastTouch > 100) key = 0, touching = false;
      return;
    }
    char nextKey = 0;
    // The finger that changed the screen (picked a game in the menu...) does nothing more until it is lifted:
    // it used to start the game with a touch (Reflexo "cedo", a jump, a Jokenpo tap).
    if (!(status & 0x0F)) touching = false;
    else if (!touching) touching = true, touchView = lastView;
    if (status & 0x0F) {
      uint8_t point[4];
      if (readRegister(0x8150, point, 4)) {
        int rawX = point[0] | (point[1] << 8), rawY = point[2] | (point[3] << 8);
        if (rawX >= 0 && rawX < 480 && rawY >= 0 && rawY < 480) {
          int x = rawX, y = rawY;  // the GT911 reports panel coordinates, same as the screen at rotation 0
          if (x >= 414 && y < 64) nextKey = 'M';
          else if (lastView == 2) {
            if (y >= 430 && x < 240) nextKey = menuOffset > 0 ? 'U' : 0;
            else if (y >= 430) nextKey = menuOffset + 6 < lastCount ? 'D' : 0;
            else if (y >= 82 && y < 418) {
              int row = (y - 82) / 56;
              if (row < 6 && menuOffset + row < lastCount) {
                menuTap = menuOffset + row;
                nextKey = 'S';
              }
            }
          } else if (lastView == 3) {  // full-screen game: its buttons, the arrows, else a touch (tapKey)
            int i = choiceCount ? choiceAt(x, y) : -1;
            if (i >= 0) nextKey = '1' + i;
            else if (choiceCount) nextKey = y < 304 && tapKey == 'H' ? 'H' : 0;
            else if (nativePad && y >= 318) nextKey = controlKey(x, y);
            else nextKey = tapKey;
          } else if (lastView == 1 && choiceCount) {
            int i = choiceAt(x, y);
            nextKey = i >= 0 ? '1' + i : y < 304 ? 'H' : 0;
          } else if (lastView == 1) {
            if (x >= 400 && y >= 398) nextKey = 'C';
            else if (controlsVisible && y >= 318) nextKey = controlKey(x, y);
            else nextKey = 'H';
          } else nextKey = 'H';
        }
      }
    }
    Wire.beginTransmission(touchAddress);
    Wire.write(0x81); Wire.write(0x4E); Wire.write(0);
    Wire.endTransmission();
    if (touching && touchView != lastView) nextKey = 0;
    key = nextKey;
    lastTouch = time;
  }

  void toggleControls() { controlsVisible = !controlsVisible; }
  void setBrightness(uint8_t value) {
    ledcWrite(S3_BACKLIGHT, min(uint32_t(255), uint32_t(value) * 255 / 0xCF));
  }

 private:
  Arduino_RGB_Display *lcd = nullptr;
  Arduino_Canvas *bg = nullptr, *fg = nullptr;
  uint8_t touchAddress = 0, previous[1024] = {};
  uint32_t lastPoll = 0, lastTouch = 0;
  bool hasFrame = false, controlsVisible = false, lastControls = false, touching = false;
  uint8_t lastView = 255, touchView = 255, choiceCount = 0, lastChoiceCount = 0;
  const char *const *choices = nullptr, *const *lastChoices = nullptr;
  int8_t choiceActive = -1, lastChoiceActive = -1;
  int lastSelected = -1, lastCount = -1, menuOffset = 0;

  bool readRegister(uint16_t address, uint8_t *data, uint8_t count) {
    Wire.beginTransmission(touchAddress);
    Wire.write(address >> 8); Wire.write(address & 255);
    if (Wire.endTransmission(false) != 0) return false;
    if (Wire.requestFrom(touchAddress, count) != count) return false;
    for (uint8_t i = 0; i < count; i++) data[i] = Wire.read();
    return true;
  }

  // --- The 128x64 picture at 480x240: Scale2x twice (512x256, staircases become smooth curves) and a light-to-deep
  // blue gradient from top to bottom. Bit images in internal RAM, 32 pixels per word.
  uint32_t px1[64][4], px2[128][8], px4[256][16];

  static bool bitAt(const uint32_t *row, int x) { return row[x >> 5] >> (x & 31) & 1; }

  // 16 bits to the even bits of 32
  static uint32_t spread(uint32_t v) {
    v &= 0xFFFF;
    v = (v | v << 8) & 0x00FF00FF;
    v = (v | v << 4) & 0x0F0F0F0F;
    v = (v | v << 2) & 0x33333333;
    return (v | v << 1) & 0x55555555;
  }

  // Scale2x (EPX) on 32 pixels at a time: P with A above, B right, C left, D below; edges repeat P.
  static void scale2x(const uint32_t *src, int w, int h, uint32_t *dst) {
    int sw = w / 32, dw = sw * 2;
    for (int y = 0; y < h; y++) {
      const uint32_t *r = src + y * sw, *up = y ? r - sw : r, *dn = y < h - 1 ? r + sw : r;
      uint32_t *d0 = dst + 2 * y * dw, *d1 = d0 + dw;
      for (int i = 0; i < sw; i++) {
        uint32_t p = r[i], a = up[i], d = dn[i];
        uint32_t c = p << 1 | (i ? r[i - 1] >> 31 : p & 1);
        uint32_t b = p >> 1 | (i < sw - 1 ? r[i + 1] << 31 : p & 0x80000000u);
        uint32_t k0 = ~(c ^ a) & (c ^ d) & (a ^ b), k1 = ~(a ^ b) & (a ^ c) & (b ^ d);
        uint32_t k2 = ~(d ^ c) & (d ^ b) & (c ^ a), k3 = ~(b ^ d) & (b ^ a) & (d ^ c);
        uint32_t e0 = (a & k0) | (p & ~k0), e1 = (b & k1) | (p & ~k1);
        uint32_t e2 = (c & k2) | (p & ~k2), e3 = (d & k3) | (p & ~k3);
        d0[2 * i] = spread(e0) | spread(e1) << 1;
        d0[2 * i + 1] = spread(e0 >> 16) | spread(e1 >> 16) << 1;
        d1[2 * i] = spread(e2) | spread(e3) << 1;
        d1[2 * i + 1] = spread(e2 >> 16) | spread(e3 >> 16) << 1;
      }
    }
  }

  void smoothPicture(const uint8_t *frame, uint16_t *fb, int top) {
    memset(px1, 0, sizeof(px1));
    for (int y = 0; y < 64; y++)
      for (int x = 0; x < 128; x++)
        if (frame[x + (y / 8) * 128] & (1 << (y & 7))) px1[y][x >> 5] |= 1u << (x & 31);
    scale2x(&px1[0][0], 128, 64, &px2[0][0]);
    scale2x(&px2[0][0], 256, 128, &px4[0][0]);
    static uint16_t sx[480], sy[240], shade[240];
    static bool tables = false;
    if (!tables) {
      for (int x = 0; x < 480; x++) sx[x] = x * 512 / 480;
      for (int y = 0; y < 240; y++) {
        sy[y] = y * 256 / 240;
        int r = 19 - 12 * y / 239, g = 58 - 28 * y / 239;  // 0x9F5F at the top to 0x3BDF at the bottom
        shade[y] = r << 11 | g << 5 | 31;
      }
      tables = true;
    }
    for (int y = 0; y < 240; y++) {  // rotation 0: screen row y is panel line y
      uint16_t *line = fb + (top + y) * 480;
      const uint32_t *row = px4[sy[y]];
      const uint16_t lit = shade[y];
      for (int x = 0; x < 480; x++) line[x] = bitAt(row, sx[x]) ? lit : 0x0000;
    }
  }

  void button(int x, int y, int w, int h, const char *label, uint16_t color = 0x194A, Arduino_GFX *g = nullptr) {
    if (!g) g = lcd;
    g->fillRoundRect(x, y, w, h, 10, color);
    g->setTextColor(0xFFFF);
    g->setTextSize(2);
    g->setCursor(x + (w - strlen(label) * 12) / 2, y + (h - 16) / 2);
    g->print(label);
  }

  // The arrows and A/B (drawControls) under a finger, or 0
  char controlKey(int x, int y) {
    if (x >= 82 && x < 146 && y < 370) return 'U';
    if (x >= 8 && x < 72 && y >= 372 && y < 420) return 'L';
    if (x >= 156 && x < 220 && y >= 372 && y < 420) return 'R';
    if (x >= 82 && x < 146 && y >= 426) return 'D';
    if (x >= 338 && x < 402 && y >= 330 && y < 394) return 'A';
    if (x >= 260 && x < 324 && y >= 412) return 'B';
    return 0;
  }

  void makeCanvases() {
    if (fg) return;
    bg = new Arduino_Canvas(480, 480, lcd, 0, 0, 0);
    fg = new Arduino_Canvas(480, 480, lcd, 0, 0, 0);
    bg->begin(GFX_SKIP_OUTPUT_BEGIN);
    fg->begin(GFX_SKIP_OUTPUT_BEGIN);
  }

  void drawMenuButton() { button(414, 8, 58, 48, "="); }

  void drawControls(Arduino_GFX *g = nullptr) {
    button(82, 320, 64, 48, "^", 0x194A, g);
    button(8, 372, 64, 48, "<", 0x194A, g);
    button(82, 426, 64, 48, "v", 0x194A, g);
    button(156, 372, 64, 48, ">", 0x194A, g);
    button(338, 330, 64, 64, "A", 0x2493, g);
    button(260, 412, 64, 60, "B", 0x194A, g);
  }

  // Choice buttons: one row (up to 5, 120 px tall) or two rows of 5.
  void choiceRect(int i, int &x, int &y, int &w, int &h) {
    int perRow = choiceCount > 5 ? 5 : choiceCount, rows = choiceCount > 5 ? 2 : 1;
    w = (480 - 12 * (perRow + 1)) / perRow;
    h = rows == 1 ? 120 : 70;
    x = 12 + (i % perRow) * (w + 12);
    y = rows == 1 ? 330 : 318 + (i / perRow) * (h + 12);
  }

  int choiceAt(int px, int py) {
    for (int i = 0; i < choiceCount; i++) {
      int x, y, w, h;
      choiceRect(i, x, y, w, h);
      if (px >= x && px < x + w && py >= y && py < y + h) return i;
    }
    return -1;
  }

  void drawChoices(Arduino_GFX *g = nullptr) {
    for (int i = 0; i < choiceCount; i++) {
      int x, y, w, h;
      choiceRect(i, x, y, w, h);
      button(x, y, w, h, choices[i], i == choiceActive ? 0x2493 : 0x194A, g);
    }
  }

  // full = just entered the menu. Otherwise only the title band and the rows are repainted: clearing the whole
  // screen on every pick or page flashed it black.
  void drawMenu(const char *title, int count, int selected, const char *(*label)(int), bool full) {
    if (full) lcd->fillScreen(0x0000);
    else lcd->fillRect(0, 0, 408, 80, 0x0000);
    lcd->setTextColor(0x4F1F);
    lcd->setTextSize(3);
    lcd->setCursor(18, 18);
    lcd->print(title ? title : "MENU");
    menuOffset = selected / 6 * 6;
    char pages[12];
    snprintf(pages, sizeof(pages), "%d/%d", menuOffset / 6 + 1, max(1, (count + 5) / 6));
    lcd->setTextSize(2);
    lcd->setCursor(338, 26);
    lcd->print(pages);
    if (full) drawMenuButton();
    for (int row = 0; row < 6; row++) {
      int index = menuOffset + row, y = 82 + row * 56;
      if (index >= count) {
        lcd->fillRect(18, y, 444, 48, 0x0000);
        continue;
      }
      lcd->fillRoundRect(18, y, 444, 48, 10, index == selected ? 0x2493 : 0x1128);
      lcd->setTextColor(0xFFFF);
      lcd->setTextSize(2);
      lcd->setCursor(32, y + 16);
      if (label) lcd->print(label(index));
    }
    // Anterior / Proximo only when there is a page that way (user: no use when there are no other pages)
    lcd->fillRect(0, 424, 480, 56, 0x0000);
    if (menuOffset > 0) button(18, 430, 216, 44, "ANTERIOR");
    if (menuOffset + 6 < count) button(246, 430, 216, 44, "PROXIMO");
  }
};

S3Panel s3Panel;
bool s3MpuPresent = false, s3HardwareReady = false;
