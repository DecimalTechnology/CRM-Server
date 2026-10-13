import { Provider } from "../models/providerModels.js";
import type { IProvider } from "../models/providerModels.js";

export class ProviderRepository {
  async findByEmail(email: string): Promise<IProvider | null> {
    return Provider.findOne({ email }).select("+password");
  }
}
