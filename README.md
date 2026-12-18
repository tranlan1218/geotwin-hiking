# GeoTwin HIKING

Hiking planner on real 3D terrain of Hallasan (Jeju) and Namsan (Seoul), built with **Three.js**. It grew out of [GeoTwin Explorer](https://github.com/tranlan1218/geotwin-explorer) and adds trails, an elevation profile and sunlight along the route. Static site, no backend.

**🔗 Live demo:** https://tranlan1218.github.io/geotwin-hiking/
**👤 Author:** Lan Tran-Thi Ngoc

---

## Features

- **Sample trails** — 8 Hallasan routes (Seongpanak, Gwaneumsa, Yeongsil, Eorimok, Donnaeko, Eoseungsaengak and two traverses) and 3 Namsan routes, from OpenStreetMap.
- **Your own GPX** — tracks and routes; a track on the other sample mountain switches the map.
- **Elevation profile** — distance, height, slope and arrival time; hover or play to follow the hiker on the 3D line. CSV export.
- **Sunlight on the trail** — sunrise, sunset and dusk for any date, and the time direct sun leaves each point of the trail, with ridges and the sea horizon taken into account.
- **Walking plan** — start time, pace and return trip; tells you whether you are back before sunset.
- **Golden Sky** — sky, haze and mountain shadows that follow the real sun at the time on the route.
- **Satellite basemap** — Esri World Imagery around the DEM on public relief, joined to the DEM edge.
- **Terrain tools from GeoTwin Explorer** — satellite, wireframe and elevation colormaps, vertical exaggeration, compass and axis gizmo, DEM upload (GeoTIFF or JSON), PNG/STL export.

## Limits

- Walking time is an estimate without breaks: 4 km/h on the flat, plus 1 h per 600 m up and 1 h per 1500 m down, divided by the pace.
- Sunlight uses the relief only, not trees, buildings or weather.
- Hallasan trails close hours before sunset and some summit routes need booking. Check the [official entry times](https://www.jeju.go.kr/hallasan/index.htm) before you go.

## Project structure

```
.
├── index.html            # markup + UI panel
├── style.css             # dark "control room" UI theme
├── main.js               # Three.js scene, camera, terrain mesh, gizmo, compass, UI logic
├── hiking.js             # GPX, elevation profile, sun on the trail
├── routes.js             # sample trails (OpenStreetMap, ODbL)
├── golden-sky.js         # sky, haze and light (GLSL)
├── basemap.js            # satellite basemap and relief around the DEM
├── dem-upload.js         # reads uploaded GeoTIFF / JSON DEMs
├── data.js               # elevation grids and extents for Hallasan & Namsan (~5 MB)
├── hallasan_texture.png  # satellite texture for Hallasan
└── namsan_texture.png    # satellite texture for Namsan
```

## Run locally

```bash
python -m http.server 8080
```

Then open `http://localhost:8080`. A local server is needed: browsers block some files under `file://`.

## Credits

Sample hiking routes: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), Open Database License (ODbL).

Basemap: Powered by Esri. Imagery: Esri, Maxar, Earthstar Geographics, and the GIS User Community. Relief around the DEM: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen; SRTM and other sources). Projections: [proj4js](https://github.com/proj4js/proj4js) (MIT), loaded from jsDelivr.

GeoTIFF reading: [geotiff.js](https://github.com/geotiffjs/geotiff.js) (MIT), loaded from jsDelivr.

Sky, haze and time-of-day colours adapted from [golden-line](https://github.com/StarKnightt/golden-line) by Prasenjit (StarKnightt), MIT License. See `THIRD_PARTY_LICENSES.txt`.

## License

MIT
