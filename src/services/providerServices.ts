import bcrypt from "bcryptjs";
import { ProviderRepository } from "../repositories/providerRepository.js";
import { generateAccessToken, generateRefreshToken } from "../utils/generateToken.js";
import { BadRequestError, UnAuthorizedError } from "../constants/customErrors.js";

export class ProviderService {
  constructor(private providerRepository: ProviderRepository) {}

  async login(email: string, password: string): Promise<{ provider: any; accessToken: string; refreshToken: string }> {
    if (!email || !password) {
      throw new BadRequestError("Email and password are required");
    }

    const provider = await this.providerRepository.findByEmail(email);
    if (!provider || !provider.password) {
      throw new UnAuthorizedError("Invalid email or password");
    }

    const isMatch = await bcrypt.compare(password, provider.password);
    if (!isMatch) {
      throw new UnAuthorizedError("Invalid email or password");
    }

    if (!provider.isActive) {
      throw new UnAuthorizedError("Your account has been deactivated");
    }

    const accessToken = generateAccessToken(provider._id.toString(), provider.role);
    const refreshToken = generateRefreshToken(provider._id.toString(), provider.role);

    // Remove password from returned provider object
    const providerWithoutPassword = provider.toObject();
    delete providerWithoutPassword.password;

    return { provider: providerWithoutPassword, accessToken, refreshToken };
  }
}
