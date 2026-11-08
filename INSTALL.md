# 💾 How to install the Ottobot code on the ESP32-C3

*[Versão em português: INSTALAR.md](INSTALAR.md)*

This guide flashes the firmware onto an assembled robot (see the [assembly manual](MONTAGEM.md), in Portuguese; the [pin map](docs/montagem/mapa-de-pinos.svg) works in any language). There are two ways:

| | For | You need |
|---|---|---|
| **A. Web installer** | getting the robot working | Chrome or Edge on a computer |
| **B. Arduino IDE** | reading or changing the code | Arduino IDE 2 and 10 minutes of setup |

Both flash the same firmware. Pick **English** or **Portuguese**: it changes the texts on the robot's screen, his jokes and the app he offers for download.

> [!TIP]
> After the first install you do not need the cable any more: the app tells you when a new version is out and updates the robot over Wi-Fi.

---

## Before you start

- **An assembled robot** with a 4 MB flash ESP32-C3. The MPU6050 is optional: without it the robot works and only hides the tilt games.
- **A USB-C data cable.** Many cables only charge. If the computer does not see the board, try another cable first.
- **A computer** with Windows, macOS or Linux.

### Parts and wiring (short version)

| Part | ESP32-C3 pin |
|---|---|
| OLED 0.96" SSD1306 128×64 (I2C 0x3C) | SDA → GPIO8, SCL → GPIO9 |
| MPU6050 (I2C 0x68, optional) | SDA → GPIO8, SCL → GPIO9 (same as the screen) |
| TTP223 touch sensor | I/O → GPIO10 (hot-glued inside the head) |
| Passive buzzer | + → GPIO20 |
| All of them | VCC → 3V3, GND → GND |

The buzzer must be **passive**: an active buzzer only beeps one note and cannot play the songs.

---

## A. Web installer (easiest)

