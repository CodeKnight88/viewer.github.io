'use strict';
const signalScale = [
    [-40, '#D4142B'],
    [-50, '#F4511E'],
    [-60, '#FF9800'],
    [-70, '#F2CE00'],
    [-80, '#A3CF24'],
    [-90, '#44B63B'],
    [-Infinity, '#00843D']
];

function signalColor(rssi) {
    return signalScale.find(([minimum]) => rssi >= minimum)[1];
}

signalScale.forEach(([minimum, color], i) => {
    const item = document.createElement('span');
    item.style.setProperty('--signal', color);
    const upper = i ? signalScale[i - 1][0] : null;
    item.textContent = !i ? '≥ ' + minimum : !Number.isFinite(minimum)
        ? '< ' + upper : (upper - 1) + '…' + minimum;
    document.getElementById('signalLegend').append(item);
});

const el = id => document.getElementById(id);
const filter = el('filter'), statusLine = el('status'), button = el('open');
let rows = [], map, layer;
const dialog = el('networks');
let selected = new Set(), draft = new Set(), networks = new Map();

function indexNetworks(records) {
    const counts = new Map();
    for (const {bssid,ssid} of records) {
        const item = counts.get(bssid) || {bssid,ssid,count:0};
        item.count++;
        if (ssid !== '(скрытая)') item.ssid = ssid;
        counts.set(bssid,item);
    }
    return new Map([...counts].sort(([,a],[,b]) =>
        b.count - a.count || a.ssid.localeCompare(b.ssid)));
}

function updateSelection() {
    el('selection').textContent = 'Выбрано: '+draft.size+' из '+networks.size;
    el('clear').disabled = !draft.size;
}

function showChoices() {
    const query = el('search').value.trim().toLowerCase();
    const list = el('choices');
    list.replaceChildren();
    for (const {ssid,bssid,count} of networks.values()) {
        if (!(ssid+' '+bssid).toLowerCase().includes(query)) continue;
        const label = document.createElement('label');
        const check = document.createElement('input');
        check.type = 'checkbox';
        check.checked = draft.has(bssid);
        check.onchange = () => {
            if (check.checked) draft.add(bssid);
            else draft.delete(bssid);
            updateSelection();
        };
        const name = document.createElement('span');
        name.textContent = ssid;
        const address = document.createElement('code');
        address.textContent = bssid;
        name.append(address);
        const amount = document.createElement('strong');
        amount.textContent = count+' шт.';
        label.append(check,name,amount);
        list.append(label);
    }
    if (!list.childElementCount) list.textContent = 'Сети не найдены';
    list.scrollTop = 0;
    updateSelection();
}

function applySelection(values) {
    selected = new Set(values);
    el('reset').hidden = !selected.size;
    filter.querySelector('option:disabled')?.remove();
    if (selected.size > 1) {
        const multi = new Option('Выбрано сетей: '+selected.size, 'multiple');
        multi.disabled = true;
        filter.add(multi);
        filter.value = multi.value;
    } else {
        filter.value = selected.values().next().value || '';
    }
    render();
}

el('choose').onclick = () => {
    draft = new Set(selected);
    el('search').value = '';
    showChoices();
    dialog.showModal();
};
el('search').oninput = showChoices;
el('cancel').onclick = () => dialog.close();
el('clear').onclick = () => { draft.clear(); showChoices(); };
el('apply').onclick = () => { dialog.close(); applySelection(draft); };
el('reset').onclick = () => applySelection([]);


window.addEventListener('load', () => {
    if (!window.L) {
        el('mapNotice').hidden = true;
        el('map').className = 'offline';
        el('map').textContent = 'Leaflet недоступен. Таблица работает без карты.';
        return;
    }
    map = L.map('map', {
        preferCanvas:true, minZoom:1, maxZoom:19, zoomAnimation:false,
        maxBounds:[[-85.05112878,-Infinity],[85.05112878,Infinity]], maxBoundsViscosity:1
    }).setView([0,0],2);
    attachBasemap(map);
    layer = L.layerGroup().addTo(map);
    render();
});

function render() {
    layer?.clearLayers();
    const groups = new Map(), body = document.querySelector('tbody');
    body.replaceChildren();
    let total = 0, missing = 0;
    for (const r of rows) {
        if (selected.size && !selected.has(r.bssid)) continue;
        total++;
        const tr = body.insertRow();
        for (const v of [r.time,r.ssid,r.bssid,r.rssi,r.lat,r.lng,r.height]) tr.insertCell().textContent = v;
        if (!r.lat && !r.lng) { missing++; continue; }
        const id = [r.lat,r.lng].join(',');
        if (!groups.has(id)) groups.set(id,[]);
        groups.get(id).push(r);
    }
    el('count').textContent = 'Измерений: '+total+'   ·   Позиций: '+groups.size+'   ·   Без GPS: '+missing;
    if (!map) return;
    const bounds = L.latLngBounds([]);
    const popupWidth = Math.max(1, Math.min(270, map.getSize().x - 64));
    for (const group of groups.values()) {
        group.sort((a,b)=>b.rssi-a.rssi);
        const {lat,lng,rssi} = group[0];
        bounds.extend([lat,lng]);
        const fillColor = signalColor(rssi);
        L.circleMarker([lat,lng], {radius:8,color:'white',weight:2,fillColor,fillOpacity:.95})
            .bindTooltip(rssi+' dBm · '+group.length+' изм.')
            .bindPopup(()=>{
                const box = document.createElement('div');
                box.className = 'popup';
                box.textContent = group.map(r=>r.ssid+' · '+r.rssi+' dBm\n'+r.bssid+'\n'+r.time+' UTC · '+r.height+' м').join('\n\n');
                return box;
            }, {minWidth:popupWidth, maxWidth:popupWidth, maxHeight:230}).addTo(layer);
    }
    if (bounds.isValid()) map.fitBounds(bounds,{padding:[20,20],maxZoom:18});
}
filter.onchange = () => applySelection(filter.value ? [filter.value] : []);
button.onclick = async () => {
    const file = el('log').files[0], privateFile = el('key').files[0];
    if (!file || !privateFile) { statusLine.textContent = 'Выберите журнал и приватный ключ.'; return; }
    button.disabled = true;
    rows = [];
    networks.clear();
    selected.clear();
    draft.clear();
    el('choices').replaceChildren();
    el('choose').disabled = true;
    el('reset').hidden = true;
    filter.replaceChildren(new Option('Все BSSID',''));
    render();
    try {
        const result = await readLog(new Uint8Array(await file.arrayBuffer()), await privateFile.text(),
            (i,n)=>statusLine.textContent='Расшифровка '+i+' / '+n);
        rows = result.rows;
        networks = indexNetworks(rows);
        for (const {bssid,ssid,count} of networks.values())
            filter.add(new Option(ssid+' · '+bssid+' · '+count+' шт.',bssid));
        el('choose').disabled = !networks.size;
        render();
        statusLine.textContent = 'Прочитано: '+rows.length+' · Сетей: '+networks.size+
            (result.errors ? ' · Не расшифровано: '+result.errors : '')+
            (result.tail ? ' · Неполная последняя запись' : '');
    } catch (error) {
        statusLine.textContent = error.message;
    } finally {
        el('key').value = '';
        button.disabled = false;
    }
};
