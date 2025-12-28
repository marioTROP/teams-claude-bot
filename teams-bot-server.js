#!/usr/bin/env node

/**
 * Pure Bot Framework Teams Bot
 * Replaces Graph API polling with native Teams Bot Framework integration
 */

require('dotenv').config();
const { BotFrameworkAdapter, ConversationState, MemoryStorage } = require('botbuilder');
const { AgentOrchestrator } = require('./src/services/agent-orchestrator');

// Create adapter
const adapter = new BotFrameworkAdapter({
    appId: process.env.MICROSOFT_APP_ID,
    appPassword: process.env.MICROSOFT_APP_PASSWORD
});

// Error handling
adapter.onTurnError = async (context, error) => {
    console.error('[BotAdapter] Turn error:', error);
    await context.sendActivity('Oops, something went wrong. Please try again later.');
};

// Memory storage for conversation state
const memoryStorage = new MemoryStorage();
const conversationState = new ConversationState(memoryStorage);

// Initialize agent orchestrator
const orchestrator = new AgentOrchestrator();

// Create bot
class TeamsBot {
    /**
     * Main message handler
     */
    async onMessage(context, next) {
        console.log(`[TeamsBot] Received message: ${context.activity.text} from ${context.activity.from.name}`);

        try {
            // Create context for agents
            const agentContext = {
                userId: context.activity.from.id,
                userName: context.activity.from.name,
                conversationId: context.activity.conversation.id,
                messageText: context.activity.text,
                channelId: context.activity.channelId,
                serviceUrl: context.activity.serviceUrl
            };

            console.log(`[TeamsBot] Processing with Agent Orchestrator...`);

            // Process through Agent Orchestrator
            const result = await orchestrator.processMessage(
                { text: context.activity.text },
                agentContext
            );

            console.log(`[TeamsBot] Agent result:`, result.success ? 'SUCCESS' : 'FAILED');

            if (result.success && result.response) {
                const responseContent = typeof result.response === 'string'
                    ? result.response
                    : result.response || 'I processed your request.';

                console.log(`[TeamsBot] Sending response: "${responseContent}"`);

                // Send response back via Bot Framework
                await context.sendActivity(responseContent);
                console.log('[TeamsBot] Response sent successfully ✅');
            } else {
                console.log('[TeamsBot] No response generated');
                await context.sendActivity('I understand your message but couldn\'t generate a response.');
            }

        } catch (error) {
            console.error('[TeamsBot] Error processing message:', error.message);
            await context.sendActivity('Sorry, I encountered an error processing your message.');
        }

        // Continue the middleware chain
        await next();
    }

    /**
     * Handle conversation members added
     */
    async onMembersAdded(context, next) {
        const membersAdded = context.activity.membersAdded;
        const welcomeText = 'Hello! I\'m your AI assistant powered by Claude. How can I help you today?';

        for (const member of membersAdded) {
            if (member.id !== context.activity.recipient.id) {
                await context.sendActivity(welcomeText);
                console.log(`[TeamsBot] Welcomed new user: ${member.name}`);
            }
        }

        await next();
    }

    /**
     * Handle conversation members removed
     */
    async onMembersRemoved(context, next) {
        const membersRemoved = context.activity.membersRemoved;

        for (const member of membersRemoved) {
            if (member.id !== context.activity.recipient.id) {
                console.log(`[TeamsBot] User left conversation: ${member.name}`);
            }
        }

        await next();
    }
}

// Create bot instance
const bot = new TeamsBot();

// Message handler
adapter.processActivity(async (context) => {
    try {
        if (!context.activity) {
            console.log('[TeamsBot] No activity received');
            return;
        }

        if (context.activity.type === 'message') {
            await bot.onMessage(context, async () => {});
        } else if (context.activity.type === 'conversationUpdate') {
            if (context.activity.membersAdded) {
                await bot.onMembersAdded(context, async () => {});
            }
            if (context.activity.membersRemoved) {
                await bot.onMembersRemoved(context, async () => {});
            }
        }
    } catch (error) {
        console.error('[TeamsBot] Error processing activity:', error);
    }
});

// Health check endpoint (for monitoring)
const express = require('express');
const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3978;

// Health endpoint
app.get('/health', (req, res) => {
    res.json({
        status: 'healthy',
        mode: 'Bot Framework (Pure Teams Bot)',
        app_id: process.env.MICROSOFT_APP_ID,
        timestamp: new Date().toISOString()
    });
});

// Start server
app.listen(PORT, () => {
    console.log('====================================');
    console.log('🤖 Teams Bot Server - Bot Framework');
    console.log('====================================');
    console.log(`Port: ${PORT}`);
    console.log(`Bot ID: ${process.env.MICROSOFT_APP_ID}`);
    console.log(`Mode: Pure Bot Framework (No Graph API)`);
    console.log(`Type: Microsoft Teams Bot`);
    console.log('');
    console.log('✅ Bot Framework adapter ready');
    console.log('✅ Agent Orchestrator loaded');
    console.log('✅ Message handlers active');
    console.log('');
    console.log('🎯 Ready for Teams bot interactions!');
    console.log('====================================');
});

// Graceful shutdown
process.on('SIGTERM', () => {
    console.log('\n[TeamsBot] SIGTERM received, shutting down gracefully...');
    process.exit(0);
});

process.on('SIGINT', () => {
    console.log('\n[TeamsBot] SIGINT received, shutting down gracefully...');
    process.exit(0);
});