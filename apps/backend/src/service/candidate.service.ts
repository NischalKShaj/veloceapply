// file to set up the preference for the candidate

// importing the required modules
import mongoose from "mongoose";

import CandidatePreferencesModel from "../models/candidatePreference.model";
import type { ValidatedCandidatePreferences } from "../validators/candidate-preference.validator";

class CandidatePreferencesService {
  async savePreferences(
    userId: string,
    preferences: ValidatedCandidatePreferences,
  ) {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new Error("Invalid user ID");
    }

    const savedPreferences = await CandidatePreferencesModel.findOneAndUpdate(
      {
        userId: new mongoose.Types.ObjectId(userId),
      },
      {
        $set: preferences,
        $setOnInsert: {
          userId: new mongoose.Types.ObjectId(userId),
        },
      },
      {
        returnDocument: "after",
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      },
    );

    return savedPreferences;
  }

  async getPreferences(userId: string) {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new Error("Invalid user ID");
    }

    const preferences = await CandidatePreferencesModel.findOne({
      userId: new mongoose.Types.ObjectId(userId),
    });

    return preferences;
  }

  async setAutomationActive(userId: string, isActive: boolean) {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new Error("Invalid user ID");
    }

    return CandidatePreferencesModel.findOneAndUpdate(
      { userId: new mongoose.Types.ObjectId(userId) },
      { $set: { isActive } },
      { returnDocument: "after", runValidators: true },
    );
  }
}

export default new CandidatePreferencesService();
