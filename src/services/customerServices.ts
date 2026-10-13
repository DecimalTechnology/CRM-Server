import type { GymRepository } from "../repositories/gymRepository.js";
import { NotFoundError } from "../constants/customErrors.js";

export class CustomerService {
  constructor(private gymRepository: GymRepository) {}

  async getNearbyGyms(latitude?: number, longitude?: number, limit: number = 4) {
    return await this.gymRepository.findNearbyGyms(latitude, longitude, limit);
  }

  async getGyms(searchQuery?: string, limit: number = 20) {
    return await this.gymRepository.findAllGyms(searchQuery, limit);
  }

  async getGymById(id: string) {
    const gym = await this.gymRepository.findGymById(id);
    if (!gym) {
      throw new NotFoundError("Gym not found or unavailable");
    }
    return gym;
  }
}