import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";
import { demoEnabled, isDemoEmail } from "@/lib/demo-config";
import { seedDefaultCategories } from "@/lib/categories";
import { sendPasswordChangedEmail, sendResetPasswordEmail, sendVerificationEmail } from "@/lib/email";
import { prisma } from "@/lib/prisma";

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
    },
  },
  plugins: [twoFactor({ issuer: "Tulvo", allowPasswordless: true }), nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
