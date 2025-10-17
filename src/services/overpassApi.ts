// Overpass API service to fetch real medical facilities from OpenStreetMap
const OVERPASS_API_URL = 'https://overpass-api.de/api/interpreter';

interface OverpassFacility {
  type: string;
  id: number;
  lat: number;
  lon: number;
  tags: {
    name?: string;
    amenity?: string;
    healthcare?: string;
    'addr:street'?: string;
    'addr:housenumber'?: string;
    'addr:city'?: string;
    'addr:postcode'?: string;
    phone?: string;
    'contact:phone'?: string;
    opening_hours?: string;
    emergency?: string;
    'healthcare:speciality'?: string;
    operator?: string;
    website?: string;
  };
}

interface ParsedFacility {
  name: string;
  type: 'hospital' | 'clinic' | 'pharmacy' | 'blood_bank' | 'emergency';
  address: string;
  phone: string;
  latitude: number;
  longitude: number;
  hours: string;
  services: string;
  verified: boolean;
}

export const fetchRealFacilities = async (
  latitude: number,
  longitude: number,
  radiusKm: number = 100
): Promise<ParsedFacility[]> => {
  try {
    // Convert km to meters for Overpass API
    const radiusMeters = radiusKm * 1000;

    // Overpass QL query to fetch medical facilities
    const query = `
      [out:json][timeout:25];
      (
        // Hospitals
        node["amenity"="hospital"](around:${radiusMeters},${latitude},${longitude});
        way["amenity"="hospital"](around:${radiusMeters},${latitude},${longitude});
        
        // Clinics
        node["amenity"="clinic"](around:${radiusMeters},${latitude},${longitude});
        way["amenity"="clinic"](around:${radiusMeters},${latitude},${longitude});
        node["healthcare"="clinic"](around:${radiusMeters},${latitude},${longitude});
        way["healthcare"="clinic"](around:${radiusMeters},${latitude},${longitude});
        
        // Doctors
        node["amenity"="doctors"](around:${radiusMeters},${latitude},${longitude});
        way["amenity"="doctors"](around:${radiusMeters},${latitude},${longitude});
        
        // Pharmacies
        node["amenity"="pharmacy"](around:${radiusMeters},${latitude},${longitude});
        way["amenity"="pharmacy"](around:${radiusMeters},${latitude},${longitude});
        
        // Blood banks
        node["healthcare"="blood_donation"](around:${radiusMeters},${latitude},${longitude});
        way["healthcare"="blood_donation"](around:${radiusMeters},${latitude},${longitude});
        
        // Emergency
        node["emergency"="yes"](around:${radiusMeters},${latitude},${longitude});
        way["emergency"="yes"](around:${radiusMeters},${latitude},${longitude});
      );
      out center;
    `;

    const response = await fetch(OVERPASS_API_URL, {
      method: 'POST',
      body: query,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    });

    if (!response.ok) {
      throw new Error(`Overpass API error: ${response.status}`);
    }

    const data = await response.json();
    const facilities: ParsedFacility[] = [];

    // Parse Overpass response
    data.elements.forEach((element: OverpassFacility) => {
      const tags = element.tags || {};
      
      // Skip if no name
      if (!tags.name && !tags.operator) return;

      // Determine facility type
      let type: ParsedFacility['type'] = 'clinic';
      let services = '';

      if (tags.amenity === 'hospital' || tags.healthcare === 'hospital') {
        type = 'hospital';
        services = 'Emergency Care, General Medicine, Surgery';
      } else if (tags.amenity === 'clinic' || tags.healthcare === 'clinic' || tags.amenity === 'doctors') {
        type = 'clinic';
        services = 'Primary Care, Consultations';
      } else if (tags.amenity === 'pharmacy') {
        type = 'pharmacy';
        services = 'Prescriptions, Medications, Health Products';
      } else if (tags.healthcare === 'blood_donation') {
        type = 'blood_bank';
        services = 'Blood Donation, Blood Testing';
      } else if (tags.emergency === 'yes') {
        type = 'emergency';
        services = 'Emergency Services, Ambulance';
      }

      // Add speciality to services if available
      if (tags['healthcare:speciality']) {
        services += `, ${tags['healthcare:speciality']}`;
      }

      // Build address
      const addressParts = [
        tags['addr:housenumber'],
        tags['addr:street'],
        tags['addr:city'],
        tags['addr:postcode'],
      ].filter(Boolean);
      
      const address = addressParts.length > 0 
        ? addressParts.join(', ')
        : 'Address not available';

      // Get phone
      const phone = tags.phone || tags['contact:phone'] || 'Phone not available';

      // Get coordinates (for ways, use center)
      const lat = element.lat || (element as any).center?.lat;
      const lon = element.lon || (element as any).center?.lon;

      if (!lat || !lon) return;

      // Get opening hours
      const hours = tags.opening_hours || '24/7';

      facilities.push({
        name: tags.name || tags.operator || 'Unknown Facility',
        type,
        address,
        phone,
        latitude: lat,
        longitude: lon,
        hours,
        services,
        verified: true, // Data from OSM is considered verified
      });
    });

    return facilities;
  } catch (error) {
    console.error('Error fetching from Overpass API:', error);
    throw error;
  }
};

// Fetch facilities by type
export const fetchRealFacilitiesByType = async (
  latitude: number,
  longitude: number,
  type: string,
  radiusKm: number = 100
): Promise<ParsedFacility[]> => {
  const allFacilities = await fetchRealFacilities(latitude, longitude, radiusKm);
  
  if (type === 'emergency') {
    return allFacilities.filter(f => f.type === 'emergency' || f.type === 'hospital');
  }
  
  return allFacilities.filter(f => f.type === type);
};
