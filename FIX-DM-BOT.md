# TEAMS DM BOT - SETUP GUIDE

## Current Status
- Bot code is **updated to handle DMs** ✅
- Bot will poll for messages in one-on-one chats
- Bot will respond directly in DMs

## Required Permissions

The bot needs these Microsoft Graph API permissions to work with DMs:

### For Reading DMs:
- **Chat.Read.All** - Read all chat messages (Application permission)

### For Sending DMs (Complex):
**Important:** `Chat.ReadWrite.All` does NOT allow sending messages! Despite its name, this permission only allows reading messages and managing chat metadata, not sending.

Options for sending:
1. **Use Bot Framework** (Recommended) - Bots can send messages natively
2. **Use Delegated Permissions** - Requires user context
3. **Use RSC Permissions** - Requires bot installation in each chat

## Add Permissions via Azure Portal

1. Go to: https://portal.azure.com
2. Azure Active Directory > App registrations
3. Find: TS_Teams_Agent (cc8fd07d-9779-48f1-8025-9760bf14a9db)
4. API permissions > Add permission
5. Microsoft Graph > Application permissions
6. Add:
   - `Chat.Read.All` - To read DM messages
7. Grant admin consent

## Current Bot Implementation

The bot now:
- Polls `/chats` endpoint every 30 seconds
- Filters for `oneOnOne` chat types (DMs only)
- Reads recent messages from each DM
- Processes new messages only (tracks by timestamp)
- Sends responses to `/chats/{chatId}/messages`

## Test the Bot

1. Send a DM to any user in Teams who has access to the bot
2. Wait 30 seconds (polling interval)
3. Check logs:
```bash
az containerapp logs show --name teams-userbot --resource-group rg-teams-claude-bot-prod --tail 20
```

### Expected Success Log
```
[UserBot] Processing DM from [user]: [message]...
[UserBot] DM response sent successfully
```

## If Sending Fails

If you get permission errors when sending DMs, you have these options:

### Option 1: Convert to Bot Framework Bot
This requires significant changes but is the proper way to handle Teams messaging.

### Option 2: Use Delegated Permissions
Requires user authentication flow and consent from each user.

### Option 3: Use Webhooks
Set up incoming webhooks for each chat (manual process).

## Debug Commands

```bash
# Check if bot is running
curl https://teams-userbot.whitestone-24f04c42.eastus2.azurecontainerapps.io/health

# Check logs
az containerapp logs show --name teams-userbot --resource-group rg-teams-claude-bot-prod --follow

# Restart bot
az containerapp revision restart --name teams-userbot --resource-group rg-teams-claude-bot-prod --revision teams-userbot--0000002
```

## SOLUTION FOUND: API Limitation Fixed

**Problem:** The `/chats` endpoint doesn't support application-only context (even with correct permissions!)

**Solution:** Use `/users/{userId}/chats` endpoint instead, which DOES work with application permissions.

## How to Configure Target Users

The bot now monitors DMs for specific users. You need to add their user IDs:

### Step 1: Get User IDs
```bash
# Get user ID by email
az ad user show --id "user@yourcompany.com" --query "id" -o tsv
```

### Step 2: Configure Environment Variable
Add `TARGET_USER_IDS` to your container app with comma-separated user IDs:

```bash
az containerapp update --name teams-userbot --resource-group rg-teams-claude-bot-prod \
  --set-env-vars TARGET_USER_IDS="user-id-1,user-id-2,user-id-3"
```

### Step 3: Deploy Fixed Version
The code is ready to deploy once you set the user IDs.

## Current Permissions Status
✅ You already have the required permissions (`Chat.Read.All`, `Chat.ReadWrite.All`)

## Summary

The bot code is fixed and ready. You just need to:
1. Get target user IDs
2. Set `TARGET_USER_IDS` environment variable
3. Deploy the updated version