import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";
import { demoEnabled, isDemoEmail } from "@/lib/demo-config";
import { seedDefaultCategories } from "@/lib/categories";
import { sendPasswordChangedEmail, sendResetPasswordEmail, sendVerificationEmail } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import { googleAuthEnabled } from "@/lib/social-auth";

const appUrl = new URL(process.env.BETTER_AUTH_URL ?? "http://localhost:3000");

const DEMO_LOCKED_PATHS = new Set([
  "/change-password",
  "/change-email",
  "/delete-user",
  "/update-user",
  "/set-password",
  "/revoke-session",
  "/revoke-sessions",
  "/revoke-other-sessions",
  "/two-factor/enable",
  "/two-factor/disable",
  "/two-factor/get-totp-uri",
  "/two-factor/generate-backup-codes",
  "/passkey/generate-register-options",
  "/passkey/verify-registration",
  "/passkey/update-passkey",
  "/passkey/delete-passkey",
  "/link-social",
  "/unlink-account",
]);

const demoGuard = createAuthMiddleware(async (ctx) => {
  const email = (ctx.body as { email?: unknown } | undefined)?.email;
  if (ctx.path === "/sign-in/email" && isDemoEmail(email as string) && !demoEnabled()) {
    throw new APIError("UNAUTHORIZED", { message: "Invalid email or password", code: "INVALID_EMAIL_OR_PASSWORD" });
  }
  if (
    (ctx.path === "/request-password-reset" ||
      ctx.path === "/send-verification-email" ||
      ctx.path === "/sign-up/email") &&
    isDemoEmail(email as string)
  ) {
    throw new APIError("FORBIDDEN", { message: "Not available for the demo account", code: "DEMO_ACCOUNT" });
  }
  if (DEMO_LOCKED_PATHS.has(ctx.path)) {
    const session = await getSessionFromCtx(ctx);
    if (session && isDemoEmail(session.user.email)) {
      throw new APIError("FORBIDDEN", { message: "Not available for the demo account", code: "DEMO_ACCOUNT" });
    }
  }
});

export const auth = betterAuth({
  appName: "Tulvo",
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  hooks: {
    before: demoGuard,
  },
  databaseHooks: {
    account: {
      create: {
        before: async (account) => {
          if (account.providerId === "credential") return;
          const owner = await prisma.user.findUnique({ where: { id: account.userId }, select: { email: true } });
          if (owner && isDemoEmail(owner.email)) return false;
        },
      },
    },
    user: {
      create: {
        after: async (user) => {
          await seedDefaultCategories(user.id);
        },
      },
    },
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    requireEmailVerification: true,
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url, token }) => {
      void sendResetPasswordEmail(user, url, token).catch(console.error);
    },
    onPasswordReset: async ({ user }) => {
      void sendPasswordChangedEmail(user).catch(console.error);
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60 * 24,
    sendVerificationEmail: async ({ user, url, token }) => {
      void sendVerificationEmail(user, url, token).catch(console.error);
    },
  },
  socialProviders: googleAuthEnabled()
    ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID as string,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
          prompt: "select_account",
        },
      }
    : {},
  account: {
    encryptOAuthTokens: true,
    accountLinking: {
      enabled: true,
      trustedProviders: [],
      requireLocalEmailVerified: true,
      allowDifferentEmails: false,
    },
  },
  user: {
    deleteUser: {
      enabled: true,
    },
  },
  rateLimit: {
    enabled: process.env.NODE_ENV === "production" || process.env.AUTH_RATE_LIMIT === "on",
    storage: "database",
    window: 60,
    max: 60,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60 * 10, max: 5 },
      "/request-password-reset": { window: 60 * 10, max: 3 },
      "/send-verification-email": { window: 60 * 10, max: 3 },
      "/reset-password": { window: 60 * 10, max: 5 },
      "/delete-user": { window: 60 * 10, max: 5 },
      "/sign-in/social": { window: 60, max: 10 },
      "/passkey/verify-authentication": { window: 60, max: 10 },
    },
  },
  plugins: [
    twoFactor({ issuer: "Tulvo", allowPasswordless: true }),
    passkey({ rpID: appUrl.hostname, rpName: "Tulvo", origin: appUrl.origin }),
    nextCookies(),
  ],
});

export type Session = typeof auth.$Infer.Session;
