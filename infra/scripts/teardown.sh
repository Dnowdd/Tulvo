#!/usr/bin/env bash
set -euo pipefail

REGION="${DEPLOY_REGION:-sa-east-1}"
APP_STACK="MinhasFinancas"
BOOTSTRAP_STACK="CDKToolkit"
DRY_RUN=false
KEEP_BOOTSTRAP=false

for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=true ;;
    --keep-bootstrap) KEEP_BOOTSTRAP=true ;;
    *) echo "Opção desconhecida: $arg" >&2; exit 1 ;;
  esac
done

cd "$(dirname "$0")/.."

stack_exists() {
  aws cloudformation describe-stacks --stack-name "$1" --region "$REGION" >/dev/null 2>&1
}

stack_output() {
  aws cloudformation describe-stacks --stack-name "$BOOTSTRAP_STACK" --region "$REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

empty_versioned_bucket() {
  local bucket="$1"
  while true; do
    local payload
    payload=$(aws s3api list-object-versions --bucket "$bucket" --region "$REGION" --max-items 1000 --output json | python3 -c '
import json, sys
data = json.load(sys.stdin)
objects = [{"Key": o["Key"], "VersionId": o["VersionId"]} for o in data.get("Versions", []) + data.get("DeleteMarkers", [])]
print(json.dumps({"Objects": objects, "Quiet": True}) if objects else "")')
    [ -z "$payload" ] && break
    aws s3api delete-objects --bucket "$bucket" --region "$REGION" --delete "$payload" >/dev/null
  done
}

account=$(aws sts get-caller-identity --query Account --output text)
echo "Conta: $account | Região: $REGION"
echo

has_app=false; stack_exists "$APP_STACK" && has_app=true
has_bootstrap=false; stack_exists "$BOOTSTRAP_STACK" && has_bootstrap=true
bucket=""; repo=""
if $has_bootstrap; then
  bucket=$(stack_output BucketName)
  repo=$(stack_output ImageRepositoryName)
fi

echo "Será removido:"
$has_app && echo "  • Stack $APP_STACK (Lambda, Function URL, papel IAM, logs)" || echo "  • Stack $APP_STACK: não existe"
if $KEEP_BOOTSTRAP; then
  echo "  • Bootstrap do CDK: mantido (--keep-bootstrap)"
elif $has_bootstrap; then
  echo "  • Repositório ECR $repo e todas as imagens"
  echo "  • Stack $BOOTSTRAP_STACK (papéis do CDK, parâmetro SSM)"
  echo "  • Bucket S3 $bucket e todo o conteúdo"
  echo
  echo "  Atenção: o bootstrap é compartilhado por qualquer projeto CDK desta conta em $REGION."
else
  echo "  • Bootstrap do CDK: não existe"
fi
echo

if $DRY_RUN; then
  echo "Simulação (--dry-run): nada foi apagado."
  exit 0
fi

read -r -p "Digite 'apagar' para confirmar: " answer
[ "$answer" = "apagar" ] || { echo "Cancelado."; exit 1; }

if $has_app; then
  echo "→ Removendo $APP_STACK…"
  DEPLOY_REGION="$REGION" npx cdk destroy "$APP_STACK" --force
fi

if ! $KEEP_BOOTSTRAP && $has_bootstrap; then
  if aws ecr describe-repositories --repository-names "$repo" --region "$REGION" >/dev/null 2>&1; then
    echo "→ Apagando repositório ECR $repo…"
    aws ecr delete-repository --repository-name "$repo" --region "$REGION" --force >/dev/null
  fi

  echo "→ Removendo $BOOTSTRAP_STACK…"
  aws cloudformation delete-stack --stack-name "$BOOTSTRAP_STACK" --region "$REGION"
  aws cloudformation wait stack-delete-complete --stack-name "$BOOTSTRAP_STACK" --region "$REGION"

  if aws s3api head-bucket --bucket "$bucket" --region "$REGION" >/dev/null 2>&1; then
    echo "→ Esvaziando e apagando o bucket $bucket…"
    empty_versioned_bucket "$bucket"
    aws s3api delete-bucket --bucket "$bucket" --region "$REGION"
  fi
fi

echo
echo "Pronto. Nada deste projeto ficou na conta em $REGION."
