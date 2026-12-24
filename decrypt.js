'use strict';
async function readLog(bytes, pem, progress) {
    if (!globalThis.crypto?.subtle) throw Error('Web Crypto недоступен. Откройте файл в Chrome.');
    if (bytes.length < 256) throw Error('Пустой или неполный журнал.');
    let key;
    try {
        const base64 = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----|\s/g, '');
        const der = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
        key = await crypto.subtle.importKey('pkcs8', der,
            {name:'RSA-OAEP', hash:'SHA-256'}, false, ['decrypt']);
    } catch {
        throw Error('Нужен приватный RSA-ключ в формате PKCS#8 PEM.');
    }
    const rows = [], decoder = new TextDecoder();
    const blocks = Math.floor(bytes.length / 256);
    let errors = 0;
    for (let i = 0; i < blocks; i++) {
        try {
            const plain = await crypto.subtle.decrypt('RSA-OAEP', key, bytes.subarray(i*256, i*256+256));
            const [version, bssid, power, y, x, height, time, ...name] = decoder.decode(plain).split('\t');
            const lat = Number(y), lng = Number(x), rssi = Number(power);
            if (version !== 'W1' || !name.length || !Number.isFinite(rssi) ||
                !(Math.abs(lat)<=90 && Math.abs(lng)<=180)) throw Error();
            rows.push({bssid,rssi,lat,lng,height,time,ssid:name.join('\t') || '(скрытая)'});
        } catch {
            errors++;
        }
        if (i%100 === 0) progress(i+1, blocks);
    }
    if (!rows.length) throw Error('Не удалось прочитать журнал. Проверьте ключ и файл.');
    return {rows, errors, tail:bytes.length%256};
}
