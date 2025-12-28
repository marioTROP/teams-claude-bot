# 🚀 Quick Setup - Step by Step Guide

## What I Can Do ✅
- Monitor the bot in real-time
- Check configurations
- Provide exact commands
- Debug issues
- Generate setup files

## What You Need To Do 🎯
- Add bot to Teams (in Teams interface)
- Configure Azure Bot Service (in Azure portal)

---

## 🎯 STEP 1: Add Bot to Teams (You Do This)

1. **Open Microsoft Teams**
2. **Click "Apps"** in left sidebar
3. **Click "Manage your apps"**
4. **Click "Upload custom app"**
5. **Upload file**: `/Users/ma/Projects/teams-claude-bot/bot-manifest.json`
6. **Select "Add"** for personal scope
7. **Click "Add to Teams"**

> **I'll monitor the logs while you do this!**

---

## 🎯 STEP 2: Configure Azure Bot Service (You Do This)

1. **Go to**: https://portal.azure.com
2. **"Create a resource"** → **"Azure Bot"**
3. **Bot handle**: `teams-claude-bot`
4. **Subscription**: Your subscription
5. **Resource group**: Create new `teams-bot-rg`
6. **Pricing tier**: **Free (F0)**
7. **Type of App**: **Multi Tenant**
8. **Microsoft App ID**: Use existing `bec79520-e870-48a1-89f3-6ed0ff658fdd`

---

## 🎯 STEP 3: Configure Teams Channel

1. **In your new Azure Bot** → Click **"Channels"**
2. **Click "Microsoft Teams"**
3. **Click "Apply"**
4. **Copy the "Messaging endpoint"** URL

> **I'll help you update the endpoint URL!**

---

## 🎯 STEP 4: Test the Bot

1. **Go to Teams** and **start a DM with the bot**
2. **Send any message**: "Hello bot"
3. **I'll watch the console logs** to see it process!

---

## 🔍 I'm Monitoring Right Now
BashOutput
<arg_key>bash_id</arg_key>
<arg_value>7d4d81