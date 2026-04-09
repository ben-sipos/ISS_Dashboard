# ISS Live Tracker

A static, GitHub Pages-friendly dashboard that tracks the International Space Station in real time.

## Features

- Live ISS position on an interactive world map
- Current ISS crew list
- Orbital telemetry including altitude, velocity, visibility, footprint, orbital period, and mean motion
- Past and future ground track rendered from timestamp-based orbit samples
- Responsive layout for desktop and mobile

## Live Data Sources

- `https://api.wheretheiss.at/v1/satellites/25544`
- `https://api.wheretheiss.at/v1/satellites/25544/positions`
- `https://ll.thespacedevs.com/2.3.0/expeditions/?format=json&mode=detailed&is_active=true&space_station=4`

## Local Preview

Because the page fetches remote APIs, preview it through a local web server instead of opening `index.html` directly from disk.

If you have Python installed:

```powershell
python -m http.server 8000
```

Then open `http://localhost:8000`.

## GitHub Pages Deployment

1. Create a new GitHub repository.
2. Upload the contents of this folder.
3. In GitHub, open `Settings` -> `Pages`.
4. Set the source to `Deploy from a branch`.
5. Choose the `main` branch and the `/(root)` folder.
6. Save, then wait for GitHub Pages to publish the site.

## Project Structure

- `index.html` - page structure
- `styles.css` - styling and responsive layout
- `app.js` - live data fetching, map logic, and rendering
