const coordCache = {};
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Fetches the geographical coordinates of an Indian Pincode with a fallback directory system.
 */
async function getCoordinates(pincode) {
    const cleanPincode = pincode.trim();
    if (!cleanPincode) return null;

    if (coordCache[cleanPincode]) {
        return coordCache[cleanPincode];
    }

    try {
        // 1. Check OpenStreetMap
        let response = await fetch(`https://nominatim.openstreetmap.org/search?postalcode=${cleanPincode}&countrycodes=IN&format=json`);
        let data = await response.json();

        if (data && data.length > 0) {
            const result = { lat: parseFloat(data[0].lat), lon: parseFloat(data[0].lon) };
            coordCache[cleanPincode] = result;
            return result;
        } 
        // 2. Local fallback network for specific missing sub-pincodes
        else {
            let fallbackResponse = await fetch(`https://api.postalpincode.in/pincode/${cleanPincode}`);
            let fallbackData = await fallbackResponse.json();
            
            if (fallbackData && fallbackData[0].Status === "Success") {
                let district = fallbackData[0].PostOffice[0].District;
                let state = fallbackData[0].PostOffice[0].State;
                
                let geoResponse = await fetch(`https://nominatim.openstreetmap.org/search?q=${district},${state},India&format=json`);
                let geoData = await geoResponse.json();
                
                if (geoData && geoData.length > 0) {
                    const result = { lat: parseFloat(geoData[0].lat), lon: parseFloat(geoData[0].lon) };
                    coordCache[cleanPincode] = result;
                    return result;
                }
            }
        }
    } catch (error) {
        console.error(`Error finding coordinates for ${cleanPincode}:`, error);
    }
    return null;
}

/**
 * Connects to OSRM mapping servers to calculate the exact driving track via highways.
 */
async function getRoadDistance(lat1, lon1, lat2, lon2) {
    try {
        let response = await fetch(`https://router.project-osrm.org/route/v1/driving/${lon1},${lat1};${lon2},${lat2}?overview=false`);
        let data = await response.json();
        
        if (data && data.routes && data.routes.length > 0) {
            // Converts default meters tracking directly into Kilometers
            const distanceInKm = data.routes[0].distance / 1000;
            return distanceInKm.toFixed(2); 
        }
    } catch (error) {
        console.error("Road route generation error:", error);
    }
    return null;
}

/**
 * Loops through your arrays and prints real-world road metrics onto the screen.
 */
async function processCalculations() {
    const calculateBtn = document.getElementById('calculateBtn');
    const resultsBody = document.getElementById('resultsBody');
    const dlBtn = document.getElementById('dlBtn');
    
    if (dlBtn) dlBtn.style.display = 'none';

    const sources = document.getElementById('sourcePincodes').value.split(/[\r\n]+/).map(p => p.trim()).filter(Boolean);
    const destinations = document.getElementById('destPincodes').value.split(/[\r\n]+/).map(p => p.trim()).filter(Boolean);

    if (sources.length === 0 || destinations.length === 0) {
        alert('Please paste at least one source and one destination pincode.');
        return;
    }

    calculateBtn.disabled = true;
    calculateBtn.innerText = "Tracking Road Routes... Please wait...";
    resultsBody.innerHTML = ''; 

    const iterations = Math.max(sources.length, destinations.length);

    for (let i = 0; i < iterations; i++) {
        const source = sources[i] || sources[sources.length - 1];
        const dest = destinations[i] || destinations[destinations.length - 1];

        const row = document.createElement('tr');
        row.innerHTML = `<td>${source}</td><td>${dest}</td><td>Tracing route...</td><td style="color: #64748b;">Pending</td>`;
        resultsBody.appendChild(row);

        // Fetch spatial positions
        const sourceCoords = await getCoordinates(source);
        await sleep(400); 
        const destCoords = await getCoordinates(dest);

        if (sourceCoords && destCoords) {
            // Call live routing servers for road analytics
            const roadDistance = await getRoadDistance(sourceCoords.lat, sourceCoords.lon, destCoords.lat, destCoords.lon);
            await sleep(400); 

            if (roadDistance) {
                row.innerHTML = `<td>${source}</td><td>${dest}</td><td><strong>${roadDistance} KM</strong></td><td style="color: #2563eb; font-weight: 600;">By Road (Accurate)</td>`;
            } else {
                row.innerHTML = `<td>${source}</td><td>${dest}</td><td>--</td><td style="color: #dc2626;">Routing Error</td>`;
            }
        } else {
            row.innerHTML = `<td>${source}</td><td>${dest}</td><td>--</td><td style="color: #dc2626;">Pincode Not Found</td>`;
        }
    }

    calculateBtn.disabled = false;
    calculateBtn.innerText = "Calculate Road Distance";
    if (dlBtn) dlBtn.style.display = 'block';
}

/**
 * Bundles output into a structured data packet file layout downloadable back into Excel.
 */
function downloadExcel() {
    const rows = document.querySelectorAll('#resultsBody tr');
    if (rows.length === 0) return;

    let csvContent = "\uFEFFSource Pincode,Destination Pincode,Road Distance (KM),Type\n";

    rows.forEach(row => {
        const cols = row.querySelectorAll('td');
        if (cols.length >= 4) {
            csvContent += `"${cols[0].innerText.trim()}","${cols[1].innerText.trim()}","${cols[2].innerText.trim()}","${cols[3].innerText.trim()}"\n`;
        }
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "road_distances_tracker.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}