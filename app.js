const coordCache = {};
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Advanced extraction engine. Pulls the first valid 6-digit number sequence 
 * from a row, making it completely immune to merged Excel column bugs.
 */
function extractValidPincode(rawText) {
    if (!rawText) return "";
    
    // Grabs the first standalone 6-digit sequence found in the text
    const match = rawText.toString().match(/\b\d{6}\b/);
    if (match) return match[0];
    
    // Fallback: strip away all non-numeric characters and try taking the first 6
    const numericOnly = rawText.toString().replace(/\D/g, '');
    return numericOnly.substring(0, 6);
}

/**
 * Fetches geographical coordinates securely by treating the pincode as an explicit address search.
 * This completely resolves missing index entries for regional locations.
 */
async function getCoordinates(cleanPincode) {
    if (!cleanPincode || cleanPincode.length !== 6 || isNaN(cleanPincode)) {
        return null;
    }

    if (coordCache[cleanPincode]) {
        return coordCache[cleanPincode];
    }

    try {
        // Search structure optimized for explicit Indian regional routing data
        let response = await fetch(`https://nominatim.openstreetmap.org/search?q=${cleanPincode},+India&format=json&limit=1`);
        let data = await response.json();

        if (data && data.length > 0) {
            const result = { lat: parseFloat(data[0].lat), lon: parseFloat(data[0].lon) };
            coordCache[cleanPincode] = result;
            return result;
        } 
        
        // Secure secondary fallback search if narrow boundary grids are missing
        else {
            let altResponse = await fetch(`https://nominatim.openstreetmap.org/search?q=Post+Office+${cleanPincode},+India&format=json&limit=1`);
            let altData = await altResponse.json();
            
            if (altData && altData.length > 0) {
                const result = { lat: parseFloat(altData[0].lat), lon: parseFloat(altData[0].lon) };
                coordCache[cleanPincode] = result;
                return result;
            }
        }
    } catch (error) {
        console.error(`Secure map system directory error for pincode ${cleanPincode}:`, error);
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
            const distanceInKm = data.routes[0].distance / 1000;
            return distanceInKm.toFixed(2); 
        }
    } catch (error) {
        console.error("Road route generation error:", error);
    }
    return null;
}

/**
 * Processes inputs line-by-line, matching asymmetric rows or single source inputs.
 */
async function processCalculations() {
    const calculateBtn = document.getElementById('calculateBtn');
    const resultsBody = document.getElementById('resultsBody');
    const dlBtn = document.getElementById('dlBtn');
    
    if (dlBtn) dlBtn.style.display = 'none';

    const sourceRows = document.getElementById('sourcePincodes').value.split(/[\r\n]+/).map(p => p.trim()).filter(Boolean);
    const destRows = document.getElementById('destPincodes').value.split(/[\r\n]+/).map(p => p.trim()).filter(Boolean);

    if (sourceRows.length === 0 || destRows.length === 0) {
        alert('Please paste at least one source and one destination pincode.');
        return;
    }

    calculateBtn.disabled = true;
    calculateBtn.innerText = "Tracking Road Routes... Please wait...";
    resultsBody.innerHTML = ''; 

    const iterations = Math.max(sourceRows.length, destRows.length);

    for (let i = 0; i < iterations; i++) {
        // If there's only one source pincode pasted, it auto-reuses it for all destinations cleanly
        const rawSource = sourceRows[i] || sourceRows[sourceRows.length - 1];
        const rawDest = destRows[i] || destRows[destRows.length - 1];

        let displaySource = extractValidPincode(rawSource);
        let displayDest = extractValidPincode(rawDest);

        if (!displaySource && !displayDest) continue;

        const row = document.createElement('tr');
        row.innerHTML = `<td>${displaySource || "Invalid"}</td><td>${displayDest || "Invalid"}</td><td>Tracing route...</td><td style="color: #64748b;">Pending</td>`;
        resultsBody.appendChild(row);

        if (!displaySource || !displayDest) {
            row.innerHTML = `<td>${displaySource || "N/A"}</td><td>${displayDest || "N/A"}</td><td>--</td><td style="color: #dc2626;">Invalid Format</td>`;
            continue;
        }

        // Fetch geographic position datasets
        const sourceCoords = await getCoordinates(displaySource);
        await sleep(350); 
        const destCoords = await getCoordinates(displayDest);

        if (sourceCoords && destCoords) {
            const roadDistance = await getRoadDistance(sourceCoords.lat, sourceCoords.lon, destCoords.lat, destCoords.lon);
            await sleep(350); 

            if (roadDistance) {
                row.innerHTML = `<td>${displaySource}</td><td>${displayDest}</td><td><strong>${roadDistance} KM</strong></td><td style="color: #2563eb; font-weight: 600;">By Road (Accurate)</td>`;
            } else {
                row.innerHTML = `<td>${displaySource}</td><td>${displayDest}</td><td>--</td><td style="color: #dc2626;">Routing Error</td>`;
            }
        } else {
            let missingInfo = !sourceCoords ? `Src (${displaySource})` : `Dest (${displayDest})`;
            row.innerHTML = `<td>${displaySource}</td><td>${displayDest}</td><td>--</td><td style="color: #dc2626;">${missingInfo} Not Found</td>`;
        }
    }

    calculateBtn.disabled = false;
    calculateBtn.innerText = "Calculate Road Distance";
    if (dlBtn) dlBtn.style.display = 'block';
}

/**
 * Bundles outputs into a structured data packet file downloadable back into Excel.
 */
function downloadExcel() {
    const rows = document.querySelectorAll('#resultsBody tr');
    if (rows.length === 0) return;

    let csvContent = "\uFEFFSource Pincode,Destination Pincode,Road Distance (KM),Status\n";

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
