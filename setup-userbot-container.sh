#!/bin/bash

echo "🐳 Setting Up User Bot Container"
echo "================================"
echo ""
echo "This will create a containerized bot that acts as YOU in Teams."
echo ""

# Step 1: Authenticate and get user tokens
if [ ! -f "userbot-data/user-tokens.json" ]; then
    echo "📋 Step 1: User Authentication"
    echo "=============================="
    echo ""
    echo "First, you need to sign in to authorize the bot."
    echo "This will open your browser for authentication."
    echo ""
    read -p "Press Enter to continue..."

    # Create data directory
    mkdir -p userbot-data

    # Run authentication
    node setup-user-delegated.js

    # Move tokens to container volume
    if [ -f "user-tokens.json" ]; then
        mv user-tokens.json userbot-data/
        echo "✅ Authentication complete!"
    else
        echo "❌ Authentication failed. Please try again."
        exit 1
    fi
else
    echo "✅ User tokens found. Skipping authentication."
fi

echo ""
echo "📋 Step 2: Build Container"
echo "========================="
echo ""

# Build the container
docker-compose -f docker-compose.userbot.yml build

echo ""
echo "📋 Step 3: Start User Bot"
echo "======================="
echo ""

# Start the container
docker-compose -f docker-compose.userbot.yml up -d

echo ""
echo "✅ User Bot Container Started!"
echo "=============================="
echo ""
echo "The bot is now running in a container and will:"
echo "• Poll for new messages every 30 seconds"
echo "• Respond to DMs automatically"
echo "• Respond to messages that mention 'bot' or 'claude'"
echo "• Process maritime queries"
echo "• Act as YOU (messages come from your account)"
echo ""
echo "📊 Commands:"
echo "• View logs: docker-compose -f docker-compose.userbot.yml logs -f"
echo "• Stop bot: docker-compose -f docker-compose.userbot.yml down"
echo "• Restart: docker-compose -f docker-compose.userbot.yml restart"
echo "• Health: curl http://localhost:3979/health"
echo ""
echo "⚠️ Security Notes:"
echo "• The bot has YOUR permissions in Teams"
echo "• Messages appear to come from you"
echo "• Tokens auto-refresh (stays logged in)"
echo "• Revoke access at: https://myapps.microsoft.com"