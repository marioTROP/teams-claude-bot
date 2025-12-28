# Add Chat Permissions to ChatBotEmail App

## Current Issue
❌ **Error:** Missing role permissions - API requires `Chat.Create`

## Required Application Permissions

The ChatBotEmail app needs these **application permissions** added in Azure:

1. **Chat.Create** - Create chats
2. **Chat.ReadWrite.All** - Read and write all chats  
3. **User.Read.All** - Read all users' basic profiles

## How to Add Permissions

### Option A: Azure Portal (Recommended)
1. Go to https://portal.azure.com
2. Navigate to Azure Active Directory → App Registrations
3. Find **ChatBotEmail** app (ID: `5a108e8d-0e52-4a4e-ae7f-016a06218960`)
4. Click **API permissions**
5. Click **Add a permission** → Microsoft Graph → **Application permissions**
6. Search and add:
   - `Chat.Create`
   - `Chat.ReadWrite.All`
   - `User.Read.All`
7. Click **Grant admin consent for Tropical**

### Option B: Azure CLI
```bash
# Add Chat.Create permission
az ad app permission add \
  --id 5a108e8d-0e52-4a4e-ae7f-016a06218960 \
  --api 00000003-0000-0000-c000-000000000000 \
  --api-permissions \
    b9bb2381-47a4-46cd-aafb-00cb12f68504=Role

# Add Chat.ReadWrite.All
az ad app permission add \
  --id 5a108e8d-0e52-4a4e-ae7f-016a06218960 \
  --api 00000003-0000-0000-c000-000000000000 \
  --api-permissions \
    9ff7295e-131b-4d94-90e1-69fde507ac11=Role

# Add User.Read.All
az ad app permission add \
  --id 5a108e8d-0e52-4a4e-ae7f-016a06218960 \
  --api 00000003-0000-0000-c000-000000000000 \
  --api-permissions \
    df021288-bdef-4463-88db-98f22de89214=Role

# Grant admin consent
az ad app permission admin-consent \
  --id 5a108e8d-0e52-4a4e-ae7f-016a06218960
```

## After Adding Permissions

Run the test again:
```bash
node test-dm-simple.js
```

It should now successfully send a message to llaciport! 🎉
