// file to setup the database connection

// importing the required modules
import mongoose from "mongoose";

// setting up the connection string
export const connectDatabase = async (): Promise<void> => {
  try {
    await mongoose.connect(process.env.MONGODB_URI!);

    console.log("MongoDB connected successfully");
  } catch (error) {
    console.error("Mongodb connection failed", error);
    process.exit(1);
  }
};
