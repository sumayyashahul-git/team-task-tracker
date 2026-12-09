# Turning on the AI assistant and the nightly demo reset

Both features ship switched off, so the deploy works before any of this is done.
Without Bedrock, the Standup button still works: it produces a rule-based report.
The other AI buttons only appear once `BEDROCK_MODEL_ID` is set.

Commands are for AWS CloudShell or a terminal signed in to account `994788128567`, region `eu-north-1`.

## 1. AI assistant (Amazon Bedrock)

**a. Enable the model.** In the Bedrock console (eu-north-1), open **Model access**, request access to **Claude Haiku 4.5**, and complete Anthropic's short use-case form. It is usually approved in minutes.

**b. Give the API containers an IAM role that may call Bedrock.** Right now the task definition only has an *execution* role (used by ECS to pull the image and read the secret). A *task* role is what the app's own code uses.

```bash
aws iam create-role --role-name team-task-tracker-api-task \
  --assume-role-policy-document file://infra/ecs-task-trust.json

aws iam put-role-policy --role-name team-task-tracker-api-task \
  --policy-name bedrock-invoke --policy-document file://infra/ecs-bedrock-policy.json

# The GitHub deploy user must be allowed to hand this role to ECS
aws iam put-user-policy --user-name <your-github-deploy-user> \
  --policy-name pass-api-task-role --policy-document file://infra/github-passrole-task-role.json
```

**c. Tell the API to use it.** In `infra/ecs/task-definition.json` add, next to `executionRoleArn`:

```json
"taskRoleArn": "arn:aws:iam::994788128567:role/team-task-tracker-api-task",
```

and in the container's `environment` list:

```json
{ "name": "BEDROCK_MODEL_ID", "value": "eu.anthropic.claude-haiku-4-5-20251001-v1:0" }
```

Commit and push to `main`; the deploy workflow registers the new task definition. Open the site: **Suggest subtasks** and **Write with AI** appear in the task panel, and the About page shows the model.

**Cost and abuse:** Haiku is the cheapest Claude model, and each visitor is limited to 40 AI calls per hour (`AI_LIMIT_PER_HOUR`). If a call fails (for example access not yet granted), the API logs the reason to CloudWatch and the UI shows a friendly message.

## 2. Nightly demo reset (Lambda + EventBridge)

The same Lambda that writes the daily summary can restore the demo data. It refuses to unless you switch it on.

**a. Allow the reset on the function** (keep your existing variables: `DATABASE_URL`, etc.):

```bash
aws lambda get-function-configuration --function-name team-task-tracker-daily-summary --query Environment
# then set the full list again with DEMO_RESET added, for example:
aws lambda update-function-configuration --function-name team-task-tracker-daily-summary \
  --environment "Variables={DATABASE_URL=...,DEMO_RESET=true}"
```

**b. Schedule it for 03:00 Dubai time (23:00 UTC):**

```bash
aws events put-rule --name team-task-tracker-demo-reset \
  --schedule-expression "cron(0 23 * * ? *)"

aws events put-targets --rule team-task-tracker-demo-reset --targets \
  '[{"Id":"demo-reset","Arn":"arn:aws:lambda:eu-north-1:994788128567:function:team-task-tracker-daily-summary","Input":"{\"action\":\"reset-demo\"}"}]'

aws lambda add-permission --function-name team-task-tracker-daily-summary \
  --statement-id demo-reset-schedule --action lambda:InvokeFunction \
  --principal events.amazonaws.com \
  --source-arn arn:aws:events:eu-north-1:994788128567:rule/team-task-tracker-demo-reset
```

**c. Load the demo data now** instead of waiting for tonight:

```bash
aws lambda invoke --function-name team-task-tracker-daily-summary \
  --cli-binary-format raw-in-base64-out --payload '{"action":"reset-demo"}' out.json && cat out.json
```

The reset replaces **all** projects and tasks with the demo set. Only turn it on for the public demo database.

## 3. Deploy permissions note

Both deploy workflows sign in with the IAM user keys in the `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` secrets (the sandbox account's SCP blocks GitHub OIDC roles). For the Lambda workflow, that user also needs `lambda:UpdateFunctionCode` and `lambda:GetFunction` on the function. If you'd rather not grant that, upload `function.zip` by hand from the Lambda console.
