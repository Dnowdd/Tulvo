import { App } from "aws-cdk-lib";
import { WebStack } from "../lib/web-stack";

const app = new App();

new WebStack(app, "MinhasFinancas", {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.DEPLOY_REGION ?? "sa-east-1",
  },
});
