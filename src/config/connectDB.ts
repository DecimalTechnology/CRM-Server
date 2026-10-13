import mongoose from "mongoose";
import { MONGODB_CONNECTION_STRING } from "./index.js";

export const connectDB = async () => {
    try {
        await mongoose.connect(`${MONGODB_CONNECTION_STRING}`);

        console.log("Database Connected Successfully");
    } catch (error: any) {
        console.log(error?.message);
    }
};
