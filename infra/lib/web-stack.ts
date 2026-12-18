import path from "node:path";
import {
  CfnCondition,
  CfnOutput,
  CfnParameter,
  Duration,
  Fn,
  RemovalPolicy,
  Stack,
  type StackProps,
} from "aws-cdk-lib";
import { CfnRule, Rule, RuleTargetInput, Schedule } from "aws-cdk-lib/aws-events";
import { LambdaFunction } from "aws-cdk-lib/aws-events-targets";
import { Platform } from "aws-cdk-lib/aws-ecr-assets";
import {
  Architecture,
  DockerImageCode,
  DockerImageFunction,
  FunctionUrlAuthType,
  InvokeMode,
} from "aws-cdk-lib/aws-lambda";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import type { Construct } from "constructs";

export class WebStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    const databaseUrl = new CfnParameter(this, "DatabaseUrl", {
      type: "String",
      noEcho: true,
      description: "Postgres connection string (Neon pooled URL).",
    });
    const authSecret = new CfnParameter(this, "BetterAuthSecret", {
      type: "String",
      noEcho: true,
      minLength: 32,
      description: "Better Auth secret. Generate with: openssl rand -base64 32",
    });
    const authUrl = new CfnParameter(this, "BetterAuthUrl", {
      type: "String",
      default: "",
      description:
        "Public app URL without trailing slash. Leave empty on the first deploy, then set it to the Function URL.",
    });

    const cronSecret = new CfnParameter(this, "CronSecret", {
      type: "String",
      noEcho: true,
      default: "",
      description:
        "Secret for POST /api/cron/reminders (CRON_SECRET). Empty keeps the 15-minute reminder schedule disabled. Generate with: openssl rand -hex 32",
    });
    const vapidPublicKey = new CfnParameter(this, "VapidPublicKey", {
      type: "String",
      default: "",
      description:
        "VAPID_PUBLIC_KEY for web push. Empty hides push everywhere. Generate with: npx web-push generate-vapid-keys",
    });
    const vapidPrivateKey = new CfnParameter(this, "VapidPrivateKey", {
      type: "String",
      noEcho: true,
      default: "",
      description: "VAPID_PRIVATE_KEY for web push.",
    });
    const vapidSubject = new CfnParameter(this, "VapidSubject", {
      type: "String",
      default: "",
      description: "VAPID_SUBJECT, a mailto: or https: contact for push services.",
    });

    const logGroup = new LogGroup(this, "WebLogs", {
      retention: RetentionDays.TWO_WEEKS,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    const web = new DockerImageFunction(this, "Web", {
      code: DockerImageCode.fromImageAsset(path.join(__dirname, "../.."), { platform: Platform.LINUX_AMD64 }),
      architecture: Architecture.X86_64,
      memorySize: 1024,
      timeout: Duration.seconds(30),
      logGroup,
      environment: {
        AWS_LWA_INVOKE_MODE: "response_stream",
        AWS_LWA_READINESS_CHECK_PROTOCOL: "tcp",
        DATABASE_URL: databaseUrl.valueAsString,
        BETTER_AUTH_SECRET: authSecret.valueAsString,
        BETTER_AUTH_URL: authUrl.valueAsString,
        CRON_SECRET: cronSecret.valueAsString,
        VAPID_PUBLIC_KEY: vapidPublicKey.valueAsString,
        VAPID_PRIVATE_KEY: vapidPrivateKey.valueAsString,
        VAPID_SUBJECT: vapidSubject.valueAsString,
      },
    });

    const url = web.addFunctionUrl({
      authType: FunctionUrlAuthType.NONE,
      invokeMode: InvokeMode.RESPONSE_STREAM,
    });

    const cronPath = "/api/cron/reminders";
    const reminders = new Rule(this, "RemindersSchedule", {
      description: "Calls POST /api/cron/reminders every 15 minutes",
      schedule: Schedule.rate(Duration.minutes(15)),
      targets: [
        new LambdaFunction(web, {
          retryAttempts: 0,
          event: RuleTargetInput.fromObject({
            version: "2.0",
            routeKey: "$default",
            rawPath: cronPath,
            rawQueryString: "",
            headers: { authorization: Fn.join(" ", ["Bearer", cronSecret.valueAsString]), host: "localhost" },
            requestContext: {
              accountId: "anonymous",
              apiId: "eventbridge",
              domainName: "localhost",
              domainPrefix: "localhost",
              http: {
                method: "POST",
                path: cronPath,
                protocol: "HTTP/1.1",
                sourceIp: "127.0.0.1",
                userAgent: "eventbridge",
              },
              requestId: "reminders",
              routeKey: "$default",
              stage: "$default",
              time: "01/Jan/2026:00:00:00 +0000",
              timeEpoch: 0,
            },
            isBase64Encoded: false,
          }),
        }),
      ],
    });
    const hasCronSecret = new CfnCondition(this, "HasCronSecret", {
      expression: Fn.conditionNot(Fn.conditionEquals(cronSecret.valueAsString, "")),
    });
    (reminders.node.defaultChild as CfnRule).state = Fn.conditionIf(
      hasCronSecret.logicalId,
      "ENABLED",
      "DISABLED",
    ).toString();

    new CfnOutput(this, "Url", { value: url.url, description: "Public app URL" });
    new CfnOutput(this, "LogGroupName", { value: logGroup.logGroupName });
  }
}