1. Open **[felipeotto20.github.io/ottobot/instalar](https://felipeotto20.github.io/ottobot/instalar/)** in **Chrome** or **Edge** on a computer. (Firefox, Safari and phones cannot flash boards.)
2. Plug the robot into the computer with the USB-C cable.
3. Click **Install in English** (or **Instalar em português**).
4. In the window that opens, pick the **USB JTAG/serial debug unit** port and click **Connect**.
5. Click **Install Ottobot**.
   - **First time:** tick **Erase device**. This clears the old program.
   - **Updating an Ottobot that already works:** do not tick it. He keeps his name, settings, coins and diary.
6. Wait for the bar to reach 100% (about 2 minutes). The robot restarts by himself, plays the intro and opens his eyes.

Done. Go to [After installing](#after-installing).

**No port shows up?**
- Try another USB cable.
- Hold the board's **BOOT** button, plug in the cable and let go. Try again. After flashing, unplug and plug the cable back in.
- On older Windows 10, install the Espressif USB driver. Windows 11, macOS and Linux need no driver.

---

## B. Arduino IDE (to change the code)

### 1. Install the Arduino IDE

Download **Arduino IDE 2** from [arduino.cc/en/software](https://www.arduino.cc/en/software) and install it.

### 2. Install the ESP32 board

1. Open **File › Preferences**.
2. In **Additional boards manager URLs**, paste:
   ```
   https://espressif.github.io/arduino-esp32/package_esp32_index.json
   ```
3. Click **OK**.
4. Open **Tools › Board › Boards Manager**, search for **esp32** and install **esp32 by Espressif Systems**, version **3.3** or newer. (Tested with 3.3.12.)

### 3. Install the libraries

Open **Tools › Manage Libraries** and install:

| Library | Author | Tested version |
|---|---|---|
| **Adafruit SSD1306** | Adafruit | 2.5.17 |
| **Adafruit GFX Library** | Adafruit | 1.12.6 |
| **FluxGarage RoboEyes** | FluxGarage | **1.1.1** |
| **MPU6050_light** | rfetick | 1.2.1 |

When the IDE asks whether to install the dependencies (Adafruit BusIO), click **Install all**.

> [!IMPORTANT]
> Use **FluxGarage RoboEyes 1.1.1**. The code uses its internals, and another version may not compile.

### 4. Download the code

1. On the [project page](https://github.com/FelipeOtto20/ottobot), click **Code › Download ZIP**.
2. Unzip it.
3. Pick the language folder:
   - **English:** `ottobot_en/ottobot_en.ino`
   - **Portuguese:** `ottobot/ottobot.ino`
4. Open that file in the Arduino IDE (**File › Open**).

> [!NOTE]
> Open the file right where it is. The `.ino` must stay next to its `.h` files (`ottobot_apk.h`, `setup_page.h`). If the IDE offers to move the file into another folder, click **Cancel**: it would move only the `.ino` and the build would fail.

### 5. Set up the board

In **Tools**, choose:

| Option | Value |
|---|---|
| **Board** | ESP32C3 Dev Module |
| **USB CDC On Boot** | Enabled |
| **Flash Size** | 4MB (32Mb) |
| **Partition Scheme** | Minimal SPIFFS (1.9MB APP with OTA/128KB SPIFFS) |
| **Port** | the robot's port (COM… on Windows, /dev/cu.usbmodem… on macOS, /dev/ttyACM… on Linux) |

Leave the other options at their defaults.

> [!WARNING]
> The **Partition Scheme** is required. The program is 1.75 MB and does not fit the default scheme. It also leaves room for updates over Wi-Fi.

### 6. Upload

1. Plug the robot into the computer with the USB-C cable.
2. Click **Upload** (the → arrow). The first build takes a few minutes.
3. Wait for **Hard resetting via RTS pin...**. The robot restarts and opens his eyes.

To check, open **Tools › Serial Monitor** at **115200**. You should see `OTTOBOT Robot v2.0 Ready!`.

**Got an error?**

| Message | What to do |
|---|---|
| `Sketch too big` or `text section exceeds available space` | Wrong Partition Scheme: choose **Minimal SPIFFS** (step 5). |
| `FluxGarage_RoboEyes.h: No such file` | Install the libraries (step 3). |
| Errors inside `FluxGarage_RoboEyes.h` | Wrong RoboEyes version: install 1.1.1. |
| `ottobot_apk.h: No such file` | The `.ino` left its folder. Open the file inside the unzipped `ottobot_en` (or `ottobot`) folder. |
| `Failed to connect to ESP32-C3` or no port | Try another cable, or hold **BOOT**, plug in, let go and upload again. |
| Uploaded, but the screen stays black | Check the SDA (GPIO8) and SCL (GPIO9) wires. |

---

## After installing

1. On your phone, join the **Ottobot-XXXX** Wi-Fi (XXXX is your robot's code). The password is **ottobot1**.
2. A page opens by itself. If it does not, turn off mobile data and go to **http://192.168.4.1**.
3. On that page, tap **Download the Android APK** and install the app (Android 12 or newer; Android asks you to allow installs from unknown sources).
4. Still on that page, pick your home Wi-Fi and type its password. The robot cheers when he connects.
5. Switch the phone back to your home Wi-Fi and open the app. It finds the robot by itself.
6. In the app, under **Settings › Robot Wi-Fi**, change the **ottobot1** password to one of your own.

> [!TIP]
> To chat with the robot through AI, create a free Gemini key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey) and paste it in **Settings › AI**.

The English robot shows temperatures in °C and the clock as month/day.

---

## Changing the code

- The Portuguese code is the original: `ottobot/ottobot.ino` (robot) and `app/` (Android app).
- The `ottobot_en/` folder and the English app are **generated**: do not edit them by hand. After changing the Portuguese code, run:
  ```
  node build-en.cjs
  ```
  The script applies the translations in `en.cjs` and `en-app.cjs` and lists the texts left untranslated. Add the missing pairs to those files.
- The app builds without Gradle, with only JDK 17+ and the Android SDK: `node build-apk.js` (Portuguese) and `node build-apk.js --en` (English). This also writes the `ottobot_apk.h` the robot serves at `/ottobot.apk`.
- From the command line, with [arduino-cli](https://arduino.github.io/arduino-cli/):
  ```
  arduino-cli compile --fqbn esp32:esp32:esp32c3:CDCOnBoot=cdc,FlashSize=4M,PartitionScheme=min_spiffs ottobot_en
  arduino-cli upload  --fqbn esp32:esp32:esp32c3:CDCOnBoot=cdc,FlashSize=4M,PartitionScheme=min_spiffs -p COM7 ottobot_en
  ```
- With the robot on Wi-Fi you can flash without a cable: in the app, **Settings › Updates › .bin file**, pick the compiled `.bin`. The password is the Ottobot network one.
