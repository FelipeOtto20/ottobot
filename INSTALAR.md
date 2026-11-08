# 💾 Como instalar o código do Ottobot na ESP32-C3

*[English version: INSTALL.md](INSTALL.md)*

Este guia grava o firmware no robô montado (veja o [manual de montagem](MONTAGEM.md)). São dois caminhos:

| | Para quem | Precisa de |
|---|---|---|
| **A. Instalador web** | quem só quer o robô funcionando | Chrome ou Edge num computador |
| **B. Arduino IDE** | quem quer ver ou mudar o código | Arduino IDE 2 e 10 minutos de configuração |

Os dois gravam o mesmo firmware. Escolha **português** ou **inglês**: muda os textos na telinha do robô, as piadas e o app que ele oferece para baixar.

> [!TIP]
> Depois da primeira instalação, você não precisa mais de cabo: o app avisa quando sai versão nova e atualiza o robô pelo Wi-Fi.

---

## Antes de começar

- **Robô montado**, com a ESP32-C3 de 4 MB de flash. O MPU6050 é opcional: sem ele, o robô funciona e só esconde os jogos de inclinar.
- **Cabo USB-C de dados.** Muitos cabos só carregam. Se o computador não reconhece a placa, troque o cabo primeiro.
- **Computador** com Windows, macOS ou Linux.

---

## A. Instalador web (mais fácil)

