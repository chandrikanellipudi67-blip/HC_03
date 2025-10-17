import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { getDistance } from 'geolib';
import { toast } from 'sonner';
import { offlineCache } from '@/utils/offlineCache';
import { fetchRealFacilities, fetchRealFacilitiesByType } from '@/services/overpassApi';

interface Facility {
  id: string;
  name: string;
  type: 'hospital' | 'clinic' | 'pharmacy' | 'blood_bank' | 'emergency';
  address: string;
  phone: string;
  lat: number;
  lng: number;
  description?: string;
  image_url?: string;
  hours?: any;
  verified: boolean;
  distance?: number;
}

interface UseFacilitiesOptions {
  latitude: number | null;
  longitude: number | null;
  radius?: number; // in meters, default 100km
  type?: string | null;
}

export const useFacilities = ({ 
  latitude, 
  longitude, 
  radius = 100000, // 100km default
  type = null 
}: UseFacilitiesOptions) => {
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchFacilities = async () => {
      if (!latitude || !longitude) {
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setError(null);

        // Try to get cached data first (valid for 24 hours)
        const cachedData = offlineCache.getFacilities(latitude, longitude, type);
        if (cachedData && cachedData.length > 0) {
          setFacilities(cachedData);
          setLoading(false);
          toast.success(`Loaded ${cachedData.length} facilities from cache`);
          return;
        }

        // Fetch real data from OpenStreetMap via Overpass API
        console.log('Fetching real facilities from OpenStreetMap...');
        toast.loading('Finding nearby facilities from OpenStreetMap...');
        
        let realFacilities;
        if (type) {
          realFacilities = await fetchRealFacilitiesByType(
            latitude, 
            longitude, 
            type,
            radius / 1000 // Convert meters to km
          );
        } else {
          realFacilities = await fetchRealFacilities(
            latitude, 
            longitude, 
            radius / 1000
          );
        }

        // Calculate distances and add unique IDs
        const facilitiesWithDistance = realFacilities
          .map((facility, index) => ({
            ...facility,
            id: `${facility.type}-${facility.latitude}-${facility.longitude}`,
            lat: facility.latitude,
            lng: facility.longitude,
            distance: getDistance(
              { latitude, longitude },
              { latitude: facility.latitude, longitude: facility.longitude }
            ),
          }))
          .filter((facility) => facility.distance <= radius)
          .sort((a, b) => a.distance - b.distance);

        setFacilities(facilitiesWithDistance);

        // Cache the data for offline use
        if (facilitiesWithDistance.length > 0) {
          offlineCache.saveFacilities(facilitiesWithDistance, latitude, longitude, type);
          toast.success(`Found ${facilitiesWithDistance.length} real facilities nearby!`);
        } else {
          toast.info(`No ${type || 'facilities'} found within ${radius / 1000}km. Try increasing the radius.`);
        }
      } catch (err) {
        const errorMessage = 'Failed to fetch facilities. Using offline data if available.';
        setError(errorMessage);
        
        // Try to use cached data as fallback
        const cachedData = offlineCache.getFacilities(latitude, longitude, type);
        if (cachedData && cachedData.length > 0) {
          setFacilities(cachedData);
          toast.warning(`Using offline data: ${cachedData.length} facilities`);
        } else {
          toast.error('Could not find facilities. Please check your internet connection.');
        }
        
        console.error('Error fetching facilities:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchFacilities();
  }, [latitude, longitude, radius, type]);

  return { facilities, loading, error };
};
