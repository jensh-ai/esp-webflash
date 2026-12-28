import { flash, imageChip } from "./flasher.js";
import { forget, recall, remember } from "./store.js";
import { UsbCdcPort } from "./usb-cdc-port.js";

const $ = id => document.getElementById(id);
const decoder = new TextDecoder();
const MAX_LOG = 60000;

/*
 * On a PC the operating system's driver owns the port, so only Web Serial gets
 * to it. On Android WebUSB is the reliable way.
 */
const preferUsb = navigator.usb && (/Android/.test(navigator.userAgent) || !navigator.serial);
const supported = Boolean(navigator.usb || navigator.serial);

let image = null;
let imageName = "";
let port = null;
let reader = null;

function log(text) {
	const box = $("log");
	const atEnd = box.scrollTop + box.clientHeight > box.scrollHeight - 30;

	box.textContent = (box.textContent + text).slice(-MAX_LOG);
	if (atEnd)
		box.scrollTop = box.scrollHeight;
}

function status(text, kind = "") {
	$("status").textContent = text;
	$("status").className = kind;
}

function buttons(busy) {
	$("flash").disabled = busy || !image || !supported;
	$("monitor").disabled = busy || !supported;
	$("file").disabled = $("way").disabled = $("forget").disabled = busy;
	$("monitor").textContent = reader ? "Log stoppen" : "Log anzeigen";
}

async function choosePort() {
	if (!port)
		port = $("way").value === "usb" ? await UsbCdcPort.requestPort() : await navigator.serial.requestPort();
	return port;
}

function explain(error) {
	if (error.name === "NotFoundError")
		return "Kein Gerät ausgewählt.";
	if (/claim|access|open/i.test(error.message))
		return "Der USB-Anschluss ist belegt oder gesperrt. Schließ andere Apps, die ihn nutzen, zieh das Kabel ab und steck es neu ein. (" + error.message + ")";
	return error.message + " Falls der Chip nicht antwortet: BOOT gedrückt halten, kurz RESET drücken, BOOT loslassen und noch einmal versuchen.";
}

function address() {
	const n = Number($("address").value.trim());

	if (!Number.isInteger(n) || n < 0 || n % 4096)
		throw new Error("Die Adresse muss ein Vielfaches von 0x1000 sein.");
	return n;
}

async function stopMonitor() {
	const r = reader;

	reader = null;
	if (!r)
		return;
	await port.close().catch(() => {});	/* WebUSB: ends the waiting transfer */
	await r.cancel().catch(() => {});
	await port.close().catch(() => {});	/* Web Serial: needs the reader gone */
	buttons(false);
}

async function startMonitor() {
	await port.open({ baudRate: 115200 });
	const r = reader = port.readable.getReader();

	buttons(false);
	status("Log läuft.");
	try {
		while (reader === r) {
			const { value, done } = await r.read();

			if (done)
				break;
			/* Without color codes */
			log(decoder.decode(value, { stream: true }).replace(/\x1b\[[0-9;]*m/g, "").replace(/\r/g, ""));
		}
	} catch (e) {
		if (reader === r)
			status("Verbindung unterbrochen: " + e.message, "bad");
	}
	try { r.releaseLock(); } catch {}
	if (reader === r) {
		reader = null;
		await port.close().catch(() => {});
	}
	buttons(false);
}

function useImage(name, data, stored) {
	const chip = imageChip(data);

	image = data;
	$("name").textContent = `${name}, ${Math.round(data.length / 1024)} KB` + (chip ? `, für ${chip}` : "") + (stored ? ". Gemerkt vom letzten Mal." : "");
	$("forget").hidden = false;
	status(chip ? "Bereit zum Flashen." : "Das sieht nicht nach einer ESP-Firmware aus. Prüf die Datei und die Adresse.", chip ? "" : "bad");
	buttons(false);
}

const save = () => remember({ name: imageName, data: image, address: $("address").value }).catch(() => {});

$("file").onchange = async e => {
	const f = e.target.files[0];

	if (!f)
		return;
	imageName = f.name;
	useImage(f.name, new Uint8Array(await f.arrayBuffer()), false);
	save();
};

$("address").onchange = () => image && save();

$("forget").onclick = async () => {
	await forget().catch(() => {});
	image = null;
	$("file").value = $("name").textContent = "";
	$("forget").hidden = true;
	status("Wähl zuerst eine Datei.");
	buttons(false);
};

$("way").onchange = async () => {
	await stopMonitor();
	port = null;
};

$("flash").onclick = async () => {
	let lock = null;

	try {
		const at = address();

		await choosePort();	/* first, it needs the click */
		await stopMonitor();
		buttons(true);
		$("bar").value = 0;
		$("bar").hidden = false;
		status("Verbinde …");
		lock = await navigator.wakeLock?.request("screen").catch(() => null);
		const chip = await flash(port, image, at, {
			log: t => log(t + "\n"),
			progress: p => {
				$("bar").value = p;
				status(`Schreibe … ${Math.round(p * 100)} %`);
			},
		});
		status(`Fertig. ${chip} startet neu. Bleibt er stumm, drück einmal RESET.`, "good");
		log("--- Neustart ---\n");
	} catch (e) {
		status(explain(e), "bad");
		log("Fehler: " + e.message + "\n");
		port = null;
	}
	lock?.release();
	buttons(false);
};

$("monitor").onclick = async () => {
	if (reader) {
		await stopMonitor();
		status("Log gestoppt.");
		return;
	}
	try {
		await choosePort();
		await startMonitor();
	} catch (e) {
		status(explain(e), "bad");
		port = null;
		buttons(false);
	}
};

$("copy").onclick = async () => {
	await navigator.clipboard.writeText($("log").textContent);
	$("copy").textContent = "Kopiert";
	setTimeout(() => { $("copy").textContent = "Log kopieren"; }, 1500);
};

for (const api of [navigator.usb, navigator.serial])
	api?.addEventListener("disconnect", () => { port = null; reader = null; buttons(false); });

if (!supported)
	status("Dieser Browser kann nicht auf USB zugreifen. Nimm Chrome.", "bad");
$("way").value = preferUsb ? "usb" : "serial";
$("way").querySelector("[value=usb]").disabled = !navigator.usb;
$("way").querySelector("[value=serial]").disabled = !navigator.serial;
buttons(false);

recall().then(saved => {
	if (!saved || image)
		return;
	imageName = saved.name;
	$("address").value = saved.address;
	useImage(saved.name, saved.data, true);
}).catch(() => {});
