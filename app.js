const CONFIG = {
  issEndpoint: "https://api.wheretheiss.at/v1/satellites/25544",
  crewEndpoint: "https://ll.thespacedevs.com/2.3.0/expeditions/?format=json&mode=detailed&is_active=true&space_station=4",
  openNotifyCrewEndpoint: "http://api.open-notify.org/astros.json",
  groundTrackSamples: 25,
  updateIntervalMs: 10000,
  groundTrackMinutes: 45,
  defaultOrbitMinutes: 92.68
};

const elements = {
  statusBadge: document.getElementById("statusBadge"),
  lastUpdated: document.getElementById("lastUpdated"),
  latitude: document.getElementById("latitude"),
  longitude: document.getElementById("longitude"),
  altitude: document.getElementById("altitude"),
  velocity: document.getElementById("velocity"),
  visibility: document.getElementById("visibility"),
  footprint: document.getElementById("footprint"),
  orbitalPeriod: document.getElementById("orbitalPeriod"),
  meanMotion: document.getElementById("meanMotion"),
  crewCount: document.getElementById("crewCount"),
  crewList: document.getElementById("crewList")
};

const map = L.map("map", {
  worldCopyJump: true,
  zoomControl: true,
  minZoom: 2,
  maxZoom: 6,
  zoomSnap: 0.5
}).setView([20, 0], 2.5);

L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
}).addTo(map);

const issIcon = L.divIcon({
  className: "",
  html: '<div class="iss-icon" aria-hidden="true"></div>',
  iconSize: [18, 18],
  iconAnchor: [9, 9]
});

const currentMarker = L.marker([0, 0], { icon: issIcon }).addTo(map);
const futureTrack = L.polyline([], {
  color: "#58e1ff",
  weight: 3,
  opacity: 0.95
}).addTo(map);
const pastTrack = L.polyline([], {
  color: "#a3ffb8",
  weight: 3,
  opacity: 0.85,
  dashArray: "10 10"
}).addTo(map);

let updateTimer = null;

function formatDegrees(value, positiveLabel, negativeLabel) {
  const suffix = value >= 0 ? positiveLabel : negativeLabel;
  return `${Math.abs(value).toFixed(2)} deg ${suffix}`;
}

function formatKm(value) {
  return `${value.toFixed(0)} km`;
}

function formatKmh(value) {
  return `${value.toFixed(0)} km/h`;
}

function formatMinutes(value) {
  return `${value.toFixed(2)} min`;
}

function formatMeanMotion(periodMinutes) {
  const orbitsPerDay = 1440 / periodMinutes;
  return `${orbitsPerDay.toFixed(2)} orbits/day`;
}

function setStatus(message, isError = false) {
  elements.statusBadge.textContent = message;
  elements.statusBadge.style.color = isError ? "var(--danger)" : "var(--accent-strong)";
}

function updateMetrics(data) {
  const orbitalPeriod = data.orbital_period || CONFIG.defaultOrbitMinutes;

  elements.latitude.textContent = formatDegrees(data.latitude, "N", "S");
  elements.longitude.textContent = formatDegrees(data.longitude, "E", "W");
  elements.altitude.textContent = formatKm(data.altitude);
  elements.velocity.textContent = formatKmh(data.velocity);
  elements.visibility.textContent = data.visibility || "Unknown";
  elements.footprint.textContent = formatKm(data.footprint);
  elements.orbitalPeriod.textContent = formatMinutes(orbitalPeriod);
  elements.meanMotion.textContent = formatMeanMotion(orbitalPeriod);
  elements.lastUpdated.textContent = new Date(data.timestamp * 1000).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "medium"
  });
}

function updateMarker(data) {
  const position = [data.latitude, data.longitude];
  currentMarker.setLatLng(position);
  currentMarker.bindTooltip(
    `ISS<br>Lat ${data.latitude.toFixed(2)} deg, Lon ${data.longitude.toFixed(2)} deg`,
    {
      direction: "top",
      offset: [0, -10],
      className: "iss-tooltip"
    }
  );
}

function buildTimestampSeries(centerTimestamp, periodMinutes) {
  const samples = CONFIG.groundTrackSamples;
  const halfWindowSeconds = CONFIG.groundTrackMinutes * 60;
  const step = Math.max(60, Math.floor((halfWindowSeconds * 2) / (samples - 1)));

  const past = [];
  const future = [];

  for (let i = samples - 1; i >= 0; i -= 1) {
    past.push(centerTimestamp - i * step);
  }

  for (let i = 0; i < samples; i += 1) {
    future.push(centerTimestamp + i * step);
  }

  return {
    past,
    future,
    periodMinutes
  };
}

function splitTrack(points) {
  const segments = [];
  let segment = [];

  points.forEach((point, index) => {
    if (index > 0) {
      const prev = points[index - 1];
      const deltaLon = Math.abs(point.longitude - prev.longitude);
      if (deltaLon > 180 && segment.length) {
        segments.push(segment);
        segment = [];
      }
    }
    segment.push([point.latitude, point.longitude]);
  });

  if (segment.length) {
    segments.push(segment);
  }

  return segments;
}

