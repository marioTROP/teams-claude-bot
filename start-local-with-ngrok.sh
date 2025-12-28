#!/bin/bash

echo "======================================"
echo "Starting Teams Bot with ngrok Tunnel"
echo "======================================"
echo ""

# Check if ngrok is installed
if ! command -v ngrok &> /dev/null; then
    echo "❌ ngrok is not installed"
    echo "Install with: brew install ngrok"
    exit 1
fi

echo "✅ ngrok found"

# Start ngrok in background
echo "🔄 Starting ngrok tunnel on port 3978..."
ngrok http 3978 > /dev/null &
NGROK_PID=$!

# Wait for ngrok to start
sleep 3

# Get the public URL
echo "🔍 Getting public URL..."
PUBLIC_URL=$(curl -s http://localhost:4040/api/tunnels | grep -o '"public_url":"https://[^"]*' | cut -d'"' -f4 | head -1)

if [ -z "$PUBLIC_URL" ]; then
    echo "❌ Failed to get ngrok URL"
    echo "Make sure ngrok is running correctly"
    kill $NGROK_PID 2>/dev/null
    exit 1
fi

echo "✅ ngrok tunnel created"
echo "   Public URL: $PUBLIC_URL"
echo ""

# Set environment variable and start bot
echo "🚀 Starting bot with PUBLIC_BASE_URL=$PUBLIC_URL"
echo ""

export PUBLIC_BASE_URL=$PUBLIC_URL
node user-bot-server.js

# Cleanup on exit
trap "kill $NGROK_PID 2>/dev/null" EXIT
