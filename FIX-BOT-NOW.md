# TEAMS BOT FIX - CRITICAL ACTIONS ONLY

## Current Status
- **Userbot IS receiving messages** from TropicAI channel ✅
- **Cannot send replies** - Permission error ❌
- Using APPLICATION permissions (not user delegated)

## The Permission Problem
Bot gets error: `Missing role permissions on the request. API requires one of 'Teamwork.Migrate.All'`

## Solution: Add App to Team

### Option 1: Via Teams Admin Center (Easiest)
1. Go to Teams Admin Center: https://admin.teams.microsoft.com/
2. Navigate to: Teams apps > Manage apps
3. Search for app ID: `cc8fd07d-9779-48f1-8025-9760bf14a9db`
4. Click "Add to team"
5. Select TropicAI team
6. Grant permissions

### Option 2: Via Graph API PowerShell
```powershell
# Install module if needed
Install-Module Microsoft.Graph -Scope CurrentUser

# Connect
Connect-MgGraph -Scopes "TeamsApp.ReadWrite.All", "Group.ReadWrite.All"

# Add app to team
$teamId = "8633b1ff-bbab-42c6-9026-6f9dab00b606"
$appId = "cc8fd07d-9779-48f1-8025-9760bf14a9db"

New-MgTeamInstalledApp -TeamId $teamId -TeamsApp "@{'id'='$appId'}"
```

### Option 3: Via Azure Portal - Add Permission
1. Go to: https://portal.azure.com
2. Azure Active Directory > App registrations
3. Find: TS_Teams_Agent (cc8fd07d-9779-48f1-8025-9760bf14a9db)
4. API permissions > Add permission
5. Microsoft Graph > Application permissions
6. Add: `Teamwork.Migrate.All`
7. Grant admin consent

## After Adding Permission/App

### Test the Bot
1. Send message in TropicAI channel
2. Wait 30 seconds (polling interval)
3. Check logs:
```bash
az containerapp logs show --name teams-userbot --resource-group rg-teams-claude-bot-prod --tail 20
```

### Expected Success Log
```
[UserBot] Processing message from [user]: [message]...
[UserBot] Response sent successfully
```

## Current Bot Details
- **Container App**: teams-userbot
- **URL**: https://teams-userbot.whitestone-24f04c42.eastus2.azurecontainerapps.io
- **Polling**: Every 30 seconds
- **Target**: TropicAI channel only

## If Still Not Working

### Quick Debug Commands
```bash
# Check if bot is running
curl https://teams-userbot.whitestone-24f04c42.eastus2.azurecontainerapps.io/health

# Check logs
az containerapp logs show --name teams-userbot --resource-group rg-teams-claude-bot-prod --follow

# Restart bot
az containerapp revision restart --name teams-userbot --resource-group rg-teams-claude-bot-prod --revision teams-userbot--0000002
```

## Files to Edit (If Needed)
- `/Users/mario/projects/teams-claude-bot/user-bot-server.js` - Main bot logic
- Line 168: Change endpoint from `/beta/` to `/v1.0/` if beta fails

## Summary
**THE BOT WORKS - IT JUST NEEDS PERMISSION TO POST MESSAGES**

Add the app to the TropicAI team OR add Teamwork.Migrate.All permission = DONE!