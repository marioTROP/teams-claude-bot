#!/usr/bin/env bash
set -euo pipefail

# Deploys an Azure Web App for Containers and a Container Registry
# Requires: az CLI login and subscription set

RG_NAME=${RG_NAME:-ms-teams-agent-rg}
LOC=${LOC:-eastus}
ACR_NAME=${ACR_NAME:-msteamsagent$RANDOM}
APP_NAME=${APP_NAME:-ms-teams-agent-$RANDOM}
IMAGE_TAG=${IMAGE_TAG:-latest}

echo "Creating resource group: $RG_NAME ($LOC)"
az group create -n "$RG_NAME" -l "$LOC" >/dev/null

echo "Creating ACR: $ACR_NAME"
az acr create -n "$ACR_NAME" -g "$RG_NAME" --sku Basic >/dev/null

echo "Logging into ACR"
az acr login -n "$ACR_NAME" >/dev/null

ACR_LOGIN_SERVER=$(az acr show -n "$ACR_NAME" --query loginServer -o tsv)

echo "Building and pushing image: $ACR_LOGIN_SERVER/ms-teams-agent:$IMAGE_TAG"
docker build -t "$ACR_LOGIN_SERVER/ms-teams-agent:$IMAGE_TAG" .
docker push "$ACR_LOGIN_SERVER/ms-teams-agent:$IMAGE_TAG"

echo "Creating App Service Plan"
az appservice plan create -g "$RG_NAME" -n "$APP_NAME-plan" --is-linux --sku B1 >/dev/null

echo "Creating Web App for Containers: $APP_NAME"
az webapp create -g "$RG_NAME" -p "$APP_NAME-plan" -n "$APP_NAME" -i "$ACR_LOGIN_SERVER/ms-teams-agent:$IMAGE_TAG" --docker-registry-server-url "https://$ACR_LOGIN_SERVER" >/dev/null

echo "Configuring Web App with ACR credentials"
ACR_USER=$(az acr credential show -n "$ACR_NAME" --query username -o tsv)
ACR_PASS=$(az acr credential show -n "$ACR_NAME" --query passwords[0].value -o tsv)
az webapp config container set -g "$RG_NAME" -n "$APP_NAME" \
  --docker-custom-image-name "$ACR_LOGIN_SERVER/ms-teams-agent:$IMAGE_TAG" \
  --docker-registry-server-url "https://$ACR_LOGIN_SERVER" \
  --docker-registry-server-user "$ACR_USER" \
  --docker-registry-server-password "$ACR_PASS" >/dev/null

echo "Done. Web App URL: https://$APP_NAME.azurewebsites.net"

