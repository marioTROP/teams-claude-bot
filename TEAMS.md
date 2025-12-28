# Microsoft Teams Setup

This app supports simple Teams integrations without a full Teams app package.

## Incoming Webhook (send to Teams)
- In the Teams channel: Add connector → Incoming Webhook → name it → copy the URL.
- Set `TEAMS_INCOMING_WEBHOOK_URL` in `.env`.
- Send a card: `POST /api/teams/notify` with `{ "title": "Hello", "text": "World" }`.

## Outgoing Webhook (receive from Teams)
- Expose your local server publicly (for dev): run `scripts/dev/tunnel.sh` and copy the `https://*.trycloudflare.com` URL.
- In Teams: Apps → Create Outgoing Webhook (at the Team level).
  - Callback URL: `<PUBLIC_URL>/api/teams/webhook`
  - Copy the generated shared secret (base64) and set `TEAMS_OUTGOING_WEBHOOK_SECRET` in `.env`.
- Test by @-mentioning the webhook name in the channel.

## Microsoft Graph (post to channels, subscriptions)
- Azure AD App Registration: create an app and set application permissions as needed (e.g., `ChannelMessage.Send`).
- Set credentials in `.env`: `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`.
- Send message: `POST /api/graph/send-message` with `{ teamId, channelId, text }`.
- Subscriptions/webhooks:
  - Set `PUBLIC_BASE_URL` to your public URL (from the tunnel or your deployment).
  - Create subscription: `POST /api/graph/subscriptions` with `{ resource: "/teams/{id}/channels/{id}/messages" }`.
  - Handshake is handled at `GET /api/graph/notifications`.

## Notes
- Keep secrets in `.env` and never commit real tokens.
- For production, deploy (e.g., to Azure Web App) and use a stable public URL, not a dev tunnel.