function updateTrackLayer(layer, points) {
  const segments = splitTrack(points);
  layer.setLatLngs(segments);
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }
  return response.json();
}

async function fetchJsonThroughAllOrigins(url) {
  const proxyUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`;
  return fetchJson(proxyUrl);
}

async function fetchTrackPositions(centerTimestamp, periodMinutes) {
  const { past, future } = buildTimestampSeries(centerTimestamp, periodMinutes);
  const baseUrl = `${CONFIG.issEndpoint}/positions`;

  const [pastPoints, futurePoints] = await Promise.all([
    fetchJson(`${baseUrl}?timestamps=${past.join(",")}&units=kilometers`),
    fetchJson(`${baseUrl}?timestamps=${future.join(",")}&units=kilometers`)
  ]);

  return { pastPoints, futurePoints };
}

async function fetchCrew() {
  const crewLoaders = [
    async () => normalizeLaunchLibraryCrew(await fetchJson(CONFIG.crewEndpoint)),
    async () => normalizeLaunchLibraryCrew(await fetchJsonThroughAllOrigins(CONFIG.crewEndpoint)),
    async () => normalizeOpenNotifyCrew(await fetchJsonThroughAllOrigins(CONFIG.openNotifyCrewEndpoint))
  ];

  let lastError = null;

  for (const loadCrew of crewLoaders) {
    try {
      const crew = await loadCrew();
      if (crew.length) {
        renderCrew(crew);
        return;
      }
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error("No crew data available");
}

function normalizeLaunchLibraryCrew(data) {
  return (data.results || [])
    .flatMap((expedition) =>
      (expedition.crew || []).map((member) => ({
        name: member.astronaut?.name || "Unknown",
        role: member.role?.role || "ISS crew member",
        expedition: expedition.name || "Current Expedition"
      }))
    )
    .filter((member) => member.name !== "Unknown");
}

function normalizeOpenNotifyCrew(data) {
  return (data.people || [])
    .filter((person) => person.craft === "ISS")
    .map((person) => ({
      name: person.name || "Unknown",
      role: "ISS crew member",
      expedition: "Live crew feed"
    }))
    .filter((member) => member.name !== "Unknown");
}

function renderCrew(crew) {
  elements.crewList.innerHTML = "";

  if (!crew.length) {
    elements.crewCount.textContent = "No crew data returned from the live feed.";
    const placeholder = document.createElement("li");
    placeholder.className = "crew-placeholder";
    placeholder.textContent = "The live crew feed did not return any ISS crew members.";
    elements.crewList.appendChild(placeholder);
    return;
  }

  elements.crewCount.textContent = `${crew.length} people currently aboard`;

  crew.forEach((person, index) => {
    const item = document.createElement("li");
    item.innerHTML = `
      <div>
        <div class="crew-name">${person.name}</div>
        <div class="crew-role">${person.role}</div>
      </div>
      <div class="crew-role">${person.expedition}</div>
    `;
    elements.crewList.appendChild(item);
  });
}

async function refreshDashboard() {
  try {
    setStatus("Live telemetry");
    const current = await fetchJson(`${CONFIG.issEndpoint}?units=kilometers`);
    updateMetrics(current);
    updateMarker(current);

    const { pastPoints, futurePoints } = await fetchTrackPositions(
      current.timestamp,
      current.orbital_period || CONFIG.defaultOrbitMinutes
    );

    updateTrackLayer(pastTrack, pastPoints);
    updateTrackLayer(futureTrack, futurePoints);

    const bounds = L.latLngBounds([
      ...pastTrack.getLatLngs().flat(),
      ...futureTrack.getLatLngs().flat(),
      currentMarker.getLatLng()
    ]);

    if (bounds.isValid()) {
      map.fitBounds(bounds, {
        padding: [30, 30],
        maxZoom: 3.5,
        animate: true,
        duration: 0.75
      });
    }
  } catch (error) {
    console.error(error);
    setStatus("Telemetry issue", true);
    elements.lastUpdated.textContent = "Unable to refresh live telemetry";
  }
}

async function initialize() {
  const [telemetryResult, crewResult] = await Promise.allSettled([refreshDashboard(), fetchCrew()]);

  if (crewResult.status === "rejected") {
    elements.crewCount.textContent = "Crew feed unavailable";
    elements.crewList.innerHTML = '<li class="crew-placeholder">Unable to load the live crew roster right now. The page tried multiple public sources, but each one failed.</li>';
  }

  if (telemetryResult.status === "rejected") {
    setStatus("Telemetry issue", true);
  }

  updateTimer = window.setInterval(refreshDashboard, CONFIG.updateIntervalMs);
}

initialize();

window.addEventListener("beforeunload", () => {
  if (updateTimer) {
    window.clearInterval(updateTimer);
  }
});
