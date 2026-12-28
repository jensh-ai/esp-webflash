/*
 * Remembers the last firmware in this browser. IndexedDB instead of
 * localStorage, which holds only about 5 MB of text and no binary data.
 */
const DB = "esp-webflash";
const STORE = "firmware";
const KEY = "last";

const done = request => new Promise((resolve, reject) => {
	request.onsuccess = () => resolve(request.result);
	request.onerror = () => reject(request.error);
});

async function store(mode) {
	const open = indexedDB.open(DB, 1);

	open.onupgradeneeded = () => open.result.createObjectStore(STORE);
	return (await done(open)).transaction(STORE, mode).objectStore(STORE);
}

/* firmware: { name, data, address } */
export const remember = async firmware => done((await store("readwrite")).put(firmware, KEY));
export const recall = async () => done((await store("readonly")).get(KEY));
export const forget = async () => done((await store("readwrite")).delete(KEY));
