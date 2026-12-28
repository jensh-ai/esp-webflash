import { ESPLoader, Transport } from "./esptool.js";

const IMAGE_MAGIC = 0xe9;
const CHIP_IDS = { 0: "ESP32", 2: "ESP32-S2", 5: "ESP32-C3", 9: "ESP32-S3", 12: "ESP32-C2", 13: "ESP32-C6", 16: "ESP32-H2" };

/* Name of the chip an image was built for, or null if it is not an image */
export function imageChip(image) {
	if (image.length < 24 || image[0] !== IMAGE_MAGIC)
		return null;
	return CHIP_IDS[image[12] | image[13] << 8] ?? "einen unbekannten Chip";
}

/* Only boards with a USB-UART chip have a real baud rate worth raising. */
const baudrate = port => port.getInfo().usbVendorId === 0x303a ? 115200 : 460800;

/* Write the image and start it. The port is closed afterwards. */
export async function flash(port, image, address, { log, progress }) {
	const transport = new Transport(port, false);
	const terminal = { clean() {}, writeLine: log, write: log };

	try {
		const loader = new ESPLoader({ transport, baudrate: baudrate(port), terminal });
		const chip = await loader.main("default_reset");
		const wanted = imageChip(image);

		if (wanted && !chip.startsWith(wanted))
			throw new Error(`Die Datei ist für ${wanted}, angeschlossen ist ${chip}.`);
		await loader.writeFlash({
			fileArray: [{ data: image, address }],
			flashMode: "keep",
			flashFreq: "keep",
			flashSize: "keep",
			eraseAll: false,
			compress: true,
			reportProgress: (_, written, total) => progress(written / total),
		});
		await loader.after("hard_reset");
		return chip;
	} finally {
		await transport.disconnect().catch(() => {});
	}
}
