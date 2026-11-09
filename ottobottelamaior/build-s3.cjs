// node build-s3.cjs — compile only. Uploads are a separate action.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const root = __dirname;
const cli = process.env.ARDUINO_CLI || path.join(process.env.LOCALAPPDATA, 'Programs/Arduino IDE/resources/app/lib/backend/resources/arduino-cli.exe');
const build = path.join(root, '.build', 'firmware');
fs.mkdirSync(build, { recursive: true });
const fqbn = 'esp32:esp32:esp32s3:FlashSize=16M,FlashMode=qio,PSRAM=opi,PartitionScheme=app3M_fat9M_16MB,USBMode=hwcdc,CDCOnBoot=default';
const result = spawnSync(cli, ['compile', '--jobs', '4', '--fqbn', fqbn, '--build-path', build,
  '--libraries', path.join(root, '.libraries'),
  '--libraries', path.join(process.env.USERPROFILE, 'Documents/Arduino/libraries'), root],
  { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
const log = (result.stdout || '') + '\n' + (result.stderr || '');
fs.writeFileSync(path.join(root, '.build', 'compile-s3.log'), log);
if (result.error) console.error(result.error.message);
console.log(log.split('\n').filter(line => /error:|fatal error:|Error during build|Sketch uses|Global variables|O sketch usa|Variáveis globais/.test(line)).slice(-25).join('\n'));
if (result.status === 0) console.log(`ESP32-S3 compiled: ${build}`);
process.exit(result.status || (result.error ? 1 : 0));
