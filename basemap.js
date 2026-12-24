// The sandbox gets only the viewport. The journal and key stay in the parent.
function attachBasemap(map) {
    const frame = document.getElementById('basemap');
    const notice = document.getElementById('mapNotice');
    map.attributionControl.addAttribution(
        '<a href="https://openfreemap.org/">OpenFreeMap</a> © ' +
        '<a href="https://openmaptiles.org/">OpenMapTiles</a> © ' +
        '<a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>');
    function sync() {
        const {lng,lat} = map.getCenter();
        // Leaflet uses a 256 px world at z0, MapLibre uses 512 px.
        frame.contentWindow.postMessage({center:[lng,lat], zoom:map.getZoom()-1}, '*');
    }
    const timeout = setTimeout(showError, 20000);
    function showError() {
        notice.hidden = false;
        notice.textContent = 'Фон карты недоступен. Проверьте интернет и поддержку WebGL 2. Таблица и точки доступны.';
    }
    window.addEventListener('message', event => {
        if (event.source !== frame.contentWindow) return;
        if (event.data === 'ready') sync();
        if (event.data === 'loaded') {
            clearTimeout(timeout);
            notice.hidden = true;
        }
        if (event.data === 'failed') showError();
    });
    map.on('move resize', sync);
    frame.srcdoc = document.getElementById('mapTemplate').innerHTML;
}
