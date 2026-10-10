import path from "node:path";
import { CfnOutput, CfnParameter, Duration, RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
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
      },
    });

    const url = web.addFunctionUrl({
      authType: FunctionUrlAuthType.NONE,
      invokeMode: InvokeMode.RESPONSE_STREAM,
    });

    new CfnOutput(this, "Url", { value: url.url, description: "Public app URL" });
    new CfnOutput(this, "LogGroupName", { value: logGroup.logGroupName });
  }
}
