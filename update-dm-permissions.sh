#!/bin/bash

# Check current permissions
echo "Current permissions for app cc8fd07d-9779-48f1-8025-9760bf14a9db:"
az ad app show --id cc8fd07d-9779-48f1-8025-9760bf14a9db --query "requiredResourceAccess[?resourceAppId=='00000003-0000-0000-c000-000000000000'].resourceAccess[].{id:id,type:type}" -o table

echo ""
echo "To add Chat.Read.All and Chat.ReadWrite.All permissions, you need to:"
echo "1. Go to Azure Portal > App registrations"
echo "2. Find app: TS_Teams_Agent (cc8fd07d-9779-48f1-8025-9760bf14a9db)"
echo "3. API permissions > Add permission"
echo "4. Microsoft Graph > Application permissions"
echo "5. Add:"
echo "   - Chat.Read.All (read all chat messages)"
echo "   - Chat.ReadWrite.All (read and write all chat messages)"
echo "6. Grant admin consent"
echo ""
echo "Note: Chat.ReadWrite.All doesn't actually allow sending messages via the API."
echo "For sending, you may need to use delegated permissions or Bot Framework."
