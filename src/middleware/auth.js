const crypto = require('crypto');

// API key authentication for internal endpoints
const apiKeyAuth = (req, res, next) => {
  const apiKey = req.headers['x-api-key'] || req.query.api_key;
  const configuredKey = process.env.INTERNAL_API_KEY;

  if (!configuredKey) {
    console.error('INTERNAL_API_KEY not configured - authentication disabled');
    return next();
  }

  if (!apiKey) {
    return res.status(401).json({
      error: 'authentication_required',
      message: 'API key is required'
    });
  }

  // Use timing-safe comparison to prevent timing attacks
  const providedKeyBuffer = Buffer.from(apiKey);
  const configuredKeyBuffer = Buffer.from(configuredKey);
  
  if (providedKeyBuffer.length !== configuredKeyBuffer.length) {
    return res.status(401).json({
      error: 'invalid_credentials',
      message: 'Invalid API key'
    });
  }

  if (!crypto.timingSafeEqual(providedKeyBuffer, configuredKeyBuffer)) {
    return res.status(401).json({
      error: 'invalid_credentials',
      message: 'Invalid API key'
    });
  }

  next();
};

// Bearer token authentication for Teams/Bot Framework
const bearerAuth = (req, res, next) => {
  const authHeader = req.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'authentication_required',
      message: 'Bearer token is required'
    });
  }

  const token = authHeader.substring(7);
  
  // For Teams bot, this would typically validate against Bot Framework
  // This is a simplified version - in production, use proper JWT validation
  if (!token || token.length < 10) {
    return res.status(401).json({
      error: 'invalid_credentials',
      message: 'Invalid bearer token'
    });
  }

  req.authToken = token;
  next();
};

// Optional auth - logs warning but doesn't block
const optionalAuth = (primaryAuth) => {
  return (req, res, next) => {
    // Try to authenticate but don't block if it fails
    primaryAuth(req, res, (err) => {
      if (err) {
        console.warn('Optional auth failed:', err.message);
      }
      next();
    });
  };
};

// Role-based access control
const requireRole = (requiredRole) => {
  return (req, res, next) => {
    const userRole = req.headers['x-user-role'] || req.user?.role;
    
    if (!userRole) {
      return res.status(403).json({
        error: 'forbidden',
        message: 'User role not found'
      });
    }

    const roleHierarchy = {
      'admin': 3,
      'user': 2,
      'guest': 1
    };

    if (roleHierarchy[userRole] < roleHierarchy[requiredRole]) {
      return res.status(403).json({
        error: 'insufficient_permissions',
        message: `Role '${requiredRole}' required`
      });
    }

    next();
  };
};

module.exports = {
  apiKeyAuth,
  bearerAuth,
  optionalAuth,
  requireRole
};