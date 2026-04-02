import { User } from "@/models/userSchema";

export class UserService {
  private static instance: UserService;

  public static getInstance(): UserService {
    if (!UserService.instance) {
      UserService.instance = new UserService();
    }
    return UserService.instance;
  }

  async findByEmail(email: string) {
    const user = await User.findOne({ email });
    return user;
  }

  async createUser(props: {
  id: string;
  name: string;
  email: string;
  image: string;
  access_token?: string;
  refresh_token?: string;
}) {
  const { id, name, image, email, access_token, refresh_token } = props;

  console.log("createUser props:", { id, name, email });

  const existingUser = await this.findByEmail(email);
  console.log("existingUser:", existingUser?._id);

  if (!existingUser) {
    const user = new User({
      name,
      email,
      image,
      googleAccessToken: access_token,
      googleRefreshToken: refresh_token,
      googleId: id,
    });

    const newUser = await user.save();
    console.log("newUser._id:", newUser._id);

    return {
      authData: {
        ...newUser.toObject(),
      },
    };
  } else {
    const user = await User.findByIdAndUpdate(
      existingUser?._id,
      {
        googleAccessToken: access_token,
        googleRefreshToken: refresh_token,
      },
      { returnDocument: "after", runValidators: true }
    );

    const updateUser = user?.toObject();
    console.log("updatedUser._id:", updateUser?._id);

    return {
      authData: {
        ...updateUser,
      },
    };
  }
}
}
