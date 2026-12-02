import { User } from "../models/user.model.js";

export interface UserProfileUpdate {
  name: string;
  email: string;
}

const toProfile = (user: {
  _id: { toString(): string };
  name: string;
  email: string;
  autoSubmitEnabled?: boolean;
}) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  autoSubmitEnabled: Boolean(user.autoSubmitEnabled),
});

class UserService {
  async getProfile(userId: string) {
    const user = await User.findById(userId);
    return user ? toProfile(user) : null;
  }

  async updateProfile(userId: string, profile: UserProfileUpdate) {
    const user = await User.findByIdAndUpdate(
      userId,
      { $set: profile },
      { returnDocument: "after", runValidators: true },
    );

    return user ? toProfile(user) : null;
  }

  async setAutoSubmitEnabled(userId: string, enabled: boolean) {
    const user = await User.findByIdAndUpdate(
      userId,
      { $set: { autoSubmitEnabled: enabled } },
      { returnDocument: "after", runValidators: true },
    );

    return user ? toProfile(user) : null;
  }
}

export default new UserService();
