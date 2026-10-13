import { Gym } from "../models/gymModels.js";
import type { IGym } from "../models/gymModels.js";

export class GymRepository {
  /**
   * Find gyms near specified coordinates (or fallback to top active approved gyms)
   */
  async findNearbyGyms(
    latitude?: number,
    longitude?: number,
    limit: number = 4,
    maxDistanceKm: number = 50
  ): Promise<any[]> {
    const filter: Record<string, any> = {
      isDeleted: false,
      isActive: true,
      status: "APPROVED",
    };

    let gyms: any[] = [];

    if (
      typeof latitude === "number" &&
      typeof longitude === "number" &&
      !isNaN(latitude) &&
      !isNaN(longitude)
    ) {
      try {
        filter.location = {
          $near: {
            $geometry: {
              type: "Point",
              coordinates: [longitude, latitude],
            },
            $maxDistance: maxDistanceKm * 1000,
          },
        };
        gyms = await Gym.find(filter).limit(limit).lean();
      } catch (err) {
        console.warn("GeoNear query failed, falling back to standard search:", err);
        gyms = [];
      }
    }

    // Fallback if no lat/lng provided or geo query returned no items
    if (!gyms || gyms.length === 0) {
      delete filter.location;
      gyms = await Gym.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
    }

    // Format output with distance string
    return gyms.map((gym, idx) => {
      let distanceStr = `${(1.2 + idx * 0.5).toFixed(1)} km`;
      if (
        typeof latitude === "number" &&
        typeof longitude === "number" &&
        gym.gpsLocation?.latitude &&
        gym.gpsLocation?.longitude
      ) {
        const dist = calculateHaversineDistance(
          latitude,
          longitude,
          gym.gpsLocation.latitude,
          gym.gpsLocation.longitude
        );
        distanceStr = `${dist.toFixed(1)} km`;
      }

      return {
        ...gym,
        id: gym._id?.toString() || gym.id,
        distance: distanceStr,
      };
    });
  }

  async findAllGyms(searchQuery?: string, limit: number = 20): Promise<any[]> {
    const filter: Record<string, any> = {
      isDeleted: false,
      isActive: true,
      status: "APPROVED",
    };

    if (searchQuery && searchQuery.trim().length > 0) {
      const regex = new RegExp(searchQuery.trim(), "i");
      filter.$or = [
        { gymName: regex },
        { address: regex },
        { city: regex },
      ];
    }

    const gyms = await Gym.find(filter).sort({ createdAt: -1 }).limit(limit).lean();

    return gyms.map((gym, idx) => ({
      ...gym,
      id: gym._id?.toString() ,
      distance: `${(1.2 + idx * 0.5).toFixed(1)} km`,
    }));
  }

  async findGymById(id: string): Promise<any | null> {
    if (!id) return null;
    const gym = await Gym.findOne({
      _id: id,
      isDeleted: false,
      isActive: true,
    }).lean();

    if (!gym) return null;

    return {
      ...gym,
      id: gym._id?.toString(),
    };
  }

}

function calculateHaversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Radius of Earth in km
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
    Math.cos(lat2 * (Math.PI / 180)) *
    Math.sin(dLon / 2) *
    Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}
