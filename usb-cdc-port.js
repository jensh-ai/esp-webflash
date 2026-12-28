/*
 * The built-in USB serial port of Espressif chips (ESP32-C3, S3, C6, H2, ...)
 * over WebUSB, with the interface of a Web Serial port. Chrome on Android had
 * WebUSB long before it could open wired serial ports.
 */
const ESPRESSIF_VID = 0x303a;
const USB_JTAG_SERIAL_PID = 0x1001;
const CLASS_CDC_CONTROL = 0x02;
const CLASS_CDC_DATA = 0x0a;
const SET_CONTROL_LINE_STATE = 0x22;
const PACKET = 64;

export class UsbCdcPort {
	constructor(device) {
		this.device = device;
		this.readable = null;
		this.writable = null;
		this.dtr = false;
		this.rts = false;
	}

	static async requestPort() {
		return new UsbCdcPort(await navigator.usb.requestDevice({
			filters: [{ vendorId: ESPRESSIF_VID, productId: USB_JTAG_SERIAL_PID }],
		}));
	}

	getInfo() {
		return { usbVendorId: this.device.vendorId, usbProductId: this.device.productId };
	}

	/* Options like the baud rate have no meaning for a port without a UART. */
	async open() {
		const d = this.device;

		if (!d.opened)
			await d.open();
		if (!d.configuration)
			await d.selectConfiguration(1);
		this.findInterfaces();
		await d.claimInterface(this.control);
		await d.claimInterface(this.data);
		await this.setSignals({ dataTerminalReady: false, requestToSend: false });
		this.createStreams();
	}

	/* The library calls this instead of closing and reopening the port. */
	async setBaudRate() {}

	findInterfaces() {
		for (const { interfaceNumber, alternates: [alt] } of this.device.configuration.interfaces) {
			if (alt.interfaceClass === CLASS_CDC_CONTROL) {
				this.control = interfaceNumber;
			} else if (alt.interfaceClass === CLASS_CDC_DATA) {
				this.data = interfaceNumber;
				this.in = alt.endpoints.find(e => e.direction === "in").endpointNumber;
				this.out = alt.endpoints.find(e => e.direction === "out").endpointNumber;
			}
		}
		if (this.control === undefined || this.data === undefined)
			throw new Error("Das Gerät hat keine serielle USB-Schnittstelle.");
	}

	/* DTR and RTS drive reset and boot mode of the chip. */
	async setSignals({ dataTerminalReady = this.dtr, requestToSend = this.rts }) {
		this.dtr = dataTerminalReady;
		this.rts = requestToSend;
		await this.device.controlTransferOut({
			requestType: "class",
			recipient: "interface",
			request: SET_CONTROL_LINE_STATE,
			value: (this.dtr ? 1 : 0) | (this.rts ? 2 : 0),
			index: this.control,
		});
	}

	createStreams() {
		const d = this.device;
		let open = true;

		this.stop = () => { open = false; };
		this.readable = new ReadableStream({
			pull: async controller => {
				while (open) {
					let r;

					try {
						r = await d.transferIn(this.in, PACKET);
					} catch (e) {
						if (open)
							throw e;
						return;
					}
					if (r.status === "stall")
						await d.clearHalt("in", this.in);
					else if (r.data?.byteLength && open)
						return controller.enqueue(new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength));
				}
			},
			cancel: () => { open = false; },
		}, { highWaterMark: 0 });
		this.writable = new WritableStream({
			write: async chunk => {
				const r = await d.transferOut(this.out, chunk);

				if (r.status !== "ok")
					throw new Error("USB-Übertragung fehlgeschlagen: " + r.status);
			},
		});
	}

	async close() {
		this.stop?.();
		this.readable = null;
		this.writable = null;
		/* Also ends a transfer that is still waiting for data */
		if (this.device.opened)
			await this.device.close();
	}
}
