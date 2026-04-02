import { withErrorHandler } from "@/lib/mongodb/withErrorHandler";
import { UserService } from "@/services/UserService";
import NextAuth from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import "dotenv/config";
import { getAllThreadsByUserTool } from "@/lib/tools/threadTools";
export const authOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
      authorization: {
        params: {
          prompt: "consent",
          access_type: "offline",
          response_type: "code",
          scope: ["openid", "email", "profile"].join(" "),
        },
      },
      httpOptions: {
        timeout: 10000,
      },
    }),
  ],
  secret: process.env.NEXTAUTH_SECRET,
  callbacks: {
  async signIn({ user, account }: Record<string, unknown>) {
    const userData = {
      ...user,
    } as { id: string; name: string; email: string; image: string };

    const access_token = account?.access_token;
    const refresh_token = account?.refresh_token;

    await withErrorHandler(async () => {
      const userservice = UserService.getInstance();
      const dbUser = await userservice.createUser({
        ...userData,
        access_token,
        refresh_token,
      });

      if (dbUser?.authData?._id) {
        user.id = dbUser.authData._id.toString();
        console.log("signIn user.id:", user.id);
      } else if (!user.id && user.email) {
        user.id = user.email;
      }
    })();
    const effectiveUserId = user.id || user.email;
    if (!effectiveUserId) {
      return "/chat";
    }

    const result = await getAllThreadsByUserTool.invoke({ userId: effectiveUserId });

if (typeof result === "string") {
  return "/chat";
}

const { redirectThreadId } = result;
if (!redirectThreadId) {
  return "/chat";
}
return `/chat/${redirectThreadId}`;

    
  },

  async redirect({ url, baseUrl }: Record<string, unknown>) {
    const safeUrl = typeof url === "string" ? url : "";
    const safeBaseUrl = typeof baseUrl === "string" ? baseUrl : "";
    if (safeUrl.startsWith("/")) return `${safeBaseUrl}${safeUrl}`;
    if (safeUrl && new URL(safeUrl).origin === safeBaseUrl) return safeUrl;

    if (safeUrl.includes("/api/auth/signout") || safeUrl.includes("/api/auth/signin")) {
      return `${safeBaseUrl}/login`;
    }

    return safeBaseUrl;
  },

  async jwt({ token, user, account }: Record<string, unknown>) {
    const safeToken = token as Record<string, unknown>;
    const safeUser = user as Record<string, unknown> | undefined;
    const safeAccount = account as Record<string, unknown> | undefined;
    if (safeAccount) {
      if (safeAccount.access_token) safeToken.access_token = safeAccount.access_token;
      if (safeAccount.refresh_token) safeToken.refresh_token = safeAccount.refresh_token;
    }

    if (safeUser?.id) {
      safeToken.userId = safeUser.id;
      console.log("jwt token.userId from user.id:", safeToken.userId);
    }

    if (!safeToken.userId && safeToken.email) {
      try {
        const userService = UserService.getInstance();
        const dbUser = await userService.findByEmail(String(safeToken.email));

        if (dbUser?._id) {
          safeToken.userId = dbUser._id.toString();
          console.log("jwt fallback token.userId:", safeToken.userId);
        }
      } catch (error) {
        console.error("JWT error:", error);
      }
    }
    if (!safeToken.userId && safeToken.sub) {
      safeToken.userId = safeToken.sub;
    }
    if (!safeToken.userId && safeToken.email) {
      safeToken.userId = safeToken.email;
    }

    return safeToken;
  },

  async session({ session, token }: Record<string, unknown>) {
    const safeSession = (session as Record<string, unknown>) ?? {};
    const safeToken = (token as Record<string, unknown>) ?? {};
    const existingUser = (safeSession.user as Record<string, unknown> | undefined) ?? {};

    const resolvedId =
      (safeToken.userId as string | undefined) ??
      (safeToken.sub as string | undefined) ??
      (safeToken.email as string | undefined) ??
      (existingUser.id as string | undefined) ??
      (existingUser.email as string | undefined) ??
      "";

    safeSession.user = {
      name:
        (existingUser.name as string | undefined) ??
        (safeToken.name as string | undefined) ??
        null,
      email:
        (existingUser.email as string | undefined) ??
        (safeToken.email as string | undefined) ??
        null,
      image:
        (existingUser.image as string | undefined) ??
        (safeToken.picture as string | undefined) ??
        null,
      ...existingUser,
      id: resolvedId || null,
    };

    if (safeToken.access_token) {
      (safeSession.user as Record<string, unknown>).access_token = safeToken.access_token;
    }

    if (safeToken.refresh_token) {
      (safeSession.user as Record<string, unknown>).refresh_token = safeToken.refresh_token;
    }

    console.log("session.user.id:", (safeSession.user as Record<string, unknown>)?.id);

    return safeSession;
  },
},
};

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };
