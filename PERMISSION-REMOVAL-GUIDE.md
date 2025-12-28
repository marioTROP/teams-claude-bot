# Graph API Permission Removal Guide

**After Bot Framework is verified working in production**

⚠️ **IMPORTANT:** Only perform these steps AFTER confirming Bot Framework is working properly in production!

---

## 🔍 Check Current Permissions

First, verify what permissions are currently configured:

```bash
# View all permissions for ChatBotEmail app
az ad app permission list \
  --id 5a108e8d-0e52-4a4e-ae7f-016a06218960 \
  --output table
```

---

## 🗑️ Permissions to Remove

### HIGH-RISK Application Permissions (REMOVE THESE):

| Permission | ID | Why Remove |
|-----------|-----|-----------|
| `Chat.ReadWrite.All` | `294ce7c9-31ba-490a-ad7d-97a7d075e4ed` | Bot Framework uses RSC instead |
| `Chat.Create` | `d9c48af6-9ad9-47ad-82c3-63757137b9af` | Bot Framework handles chat creation |
| `Teamwork.Migrate.All` | `dfb0dd15-61de-45b2-be36-d6a69fba3c79` | Migration-only, not for bots |
| `ChannelMessage.Read.All` | `7b2449af-6ccd-4f4d-9f78-e550c193f0d1` | RSC provides scoped access |
| `ChatMessage.Read.All` | `b9bb2381-47a4-46cd-aafb-00cb12f68504` | RSC provides scoped access |

### Medium-Risk Permissions (Review if needed):

| Permission | ID | Keep if... |
|-----------|-----|-----------|
| `User.Read.All` | `df021288-bdef-4463-88db-98f22de89214` | ...bot needs to look up user profiles |
| `ChannelMessage.Send` | `ebf0f66e-9fb1-49e4-a278-222f76911cf4` | ...using delegated permissions for other features |

---

## 🛠️ Removal Methods

### Option 1: Azure Portal (Recommended)

1. Go to [Azure Portal](https://portal.azure.com)
2. Navigate to: **Azure Active Directory** → **App registrations**
3. Find app: **ChatBotEmail** (`5a108e8d-0e52-4a4e-ae7f-016a06218960`)
4. Click: **API permissions**
5. For each HIGH-RISK permission:
   - Find the permission in the list
   - Click the **"..."** menu
   - Select **Remove permission**
   - Confirm removal
6. After removing all permissions, verify the list

### Option 2: Azure CLI (Faster)

```bash
# Microsoft Graph API ID
GRAPH_API_ID="00000003-0000-0000-c000-000000000000"
APP_ID="5a108e8d-0e52-4a4e-ae7f-016a06218960"

# Remove Chat.ReadWrite.All
az ad app permission delete \
  --id $APP_ID \
  --api $GRAPH_API_ID \
  --permission-id 294ce7c9-31ba-490a-ad7d-97a7d075e4ed

# Remove Chat.Create
az ad app permission delete \
  --id $APP_ID \
  --api $GRAPH_API_ID \
  --permission-id d9c48af6-9ad9-47ad-82c3-63757137b9af

# Remove Teamwork.Migrate.All
az ad app permission delete \
  --id $APP_ID \
  --api $GRAPH_API_ID \
  --permission-id dfb0dd15-61de-45b2-be36-d6a69fba3c79

# Remove ChannelMessage.Read.All
az ad app permission delete \
  --id $APP_ID \
  --api $GRAPH_API_ID \
  --permission-id 7b2449af-6ccd-4f4d-9f78-e550c193f0d1

# Remove ChatMessage.Read.All
az ad app permission delete \
  --id $APP_ID \
  --api $GRAPH_API_ID \
  --permission-id b9bb2381-47a4-46cd-aafb-00cb12f68504

echo "✅ High-risk permissions removed!"
```

### Option 3: PowerShell

```powershell
# Connect to Azure AD
Connect-AzureAD

$AppId = "5a108e8d-0e52-4a4e-ae7f-016a06218960"
$GraphAppId = "00000003-0000-0000-c000-000000000000"

# Get the service principal
$sp = Get-AzureADServicePrincipal -Filter "appId eq '$AppId'"
$graphSP = Get-AzureADServicePrincipal -Filter "appId eq '$GraphAppId'"

# Remove permissions
$permissionsToRemove = @(
    "294ce7c9-31ba-490a-ad7d-97a7d075e4ed",  # Chat.ReadWrite.All
    "d9c48af6-9ad9-47ad-82c3-63757137b9af",  # Chat.Create
    "dfb0dd15-61de-45b2-be36-d6a69fba3c79",  # Teamwork.Migrate.All
    "7b2449af-6ccd-4f4d-9f78-e550c193f0d1",  # ChannelMessage.Read.All
    "b9bb2381-47a4-46cd-aafb-00cb12f68504"   # ChatMessage.Read.All
)

foreach ($permId in $permissionsToRemove) {
    Remove-AzureADApplicationOAuth2Permission `
        -ObjectId $sp.ObjectId `
        -PermissionId $permId
    Write-Host "Removed permission: $permId"
}

Write-Host "✅ All high-risk permissions removed!"
```

---

## ✅ Verification

After removing permissions, verify they're gone:

### Check via Azure Portal:
1. Go to app's **API permissions** page
2. Verify HIGH-RISK permissions are no longer listed
3. Should only see permissions you decided to keep

### Check via CLI:
```bash
# List remaining permissions
az ad app permission list \
  --id 5a108e8d-0e52-4a4e-ae7f-016a06218960 \
  --query "[].{resource:resourceAppId, permissions:resourceAccess[].id}" \
  --output table

# Should NOT see any of the removed permission IDs
```

### Check App Still Works:
1. Send message to bot in Teams
2. Verify bot responds correctly
3. Check bot can only see messages in channels where it's added
4. Confirm no errors in application logs

---

## 📊 Security Audit Report

After removal, document what was removed:

```markdown
### Security Audit - Permission Removal

**Date:** [DATE]
**App:** ChatBotEmail (5a108e8d-0e52-4a4e-ae7f-016a06218960)
**Performed by:** [YOUR NAME]

**Permissions Removed:**
- ❌ Chat.ReadWrite.All (CRITICAL risk)
- ❌ Chat.Create (HIGH risk)
- ❌ Teamwork.Migrate.All (VERY HIGH risk)
- ❌ ChannelMessage.Read.All (HIGH risk)
- ❌ ChatMessage.Read.All (HIGH risk)

**Permissions Retained:**
- ✅ [List any permissions you kept and why]

**Security Impact:**
- Bot can no longer access organization-wide messages
- Bot limited to conversations where explicitly added
- Privacy concerns resolved
- Compliance with data protection standards

**Verification:**
- ✅ Bot tested and working with Bot Framework
- ✅ No errors in production logs
- ✅ Users can control bot access
- ✅ Admin consent no longer required
```

---

## 🆘 Rollback Plan

If something goes wrong after removing permissions:

### Emergency Rollback (Re-add Permissions):

**Via Azure Portal:**
1. Go to app's **API permissions**
2. Click **Add a permission**
3. Select **Microsoft Graph** → **Application permissions**
4. Search for and add the permission
5. Click **Grant admin consent**

**Via CLI:**
```bash
# Example: Re-add Chat.ReadWrite.All if needed
az ad app permission add \
  --id 5a108e8d-0e52-4a4e-ae7f-016a06218960 \
  --api 00000003-0000-0000-c000-000000000000 \
  --api-permissions 294ce7c9-31ba-490a-ad7d-97a7d075e4ed=Role

# Grant admin consent
az ad app permission admin-consent \
  --id 5a108e8d-0e52-4a4e-ae7f-016a06218960
```

**Better Option:** Switch back to Graph API mode:
```bash
# Update .env or Azure App Settings
ENABLE_GRAPH_INTEGRATION=true

# Restart application
```

---

## 📋 Pre-Removal Checklist

Before removing permissions, confirm:

- [ ] Bot Framework is deployed to production
- [ ] Messaging endpoint updated to `/api/bot/messages`
- [ ] Bot tested and responding in Teams
- [ ] All commands working (`/help`, `/status`, etc.)
- [ ] File attachments processing correctly
- [ ] Bot only accessing intended channels (privacy verified)
- [ ] `ENABLE_GRAPH_INTEGRATION=false` in production
- [ ] No errors in application logs for 24+ hours
- [ ] Stakeholders notified of change
- [ ] Rollback plan documented and understood

---

## 🎯 Success Criteria

Permission removal is successful when:

1. ✅ High-risk permissions removed from Azure AD app
2. ✅ Bot continues working normally
3. ✅ Bot cannot access organization-wide messages
4. ✅ Users control bot access by adding to channels
5. ✅ No permission errors in logs
6. ✅ Privacy and security requirements met
7. ✅ Security audit completed and documented

---

## 📞 Support

If you encounter issues:

1. **Check Bot Framework Migration Guide:** `BOT-FRAMEWORK-MIGRATION.md`
2. **Review application logs** for specific errors
3. **Verify bot registration** in Azure Bot Service
4. **Test locally** before changing production
5. **Have rollback plan ready** before making changes

**Don't remove permissions until you're confident Bot Framework is working correctly!**
