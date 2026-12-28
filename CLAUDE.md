# esp-webflash

- Static page without build step, published by GitHub Pages from `main`
- German UI, English code, comments and README; tab indentation
- `esptool.js` is the unchanged bundle of esptool-js; adapt it only by
  updating the version
- `usb-cdc-port.js` must keep the interface of a Web Serial port, the library
  uses it as such
- Ask for the port directly in the click handler, before any other `await`