1. Abra **[felipeotto20.github.io/ottobot/instalar](https://felipeotto20.github.io/ottobot/instalar/)** no **Chrome** ou no **Edge** de um computador. (Firefox, Safari e celular não conseguem gravar placas.)
2. Ligue o robô no computador com o cabo USB-C.
3. Clique em **Instalar em português** (ou **Install in English**).
4. Na janela que abre, escolha a porta **USB JTAG/serial debug unit** e clique em **Conectar**.
5. Clique em **Install Ottobot**.
   - **Primeira vez:** marque **Erase device** (apagar a placa). Isso limpa o programa antigo.
   - **Atualizando um Ottobot que já funciona:** não marque. Assim ele guarda nome, ajustes, moedas e diário.
6. Espere a barra chegar a 100% (uns 2 minutos). O robô reinicia sozinho, mostra a abertura e abre os olhos.

Pronto. Siga para [Depois de instalar](#depois-de-instalar).

**A porta não aparece?**
- Troque o cabo USB.
- Segure o botão **BOOT** da placa, ligue o cabo e solte o botão. Tente de novo. Depois de gravar, desligue e ligue o cabo.
- No Windows 10 antigo, instale o driver USB da Espressif. No Windows 11, macOS e Linux não precisa de driver.

---

## B. Arduino IDE (para mexer no código)

### 1. Instale o Arduino IDE

Baixe o **Arduino IDE 2** em [arduino.cc/en/software](https://www.arduino.cc/en/software) e instale.

### 2. Instale a placa ESP32

1. Abra **Arquivo › Preferências**.
2. Em **URLs adicionais para Gerenciadores de Placas**, cole:
   ```
   https://espressif.github.io/arduino-esp32/package_esp32_index.json
   ```
3. Clique em **OK**.
4. Abra **Ferramentas › Placa › Gerenciador de Placas**, procure **esp32** e instale **esp32 by Espressif Systems**, versão **3.3** ou mais nova. (Testado com a 3.3.12.)

### 3. Instale as bibliotecas

Abra **Ferramentas › Gerenciar Bibliotecas** e instale:

| Biblioteca | Autor | Versão testada |
|---|---|---|
| **Adafruit SSD1306** | Adafruit | 2.5.17 |
| **Adafruit GFX Library** | Adafruit | 1.12.6 |
| **FluxGarage RoboEyes** | FluxGarage | **1.1.1** |
| **MPU6050_light** | rfetick | 1.2.1 |

Quando o IDE perguntar se instala as dependências (Adafruit BusIO), clique em **Instalar tudo**.

> [!IMPORTANT]
> Use a **FluxGarage RoboEyes 1.1.1**. O código usa partes internas dela, e outra versão pode não compilar.

### 4. Baixe o código

1. Na [página do projeto](https://github.com/FelipeOtto20/ottobot), clique em **Code › Download ZIP**.
2. Descompacte o ZIP.
3. Escolha a pasta do idioma:
   - **Português:** `ottobot/ottobot.ino`
   - **Inglês:** `ottobot_en/ottobot_en.ino`
4. Abra esse arquivo no Arduino IDE (**Arquivo › Abrir**).

> [!NOTE]
> Abra o arquivo direto na pasta dele. O `.ino` precisa ficar junto dos arquivos `.h` (`ottobot_apk.h`, `setup_page.h`). Se o IDE oferecer mover o arquivo para outra pasta, clique em **Cancelar**: ele moveria só o `.ino` e a compilação falharia.

### 5. Configure a placa

Em **Ferramentas**, escolha:

| Opção | Valor |
|---|---|
| **Placa** | ESP32C3 Dev Module |
| **USB CDC On Boot** | Enabled |
| **Flash Size** | 4MB (32Mb) |
| **Partition Scheme** | Minimal SPIFFS (1.9MB APP with OTA/128KB SPIFFS) |
| **Porta** | a porta do robô (COM… no Windows, /dev/cu.usbmodem… no macOS, /dev/ttyACM… no Linux) |

As outras opções ficam no padrão.

> [!WARNING]
> O **Partition Scheme** é obrigatório. O programa tem 1,75 MB e não cabe no esquema padrão. Ele também deixa espaço para a atualização pelo Wi-Fi.

### 6. Grave

1. Ligue o robô no computador com o cabo USB-C.
2. Clique em **Carregar** (a seta →). A primeira compilação demora alguns minutos.
3. Espere a mensagem **Hard resetting via RTS pin...**. O robô reinicia e abre os olhos.

Para conferir, abra **Ferramentas › Monitor Serial** em **115200**. Deve aparecer `OTTOBOT Robot v2.0 Ready!`.

**Deu erro?**

| Mensagem | O que fazer |
|---|---|
| `Sketch too big` ou `text section exceeds available space` | Partition Scheme errado: escolha **Minimal SPIFFS** (passo 5). |
| `FluxGarage_RoboEyes.h: No such file` | Instale as bibliotecas (passo 3). |
| Erros dentro de `FluxGarage_RoboEyes.h` | Versão errada da RoboEyes: instale a 1.1.1. |
| `ottobot_apk.h: No such file` | O `.ino` saiu da pasta dele. Abra o arquivo dentro da pasta `ottobot` (ou `ottobot_en`) descompactada. |
| `Failed to connect to ESP32-C3` ou porta não aparece | Troque o cabo, ou segure **BOOT**, ligue o cabo, solte e grave de novo. |
| Gravou, mas a tela fica preta | Confira as ligações SDA (GPIO8) e SCL (GPIO9) no [manual de montagem](MONTAGEM.md). |

---

## Depois de instalar

1. No celular, conecte no Wi-Fi **Ottobot-XXXX** (XXXX é o código do seu robô). A senha é **ottobot1**.
2. Uma página abre sozinha. Se não abrir, desligue os dados móveis e acesse **http://192.168.4.1**.
3. Na página, toque em **Baixar APK para Android** e instale o app (Android 12 ou mais novo; o Android pede para permitir instalar de fontes desconhecidas).
4. Ainda na página, escolha o Wi-Fi da sua casa e digite a senha. O robô comemora quando conecta.
5. Volte o celular para o Wi-Fi de casa e abra o app. Ele acha o robô sozinho.
6. No app, em **Ajustes › Wi-Fi do robô**, troque a senha **ottobot1** por uma sua.

> [!TIP]
> Para conversar com o robô por IA, crie uma chave grátis do Gemini em [aistudio.google.com/apikey](https://aistudio.google.com/apikey) e cole em **Ajustes › Inteligência**.

---

## Para quem vai mudar o código

- O código-fonte em português é o original: `ottobot/ottobot.ino` (robô) e `app/` (app Android).
- A pasta `ottobot_en/` e o app em inglês são **gerados**: não edite à mão. Depois de mudar o código em português, rode:
  ```
  node build-en.cjs
  ```
  O script aplica as traduções de `en.cjs` e `en-app.cjs` e lista os textos que ficaram sem tradução. Acrescente os pares que faltarem nesses arquivos.
- O app é montado sem Gradle, só com o JDK 17+ e o Android SDK: `node build-apk.js` (português) e `node build-apk.js --en` (inglês). Isso também gera o `ottobot_apk.h` que o robô serve em `/ottobot.apk`.
- Pela linha de comando, com o [arduino-cli](https://arduino.github.io/arduino-cli/):
  ```
  arduino-cli compile --fqbn esp32:esp32:esp32c3:CDCOnBoot=cdc,FlashSize=4M,PartitionScheme=min_spiffs ottobot
  arduino-cli upload  --fqbn esp32:esp32:esp32c3:CDCOnBoot=cdc,FlashSize=4M,PartitionScheme=min_spiffs -p COM7 ottobot
  ```
- Com o robô no Wi-Fi, dá para gravar sem cabo: no app, **Ajustes › Atualizações › Arquivo .bin**, escolha o `.bin` compilado. A senha é a da rede Ottobot.
