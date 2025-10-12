import React, { useState, useEffect } from 'react';
import chemicalsData from './chemicals_extended.json';
import ReactDOM from 'react-dom/client';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

function ReleasePointMarker({ position }) {
  return position ? (
    <Marker position={position}>
      <Popup>
        Chemical Release Point<br />
        Lat: {position[0].toFixed(4)}, Lng: {position[1].toFixed(4)}
      </Popup>
    </Marker>
  ) : null;
}

// Simple Gaussian plume model placeholder
function calculatePlumePath(releasePoint, windDirection = 90, lengthKm = 5) {
  // windDirection in degrees (0 = North, 90 = East)
  // Returns an array of LatLngs representing the plume centerline
  const points = [];
  const lat = releasePoint[0];
  const lng = releasePoint[1];
  const rad = (Math.PI / 180) * windDirection;
  for (let i = 0; i <= lengthKm; i += 0.5) {
    // Approximate 1 km in lat/lng
    const dLat = (i * Math.cos(rad)) / 111;
    const dLng = (i * Math.sin(rad)) / (111 * Math.cos((Math.PI / 180) * lat));
    points.push([lat + dLat, lng + dLng]);
  }
  return points;
}



function MapWithReleasePoint() {
  const defaultPosition = [39.8283, -98.5795]; // Center of USA
  const [releasePoint, setReleasePoint] = useState(defaultPosition);
  const [windDirection, setWindDirection] = useState(90); // East
  const [windSpeed, setWindSpeed] = useState(5); // m/s default
  const [weather, setWeather] = useState(null);
  const [loadingWeather, setLoadingWeather] = useState(false);
  const [useWeatherWind, setUseWeatherWind] = useState(false);

  useEffect(() => {
    setLoadingWeather(true);
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${releasePoint[0]}&longitude=${releasePoint[1]}&current_weather=true`)
      .then(res => res.json())
      .then(data => {
        if (data.current_weather) {
          setWeather(data.current_weather);
          if (useWeatherWind) {
            setWindDirection(data.current_weather.wind_direction);
            setWindSpeed(data.current_weather.wind_speed);
          }
        } else {
          setWeather(null);
        }
        setLoadingWeather(false);
      })
      .catch(() => {
        setWeather(null);
        setLoadingWeather(false);
      });
  }, [releasePoint, useWeatherWind]);

  function MapClickHandler() {
    useMapEvents({
      click(e) {
        setReleasePoint([e.latlng.lat, e.latlng.lng]);
      },
    });
    return null;
  }

  const plumePath = calculatePlumePath(releasePoint, windDirection, 5);

  // Advanced: Draw AEGL risk zones as circles
  function getCircleCoords(center, distanceKm, windDir) {
    // Only draw downwind half-circle for realism (simplified)
    const points = [];
    const steps = 60;
    const startAngle = windDir - 60;
    const endAngle = windDir + 60;
    for (let i = 0; i <= steps; i++) {
      const angle = (Math.PI / 180) * (startAngle + (endAngle - startAngle) * (i / steps));
      const dLat = (distanceKm * Math.cos(angle)) / 111;
      const dLng = (distanceKm * Math.sin(angle)) / (111 * Math.cos((Math.PI / 180) * center[0]));
      points.push([center[0] + dLat, center[1] + dLng]);
    }
    return points;
  }

  // Calculate AEGL distances using same logic as RiskAssessment
  const Q = 1000, H = 10;
  const AEGLs = [chemical?.toxicity?.aeGL1, chemical?.toxicity?.aeGL2, chemical?.toxicity?.aeGL3];
  function findDistanceForConcentration(targetC) {
    for (let x = 100; x <= 5000; x += 10) {
      const sigma_y = 0.22 * x;
      const sigma_z = 0.20 * x;
      const C = (Q / (windSpeed * sigma_y * sigma_z * 2 * Math.PI)) * Math.exp(-H * H / (2 * sigma_z * sigma_z));
      if (C <= targetC) return x / 1000; // km
    }
    return null;
  }
  const riskZones = AEGLs.map(findDistanceForConcentration);

  return (
    <>
      <div style={{ margin: '10px 0' }}>
        <label htmlFor="windDirection">Wind Direction (degrees): </label>
        <input
          id="windDirection"
          type="number"
          min="0"
          max="359"
          value={windDirection}
          onChange={e => setWindDirection(Number(e.target.value))}
          style={{ width: '60px' }}
          disabled={useWeatherWind}
        />
        <span style={{ marginLeft: '10px' }}>
          {windDirection}° ({windDirection === 0 ? 'North' : windDirection === 90 ? 'East' : windDirection === 180 ? 'South' : windDirection === 270 ? 'West' : ''})
        </span>
        <label style={{ marginLeft: '20px' }}>
          <input type="checkbox" checked={useWeatherWind} onChange={e => setUseWeatherWind(e.target.checked)} />
          Use live weather wind
        </label>
      </div>
      <div style={{ marginBottom: '10px' }}>
        {loadingWeather ? (
          <span>Loading weather data...</span>
        ) : weather ? (
          <span>
            <strong>Weather:</strong> Wind {weather.wind_speed} m/s, Direction {weather.wind_direction}°<br />
            Temperature: {weather.temperature}°C
          </span>
        ) : (
          <span>Weather data unavailable.</span>
        )}
      </div>
      <MapContainer center={releasePoint} zoom={4} style={{ height: '80vh', width: '100%' }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapClickHandler />
        <ReleasePointMarker position={releasePoint} />
        <Polyline positions={plumePath} color="red" />
        {/* AEGL risk zones as colored polylines */}
        {riskZones[2] && (
          <Polyline positions={getCircleCoords(releasePoint, riskZones[2], windDirection)} color="#ff0000" weight={3} />
        )}
        {riskZones[1] && (
          <Polyline positions={getCircleCoords(releasePoint, riskZones[1], windDirection)} color="#ffa500" weight={3} />
        )}
        {riskZones[0] && (
          <Polyline positions={getCircleCoords(releasePoint, riskZones[0], windDirection)} color="#00ff00" weight={3} />
        )}
      </MapContainer>
    </>
  );
}


function ChemicalSelector({ selectedChemical, setSelectedChemical }) {
  return (
    <div style={{ marginBottom: '10px' }}>
      <label htmlFor="chemical">Chemical: </label>
      <select
        id="chemical"
        value={selectedChemical}
        onChange={e => setSelectedChemical(e.target.value)}
        style={{ minWidth: '180px' }}
      >
        {chemicalsData.map((chem) => (
          <option key={chem.name} value={chem.name}>{chem.name}</option>
        ))}
      </select>
    </div>
  );
}

function ChemicalInfo({ chemical }) {
  if (!chemical) return null;
  return (
    <div style={{ marginBottom: '10px', border: '1px solid #ccc', padding: '8px', borderRadius: '4px', background: '#fafafa' }}>
      <strong>{chemical.name}</strong> (CAS: {chemical.cas})<br />
      <b>Physical Properties:</b><br />
      Molecular Weight: {chemical.molecularWeight} g/mol<br />
      Density: {chemical.density} kg/m³<br />
      Vapor Pressure: {chemical.vaporPressure} mmHg<br />
      Boiling Point: {chemical.boilingPoint} °C<br />
      Freezing Point: {chemical.freezingPoint} °C<br />
      Critical Temp: {chemical.criticalTemperature} °C<br />
      Critical Pressure: {chemical.criticalPressure} atm<br />
      Flammability Limits: {chemical.flammabilityLimits.lower ?? 'N/A'}% - {chemical.flammabilityLimits.upper ?? 'N/A'}%<br />
      <b>Toxicity Thresholds (ppm):</b><br />
      IDLH: {chemical.toxicity.idlh}<br />
      AEGL-1: {chemical.toxicity.aeGL1}, AEGL-2: {chemical.toxicity.aeGL2}, AEGL-3: {chemical.toxicity.aeGL3}<br />
      ERPG-1: {chemical.toxicity.erpg1}, ERPG-2: {chemical.toxicity.erpg2}, ERPG-3: {chemical.toxicity.erpg3}
    </div>
  );
}


function RiskAssessment({ chemical, windSpeed }) {
  if (!chemical) return null;
  // Placeholder: Gaussian plume model for centerline concentration
  // Q = release rate (g/s), u = wind speed (m/s), x = downwind distance (m)
  // C(x) = (Q / (u * sigma_y * sigma_z * 2 * pi)) * exp(-H^2 / (2 * sigma_z ^ 2))
  // For demo, use Q=1000 g/s, H=10 m, Pasquill-Gifford: sigma_y = 0.22x, sigma_z = 0.20x
  const Q = 1000; // g/s
  const H = 10; // m
  const AEGLs = [chemical.toxicity.aeGL1, chemical.toxicity.aeGL2, chemical.toxicity.aeGL3];
  function findDistanceForConcentration(targetC) {
    for (let x = 100; x <= 5000; x += 10) {
      const sigma_y = 0.22 * x;
      const sigma_z = 0.20 * x;
      const C = (Q / (windSpeed * sigma_y * sigma_z * 2 * Math.PI)) * Math.exp(-H * H / (2 * sigma_z * sigma_z));
      if (C <= targetC) return x;
    }
    return '>5km';
  }
  const distances = AEGLs.map(findDistanceForConcentration);
  return (
    <div style={{ marginBottom: '10px', border: '1px solid #e99', padding: '8px', borderRadius: '4px', background: '#fff6f6' }}>
      <strong>Risk Assessment (centerline, demo only):</strong><br />
      AEGL-1 ({AEGLs[0]} ppm): {typeof distances[0] === 'number' ? `${(distances[0]/1000).toFixed(2)} km` : distances[0]}<br />
      AEGL-2 ({AEGLs[1]} ppm): {typeof distances[1] === 'number' ? `${(distances[1]/1000).toFixed(2)} km` : distances[1]}<br />
      AEGL-3 ({AEGLs[2]} ppm): {typeof distances[2] === 'number' ? `${(distances[2]/1000).toFixed(2)} km` : distances[2]}<br />
      <span style={{ fontSize: '0.9em', color: '#a33' }}>* Demo only: actual risk zones require full 2D modeling and real Q.</span>
    </div>
  );
}

function App() {
  const [selectedChemical, setSelectedChemical] = useState(chemicalsData[0].name);
  const chemical = chemicalsData.find(c => c.name === selectedChemical);
  const [releasePoint, setReleasePoint] = useState([39.8283, -98.5795]);
  const [windDirection, setWindDirection] = useState(90);
  const [windSpeed, setWindSpeed] = useState(5);
  const [weather, setWeather] = useState(null);
  const [loadingWeather, setLoadingWeather] = useState(false);
  const [useWeatherWind, setUseWeatherWind] = useState(false);
  const [scenarioType, setScenarioType] = useState('Direct Source');
  const [scenarioParams, setScenarioParams] = useState({
    directSourceRate: 1000,
    directSourceDuration: 10,
    puddleArea: 10,
    puddleTemperature: 20,
    tankVolume: 5,
    tankHoleSize: 2,
    pipelineDiameter: 10,
    pipelinePressure: 5,
  });
    useEffect(() => {
      setLoadingWeather(true);
      fetch(`https://api.open-meteo.com/v1/forecast?latitude=${releasePoint[0]}&longitude=${releasePoint[1]}&current_weather=true`)
        .then(res => res.json())
        .then(data => {
          if (data.current_weather) {
            setWeather(data.current_weather);
          } else {
            setWeather(null);
          }
          setLoadingWeather(false);
        })
        .catch(() => {
          setWeather(null);
          setLoadingWeather(false);
        });
    }, [releasePoint]);

  // Add missing handleMapClick function if needed
  function handleMapClick(newPoint) {
    setReleasePoint(newPoint);
  }

  return (
    <div style={{ height: '100vh', width: '100vw', display: 'flex', background: '#f4f6fa' }}>
      {/* Sidebar */}
      <div style={{ width: '340px', padding: '24px 16px', background: '#fff', boxShadow: '2px 0 8px #0001', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <h1 style={{ fontSize: '1.5em', marginBottom: '8px', color: '#2a4d7c' }}>Chemical Dispersion Modeling</h1>
        <section>
          <h2 style={{ fontSize: '1.1em', margin: '8px 0', color: '#3a6ea5' }}>Scenario</h2>
          <ScenarioSelector
            scenarioType={scenarioType}
            setScenarioType={setScenarioType}
            scenarioParams={scenarioParams}
            setScenarioParams={setScenarioParams}
          />
        </section>
        <section>
          <h2 style={{ fontSize: '1.1em', margin: '8px 0', color: '#3a6ea5' }}>Chemical Selection</h2>
          <ChemicalSelector selectedChemical={selectedChemical} setSelectedChemical={setSelectedChemical} />
          <ChemicalInfo chemical={chemical} />
        </section>
        <section>
          <h2 style={{ fontSize: '1.1em', margin: '8px 0', color: '#3a6ea5' }}>Risk Assessment</h2>
          <RiskAssessment chemical={chemical} windSpeed={windSpeed} />
        </section>
        <section>
          <h2 style={{ fontSize: '1.1em', margin: '8px 0', color: '#3a6ea5' }}>Model Controls</h2>
          <div style={{ fontSize: '0.95em', color: '#444' }}>
            <strong>Release Point:</strong><br />
            Lat: {releasePoint[0].toFixed(4)}, Lng: {releasePoint[1].toFixed(4)}
          </div>
        </section>
        <section>
          <h2 style={{ fontSize: '1.1em', margin: '8px 0', color: '#3a6ea5' }}>Instructions</h2>
          <p style={{ fontSize: '0.95em', color: '#555' }}>Click on the map to set a chemical release point. Coordinates and weather will update and be used for modeling.</p>
        </section>
      </div>
      {/* Map Section */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <MapWithReleasePoint
          releasePoint={releasePoint}
          setReleasePoint={setReleasePoint}
          windDirection={windDirection}
          setWindDirection={setWindDirection}
          useWeatherWind={useWeatherWind}
          setUseWeatherWind={setUseWeatherWind}
          weather={weather}
          loadingWeather={loadingWeather}
          onMapClick={handleMapClick}
        />
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);
