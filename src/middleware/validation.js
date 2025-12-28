const Joi = require('joi');

const validationSchemas = {
  sendMessage: Joi.object({
    teamId: Joi.string().guid().required(),
    channelId: Joi.string().guid().required(),
    text: Joi.string().max(10000).required(),
    attachments: Joi.array().items(Joi.object()).optional()
  }),

  teamsNotify: Joi.object({
    text: Joi.string().max(10000).required(),
    attachments: Joi.array().items(Joi.object()).optional(),
    type: Joi.string().valid('message', 'card', 'adaptive').optional()
  }),

  webhookPayload: Joi.object({
    type: Joi.string().required(),
    from: Joi.object().optional(),
    recipient: Joi.object().optional(),
    conversation: Joi.object().optional(),
    text: Joi.string().max(10000).optional(),
    value: Joi.object().optional(),
    attachments: Joi.array().optional()
  })
};

const validate = (schema) => {
  return (req, res, next) => {
    const { error } = schema.validate(req.body, { 
      abortEarly: false,
      stripUnknown: true 
    });

    if (error) {
      const errors = error.details.map(detail => ({
        field: detail.path.join('.'),
        message: detail.message
      }));
      
      return res.status(400).json({
        error: 'validation_error',
        message: 'Invalid request data',
        errors
      });
    }

    next();
  };
};

const sanitizeInput = (input) => {
  if (typeof input !== 'string') return input;
  
  // Remove potential script tags and dangerous HTML
  let sanitized = input.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  sanitized = sanitized.replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '');
  sanitized = sanitized.replace(/javascript:/gi, '');
  sanitized = sanitized.replace(/on\w+\s*=/gi, '');
  
  // Escape special characters for Teams/HTML context
  sanitized = sanitized
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;');
  
  return sanitized;
};

const sanitizeBody = (req, res, next) => {
  if (req.body && typeof req.body === 'object') {
    const sanitizeObject = (obj) => {
      for (const key in obj) {
        if (typeof obj[key] === 'string') {
          obj[key] = sanitizeInput(obj[key]);
        } else if (typeof obj[key] === 'object' && obj[key] !== null) {
          sanitizeObject(obj[key]);
        }
      }
    };
    
    sanitizeObject(req.body);
  }
  next();
};

module.exports = {
  validationSchemas,
  validate,
  sanitizeInput,
  sanitizeBody
};