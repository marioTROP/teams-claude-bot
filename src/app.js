'use strict';

const express = require('express');
const morgan = require('morgan');
const { configureSecurityHeaders, additionalSecurityHeaders, configureCors } = require('./middleware/security');

const { healthRouter } = require('./routes/health');
const { teamsRouter } = require('./routes/teams');
const { graphRouter } = require('./routes/graph');
const { teamsBotRouter } = require('./routes/teams-bot');

const app = express();

// Apply security headers
app.use(configureSecurityHeaders());
app.use(additionalSecurityHeaders);
app.use(configureCors());

// Body parsing with size limit
app.use(express.json({ limit: '2mb' }));

// Logging (sanitized in production)
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

app.use('/health', healthRouter);

const enableGraph = String(process.env.ENABLE_GRAPH_INTEGRATION || '').toLowerCase() === 'true';

// Always keep Teams webhook routes available (legacy/utility endpoints)
app.use('/api/teams', teamsRouter);

if (enableGraph) {
  // Graph API integration enabled
  app.use('/api/graph', graphRouter);
} else {
  // Bot Framework fallback
  app.use('/api/bot', teamsBotRouter);
}

module.exports = app;
