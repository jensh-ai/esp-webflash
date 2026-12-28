# esp-webflash

**Open the app: [jensh-ai.github.io/esp-webflash](https://jensh-ai.github.io/esp-webflash/)**

Flashes ESP32 boards from the browser, on an Android phone as well as on a PC.
Nothing to install, and the firmware is not uploaded anywhere.

- Select a `.bin` and its flash address. A complete image (made with
  `esptool.py merge_bin`) goes to `0x0`.
- The page checks that the image was built for the connected chip.
- The last firmware and its address are remembered in the browser until you
  press "Datei vergessen".
- Afterwards it can show the serial log of the board.

## Connection

| | Where | Boards |
|---|---|---|
| WebUSB | Chrome on Android | built-in USB: ESP32-C3, S3, C6, H2 |
| Web Serial | Chrome, Edge and Firefox on a PC | all, also with a USB-UART chip |

The page picks the usual one for the device; it can be changed. On a PC the
driver of the operating system owns the port, so WebUSB normally fails there.
On Linux the user must be in the group `dialout`.

If the chip does not answer: hold BOOT, press RESET briefly, release BOOT and
try again.

## Files

- `usb-cdc-port.js`: the built-in USB serial port over WebUSB, with the
  interface of a Web Serial port
- `flasher.js`: check and write an image
- `store.js`: remember the last firmware (IndexedDB)
- `app.js`, `index.html`: user interface
- `esptool.js`: [esptool-js](https://github.com/espressif/esptool-js) 0.8.1 by
  Espressif, unchanged (Apache 2.0, see `esptool.LICENSE`)

There is no build step. For local tests: `python3 -m http.server`, then open
`http://localhost:8000`.
