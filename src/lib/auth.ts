import type { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      authorization: {
        params: {
          scope: "openid email profile https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/calendar.readonly",
          access_type: "offline",
        },
      },
    }),
  ],
  session: { strategy: "jwt" },
  callbacks: {
    async signIn({ user }) {
      const allowed = process.env.ALLOWED_EMAIL || process.env.NEXTAUTH_ALLOWED_EMAIL;
      if (!allowed) return true;
      return user.email === allowed;
    },

    async jwt({ token, account }) {
      // First sign-in: capture tokens from Google
      if (account) {
        return {
          ...token,
          accessToken: account.access_token,
          refreshToken: account.refresh_token,
          expiresAt: account.expires_at,
        };
      }
      // Token still valid
      if (Date.now() < (token.expiresAt ?? 0) * 1000 - 60_000) {
        return token;
      }
      // Refresh expired access token
      if (!token.refreshToken) return { ...token, error: "NoRefreshToken" };
      try {
        const res = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: process.env.GOOGLE_CLIENT_ID!,
            client_secret: process.env.GOOGLE_CLIENT_SECRET!,
            grant_type: "refresh_token",
            refresh_token: token.refreshToken,
          }),
        });
        const t = await res.json() as { access_token?: string; expires_in?: number; refresh_token?: string };
        if (!res.ok) throw t;
        return {
          ...token,
          accessToken: t.access_token,
          expiresAt: Math.floor(Date.now() / 1000 + (t.expires_in ?? 3600)),
          refreshToken: t.refresh_token ?? token.refreshToken,
          error: undefined,
        };
      } catch {
        return { ...token, error: "RefreshTokenError" };
      }
    },

    async session({ session, token }) {
      session.accessToken = token.accessToken;
      session.error = token.error;
      return session;
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  secret: process.env.NEXTAUTH_SECRET,
};
