declare module "web-push" {
  export interface PushSubscriptionInput {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }

  export interface SendOptions {
    TTL?: number;
    urgency?: "very-low" | "low" | "normal" | "high";
    topic?: string;
    timeout?: number;
    vapidDetails?: { subject: string; publicKey: string; privateKey: string };
  }

  export class WebPushError extends Error {
    statusCode: number;
    body: string;
    endpoint: string;
  }

  export function sendNotification(
    subscription: PushSubscriptionInput,
    payload?: string,
    options?: SendOptions,
  ): Promise<{ statusCode: number; body: string }>;

  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
}
